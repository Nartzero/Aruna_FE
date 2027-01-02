import { useEffect, useRef, useState } from 'react'
import { askAIChat } from '../../services/apiService'
import { getFriendlyErrorMessage } from '../../utils/friendlyMessages'
import { formatMinorUnit } from '../../utils/money'
import { getEffectiveRole } from '../../utils/rbac'
import {
  extractBaseForecast,
  extractTransactionIds,
  formatAiRupiah,
  formatVersionLabel,
  normalizeQueueItems,
  parseAiStructuredResponse,
} from '../../utils/parseAiResponse'

const QUICK_PROMPTS = [
  'Ringkas kondisi laba & kas periode ini',
  'Kenapa Kas Utama beda dengan Kas Akhir?',
  'Cek anomali & jurnal yang masih antre',
]

const MODE_LABELS = {
  lean: 'Lean',
  growth: 'Growth',
  enterprise: 'Enterprise',
}

function buildContextualQuestion(userQuestion, contextMeta) {
  const {
    companyId,
    activeMode,
    periodName,
    periodStatus,
    summary,
    balance,
    cashflow,
    queue,
    hasPostedJournals,
    kasUtamaAmount,
    hasKasUtamaLine,
  } = contextMeta

  const lines = [
    `Konteks Dashboard Resmi:`,
    `- company_id: ${companyId || '-'}`,
    `- mode_aktif: ${MODE_LABELS[activeMode] || activeMode}`,
    `- periode: ${periodName || '-'} (status: ${periodStatus || '-'})`,
    `- has_posted_journals: ${hasPostedJournals ? 'true' : 'false'}`,
    `- jurnal_approved_posted: ${summary?.posted_journals ?? 0}`,
    `- total_pendapatan: ${formatMinorUnit(summary?.revenue ?? 0, 'IDR')}`,
    `- laba_bersih: ${formatMinorUnit(summary?.net_income ?? 0, 'IDR')}`,
    `- total_aset: ${formatMinorUnit(summary?.total_assets ?? 0, 'IDR')}`,
    `- kas_utama_neraca: ${hasKasUtamaLine ? formatMinorUnit(kasUtamaAmount, 'IDR') : 'tidak ada baris Kas Utama'}`,
    `- kas_akhir_arus_kas: ${formatMinorUnit(cashflow?.ending_cash ?? summary?.ending_cash ?? 0, 'IDR')}`,
    `- neraca_seimbang: ${balance?.balanced ? 'Ya' : `Tidak (selisih ${formatMinorUnit(balance?.delta ?? 0, 'IDR')})`}`,
    `- antrean_review: Draft=${queue?.draft ?? 0}, Menunggu Supervisor=${queue?.pending_supervisor_approval ?? 0}, Menunggu Admin=${queue?.pending_admin_approval ?? 0}, Perlu Revisi=${queue?.needs_revision ?? 0}, Posted=${queue?.approved_posted ?? 0}, Ditolak=${queue?.rejected ?? 0}`,
    '',
    `Pertanyaan pengguna: ${userQuestion}`,
  ]
  return lines.join('\n')
}

function formatFriendlyError(res) {
  if (!res) return 'Layanan AI sedang tidak dapat dihubungi. Silakan coba lagi nanti.'
  if (res.networkError || res.status === 0) {
    return 'Tidak dapat terhubung ke layanan AI. Periksa koneksi jaringan atau server backend Anda.'
  }
  if (res.status === 401) {
    return 'Sesi Anda berakhir. Silakan muat ulang halaman atau masuk kembali untuk memakai Chat AI.'
  }
  if (res.status === 403) {
    return 'Akses Chat AI & Audit dibatasi untuk peran Admin dan Supervisor.'
  }
  if (res.status === 503) {
    return 'Layanan AI belum dikonfigurasi pada server saat ini.'
  }
  return getFriendlyErrorMessage(res, {
    fallback: 'Terjadi kendala saat memproses pertanyaan AI. Silakan coba lagi.',
  })
}

function StructuredAiCard({ narrativeText, data, rawJson }) {
  const [techOpen, setTechOpen] = useState(false)
  const [copiedHash, setCopiedHash] = useState(false)

  const auditFindings = data?.audit_findings
  const findingsList = Array.isArray(data?.findings)
    ? data.findings
    : Array.isArray(auditFindings?.items)
      ? auditFindings.items
      : []
  const queueItems = normalizeQueueItems(data?.journal_queue_status)
  const forecast = data?.quarterly_forecast_1q
  const baseForecast = extractBaseForecast(forecast)
  const txIds = extractTransactionIds(data)
  const sha256 = data?.data_sha256 || ''
  const ruleVer = formatVersionLabel(data?.rule_version || data?.rules_version)

  const hasAnomalies =
    Boolean(auditFindings?.has_anomalies) ||
    (Array.isArray(auditFindings?.items) && auditFindings.items.length > 0) ||
    findingsList.length > 0

  const auditNotes =
    auditFindings?.notes ||
    auditFindings?.summary ||
    (hasAnomalies
      ? 'Ditemukan beberapa poin yang memerlukan peninjauan lebih lanjut.'
      : 'Tidak ditemukan anomali pada data resmi periode ini.')

  const inflow = baseForecast?.cash_inflow ?? baseForecast?.projected_inflow ?? baseForecast?.inflow
  const outflow = baseForecast?.cash_outflow ?? baseForecast?.projected_outflow ?? baseForecast?.outflow
  const netCf = baseForecast?.net_cashflow ?? baseForecast?.projected_net_cashflow ?? baseForecast?.projected_net
  const endingCash =
    baseForecast?.projected_ending_cash ??
    baseForecast?.projected_closing ??
    baseForecast?.ending_cash ??
    baseForecast?.closing_cash
  const hasForecastNumbers =
    inflow !== undefined || outflow !== undefined || netCf !== undefined || endingCash !== undefined

  async function handleCopyHash() {
    if (!sha256) return
    try {
      await navigator.clipboard.writeText(sha256)
      setCopiedHash(true)
      window.setTimeout(() => setCopiedHash(false), 1500)
    } catch {
      // Abaikan bila clipboard dibatasi
    }
  }

  return (
    <div className="bi-ai-card">
      {/* 0. Jawaban Utama (narasi kontekstual AI sesuai pertanyaan pengguna) */}
      {narrativeText && (
        <div className="bi-ai-section bi-ai-narrative-section">
          <div className="bi-ai-narrative">{narrativeText}</div>
        </div>
      )}

      {/* 1. Ringkasan Audit */}
      {(auditFindings || findingsList.length > 0) && (
        <div className="bi-ai-section">
          <div className="bi-ai-section-head">
            <span className="bi-ai-section-title">Ringkasan Audit</span>
            <span className={`bi-ai-badge ${hasAnomalies ? 'is-warn' : 'is-ok'}`}>
              {hasAnomalies ? 'Perlu perhatian' : 'Tidak ada anomali'}
            </span>
          </div>
          <p className="bi-ai-notes">{auditNotes}</p>
          {findingsList.length > 0 && (
            <ul className="bi-ai-findings-list">
              {findingsList.slice(0, 5).map((f, i) => (
                <li key={i}>
                  <strong>{f.title || f.category || 'Temuan'}</strong>
                  {f.description ? ` — ${f.description}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 2. Status Antrean Jurnal */}
      {queueItems.length > 0 && (
        <div className="bi-ai-section">
          <div className="bi-ai-section-title">Status Antrean Jurnal</div>
          <div className="bi-ai-queue-grid">
            {queueItems.map((item) => (
              <div key={item.label} className="bi-ai-queue-item">
                <span>{item.label}</span>
                <strong>{item.count}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Proyeksi 1 Kuartal (base) */}
      {hasForecastNumbers && (
        <div className="bi-ai-section">
          <div className="bi-ai-section-head">
            <span className="bi-ai-section-title">Proyeksi 1 Kuartal (Estimasi Base)</span>
          </div>
          <div className="bi-ai-forecast-grid">
            <div>
              <span>Kas Masuk</span>
              <strong>{formatAiRupiah(inflow ?? 0)}</strong>
            </div>
            <div>
              <span>Kas Keluar</span>
              <strong>{formatAiRupiah(outflow ?? 0)}</strong>
            </div>
            <div>
              <span>Arus Kas Bersih</span>
              <strong>{formatAiRupiah(netCf ?? 0)}</strong>
            </div>
            <div className="is-emphasis">
              <span>Estimasi Kas Akhir</span>
              <strong>{formatAiRupiah(endingCash ?? 0)}</strong>
            </div>
          </div>
          {(forecast?.disclaimer || baseForecast?.disclaimer) && (
            <p className="bi-ai-forecast-disclaimer">
              {forecast?.disclaimer || baseForecast?.disclaimer}
            </p>
          )}
        </div>
      )}

      {/* 4. Detail Teknis & Hash (Collapsed) */}
      <div className="bi-ai-tech">
        <button
          type="button"
          className="bi-ai-tech-toggle"
          onClick={() => setTechOpen((prev) => !prev)}
          aria-expanded={techOpen}
        >
          <span>{techOpen ? 'Sembunyikan Detail Teknis & Hash' : 'Lihat Detail Teknis & Hash'}</span>
          <span aria-hidden="true">{techOpen ? '▴' : '▾'}</span>
        </button>

        {techOpen && (
          <div className="bi-ai-tech-body">
            {ruleVer && (
              <div className="bi-ai-tech-row">
                <span className="bi-ai-tech-label">Versi Aturan:</span>
                <code>{ruleVer}</code>
              </div>
            )}
            {sha256 && (
              <div className="bi-ai-tech-row">
                <span className="bi-ai-tech-label">data_sha256:</span>
                <div className="bi-ai-hash-wrap">
                  <code className="bi-ai-hash">{sha256}</code>
                  <button
                    type="button"
                    className="bi-ai-copy-btn"
                    onClick={() => void handleCopyHash()}
                  >
                    {copiedHash ? 'Disalin' : 'Salin'}
                  </button>
                </div>
              </div>
            )}
            {txIds.length > 0 && (
              <div className="bi-ai-tech-row">
                <span className="bi-ai-tech-label">transaction_ids ({txIds.length}):</span>
                <div className="bi-ai-tx-list">
                  {txIds.map((id) => (
                    <code key={id} className="bi-ai-hash">{id}</code>
                  ))}
                </div>
              </div>
            )}
            <div className="bi-ai-tech-row">
              <span className="bi-ai-tech-label">Raw JSON:</span>
              <pre className="bi-ai-raw-json">{rawJson}</pre>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function BusinessInsightChat({
  idToken,
  session,
  activeMode = 'lean',
  selectedPeriodId = '',
  report = null,
}) {
  const role = getEffectiveRole(session)
  const canUseAI = role === 'admin' || role === 'supervisor'
  const periodKey = selectedPeriodId || report?.period?.id || 'default'
  const periodName = report?.period?.name || 'Periode Aktif'

  const [historyByPeriod, setHistoryByPeriod] = useState({})
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)

  const messages = historyByPeriod[periodKey] || []

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages.length, busy])

  const summary = report?.summary
  const balance = report?.balance_sheet
  const cashflow = report?.cash_flow
  const queue = report?.review_queue
  const hasPostedJournals = Boolean(
    report?.has_posted_journals ?? (summary?.posted_journals > 0),
  )
  const kasUtamaLine = (balance?.lines || []).find(
    (l) => String(l.code) === '1001' || String(l.label || '').toLowerCase().includes('kas utama'),
  )
  const kasUtamaAmount = kasUtamaLine ? Number(kasUtamaLine.amount ?? 0) : 0

  function appendMessage(msg) {
    setHistoryByPeriod((prev) => ({
      ...prev,
      [periodKey]: [...(prev[periodKey] || []), msg],
    }))
  }

  function handleClear() {
    setHistoryByPeriod((prev) => ({
      ...prev,
      [periodKey]: [],
    }))
  }

  async function handleSend(rawText) {
    const question = String(rawText ?? input).trim()
    if (!question || busy || !canUseAI) return

    setInput('')
    appendMessage({ role: 'user', text: question })
    setBusy(true)

    const enrichedQuestion = buildContextualQuestion(question, {
      companyId: session?.companyId || session?.member?.company_id || '',
      activeMode,
      periodName,
      periodStatus: report?.period?.status || '',
      summary,
      balance,
      cashflow,
      queue,
      hasPostedJournals,
      kasUtamaAmount,
      hasKasUtamaLine: Boolean(kasUtamaLine),
    })

    const res = await askAIChat({
      idToken,
      periodId: selectedPeriodId || report?.period?.id || '',
      question: enrichedQuestion,
    })

    setBusy(false)

    if (!res.ok) {
      appendMessage({
        role: 'error',
        text: formatFriendlyError(res),
      })
      return
    }

    const payload = res.data || {}
    const hasMetadata = Boolean(
      payload.audit_findings ||
        payload.journal_queue_status ||
        payload.quarterly_forecast_1q ||
        payload.data_sha256,
    )

    appendMessage({
      role: 'ai',
      text: payload.answer || 'Tidak ada jawaban yang dikembalikan oleh layanan AI.',
      rulesVersion: payload.rules_version || payload.rule_version || '',
      structuredData: hasMetadata ? payload : null,
    })
  }

  return (
    <aside className="finance-panel bi-chat-panel" aria-label="Panel Chat AI & Audit Keuangan">
      <div className="bi-chat-head">
        <div className="bi-chat-head-info">
          <h3>Chat AI &amp; Audit Insight</h3>
          <p className="bi-chat-sub">
            Konteks: <strong>{periodName}</strong> · Mode {MODE_LABELS[activeMode] || 'Lean'} ·{' '}
            {summary?.posted_journals ?? 0} jurnal posted
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            className="finance-btn-secondary bi-chat-clear"
            onClick={handleClear}
            disabled={busy}
          >
            Bersihkan
          </button>
        )}
      </div>

      {!canUseAI && (
        <div className="bi-chat-notice" role="note">
          Fitur Chat AI &amp; Audit tersedia untuk peran <strong>Admin</strong> dan{' '}
          <strong>Supervisor</strong>. Anda tetap dapat meninjau seluruh ringkasan KPI dan grafik di samping.
        </div>
      )}

      <div className="bi-chat-messages" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="bi-chat-empty">
            <strong>Tanyakan apa saja soal {periodName}</strong>
            <p>
              Pilih salah satu rekomendasi di bawah atau tulis pertanyaan mengenai laba, kas,
              neraca, atau antrean jurnal periode aktif.
            </p>
            <div className="bi-empty-bubbles" aria-label="Rekomendasi pertanyaan">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="bi-prompt-bubble"
                  disabled={!canUseAI || busy}
                  onClick={() => void handleSend(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => {
            const parsed = m.role === 'ai' ? parseAiStructuredResponse(m.text) : null
            const mergedData =
              m.role === 'ai'
                ? m.structuredData
                  ? {
                      ...m.structuredData,
                      ...(parsed?.isStructured ? parsed.data : {}),
                    }
                  : parsed?.isStructured
                    ? parsed.data
                    : null
                : null
            const isCard = Boolean(mergedData)
            const narrativeText =
              m.role === 'ai'
                ? parsed?.isStructured
                  ? parsed.narrativeText
                  : String(m.text || '').trim()
                : ''
            const verLabel =
              m.role === 'ai'
                ? formatVersionLabel(m.rulesVersion || mergedData?.rule_version)
                : ''
            const rawJson = isCard ? JSON.stringify(mergedData, null, 2) : ''

            return (
              <div
                key={idx}
                className={`bi-msg is-${m.role} ${isCard ? 'is-structured' : ''}`}
              >
                <div className="bi-msg-meta">
                  {m.role === 'user' ? 'Anda' : m.role === 'error' ? 'Kendala AI' : 'Aruna AI'}
                  {verLabel ? ` · ${verLabel}` : ''}
                </div>
                {isCard ? (
                  <StructuredAiCard
                    narrativeText={narrativeText}
                    data={mergedData}
                    rawJson={rawJson}
                  />
                ) : (
                  <div className="bi-msg-body">{m.text}</div>
                )}
              </div>
            )
          })
        )}
        {busy && (
          <div className="bi-msg is-ai is-loading" role="status">
            <div className="bi-msg-meta">Aruna AI</div>
            <div className="bi-msg-body bi-typing-row">
              <span className="bi-spinner" aria-hidden="true" />
              Menganalisis konteks periode {periodName}...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {messages.length > 0 && (
        <div className="bi-chat-chips" aria-label="Rekomendasi pertanyaan">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="bi-chip"
              disabled={!canUseAI || busy}
              onClick={() => void handleSend(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      <form
        className="bi-chat-form"
        onSubmit={(e) => {
          e.preventDefault()
          void handleSend(input)
        }}
      >
        <input
          type="text"
          className="bi-chat-input"
          placeholder={
            canUseAI
              ? `Tanya insight untuk ${periodName}...`
              : 'Chat AI hanya untuk Admin & Supervisor'
          }
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void handleSend(input)
            }
          }}
          disabled={!canUseAI || busy}
          aria-label="Pertanyaan untuk AI Audit"
        />
        <button
          type="submit"
          className="finance-button bi-chat-send"
          disabled={!canUseAI || busy || !input.trim()}
        >
          {busy ? 'Mengirim...' : 'Kirim'}
        </button>
      </form>

      <p className="bi-chat-disclaimer">
        Analisis AI mengacu pada data resmi yang dimuat untuk periode terpilih dan bukan pengganti
        verifikasi akuntansi final.
      </p>
    </aside>
  )
}
