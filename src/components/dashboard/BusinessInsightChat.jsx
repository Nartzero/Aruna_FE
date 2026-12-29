import { useEffect, useRef, useState } from 'react'
import { askAIChat } from '../../services/apiService'
import { formatMinorUnit } from '../../utils/money'
import { getEffectiveRole } from '../../utils/rbac'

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
  return res.error || 'Terjadi kendala saat memproses pertanyaan AI. Silakan coba lagi.'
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

    appendMessage({
      role: 'ai',
      text: res.data?.answer || 'Tidak ada jawaban yang dikembalikan oleh layanan AI.',
      rulesVersion: res.data?.rules_version || '',
    })
  }

  return (
    <aside className="finance-panel bi-chat-panel" aria-label="Panel Chat AI & Audit Keuangan">
      <div className="bi-chat-head">
        <div>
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

      <div className="bi-chat-chips" aria-label="Pertanyaan cepat">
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

      <div className="bi-chat-messages" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="bi-chat-empty">
            <strong>Tanyakan apa saja soal {periodName}</strong>
            <p>
              Pilih salah satu pertanyaan cepat di atas atau tulis pertanyaan mengenai laba, kas,
              neraca, atau antrean jurnal periode aktif.
            </p>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div key={idx} className={`bi-msg is-${m.role}`}>
              <div className="bi-msg-meta">
                {m.role === 'user' ? 'Anda' : m.role === 'error' ? 'Kendala AI' : 'Aruna AI'}
                {m.rulesVersion ? ` · v${m.rulesVersion}` : ''}
              </div>
              <div className="bi-msg-body">{m.text}</div>
            </div>
          ))
        )}
        {busy && (
          <div className="bi-msg is-ai is-loading" role="status">
            <div className="bi-msg-meta">Aruna AI</div>
            <div className="bi-msg-body">Menganalisis konteks periode {periodName}...</div>
          </div>
        )}
        <div ref={endRef} />
      </div>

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
