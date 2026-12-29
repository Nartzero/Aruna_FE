import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getFinancialReport, listPeriods } from '../../services/apiService'
import { formatPeriodOptions } from '../../hooks/useLookupOptions'
import { formatMinorUnit } from '../../utils/money'
import { canAccessNavItem } from '../../utils/rbac'
import SearchableSelect from '../common/SearchableSelect'
import FinancialReports from './FinancialReports'
import ReportCharts from './ReportCharts'
import BusinessInsightChat from './BusinessInsightChat'

const PRODUCTS = [
  ['Treasury & Cash Management', 0, 'Kas, bank dan arus kas', 'cashflow'],
  ['Sales, Billing & AR', 0, 'Penjualan, faktur dan piutang', 'subledger'],
  ['Procurement & AP', 0, 'Pembelian dan utang supplier', 'subledger'],
  ['Warehouse & Supply Chain', 0, 'Persediaan dan pergerakan barang', null],
  ['HR & Payroll', 0, 'Gaji dan beban tenaga kerja', null],
  ['Accounting / General Ledger', 0, 'Jurnal dan buku besar', 'journals'],
  ['Operations & Asset Management', 1, 'Aset tetap dan penyusutan', 'subledger'],
  ['Tax', 1, 'Rekap pajak dan rekonsiliasi fiskal', null],
  ['Internal Control & Risk', 1, 'Pemantauan persetujuan dan temuan', 'rbac_requests'],
  ['Corporate Secretary & Legal', 2, 'Dokumen legal dan kepemilikan', null],
  ['FP&A / Strategy', 2, 'Anggaran dan proyeksi', 'cashflow'],
  ['Internal Audit / Final Audit', 2, 'Review dan penutupan periode', 'ai_tracer'],
]

const MODE_LABELS = {
  lean: 'Lean',
  growth: 'Growth',
  enterprise: 'Enterprise',
}

const tier = (mode) => (mode === 'enterprise' ? 2 : mode === 'growth' ? 1 : 0)

function formatRatioBPS(bps) {
  if (bps === null || bps === undefined) return '—'
  const pct = Number(bps) / 100
  if (!Number.isFinite(pct)) return '—'
  return `${pct.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`
}

export default function FinanceOverview({
  session,
  operatingMode,
  onNavigate,
  initialView = 'insight',
}) {
  const idToken = session?.idToken || ''
  const rawMode = String(
    operatingMode || session?.member?.operating_mode || 'lean',
  ).toLowerCase()
  const activeMode =
    rawMode === 'growth' || rawMode === 'enterprise' ? rawMode : 'lean'
  const level = tier(activeMode)
  const canOpenJournals = canAccessNavItem(session, 'journals', activeMode)

  const [view, setView] = useState(initialView)
  const [periods, setPeriods] = useState([])
  const [selectedPeriodId, setSelectedPeriodId] = useState('')
  const [periodsLoading, setPeriodsLoading] = useState(false)
  const [periodsError, setPeriodsError] = useState('')
  const reportRequest = useRef(0)
  const [report, setReport] = useState(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState('')

  const periodOptions = useMemo(() => formatPeriodOptions(periods), [periods])

  const loadPeriods = useCallback(async () => {
    if (!idToken) return
    setPeriodsLoading(true)
    setPeriodsError('')
    const res = await listPeriods({ idToken })
    if (res.ok && Array.isArray(res.data)) {
      setPeriods(res.data)
      setPeriodsError('')
      if (res.data.length > 0) {
        const openFirst =
          res.data.find((p) => String(p.status).toLowerCase() === 'open') || res.data[0]
        setSelectedPeriodId((prev) => prev || openFirst.id || '')
      }
    } else {
      setPeriods([])
      setPeriodsError(res.error || 'Gagal memuat daftar periode fiskal.')
    }
    setPeriodsLoading(false)
  }, [idToken])

  const loadReport = useCallback(
    async (periodId = selectedPeriodId) => {
      if (!idToken) return
      const request = ++reportRequest.current
      setReportLoading(true)
      setReportError('')
      const res = await getFinancialReport({
        idToken,
        periodId,
        mode: activeMode,
      })
      if (request !== reportRequest.current) return
      if (!res.ok) {
        setReport(null)
        setReportError(res.error || 'Gagal memuat ringkasan keuangan periode aktif.')
      } else {
        setReport(res.data || null)
        if (!periodId && res.data?.period?.id) {
          setSelectedPeriodId(res.data.period.id)
        }
      }
      setReportLoading(false)
    },
    [idToken, selectedPeriodId, activeMode],
  )

  useEffect(() => {
    const tid = window.setTimeout(() => {
      void loadPeriods()
    }, 0)
    return () => window.clearTimeout(tid)
  }, [loadPeriods])

  useEffect(() => {
    if (!idToken || view !== 'insight') return undefined
    const tid = window.setTimeout(() => {
      void loadReport(selectedPeriodId)
    }, 0)
    return () => {
      window.clearTimeout(tid)
      reportRequest.current += 1
    }
  }, [idToken, view, selectedPeriodId, loadReport])

  const summary = report?.summary
  const income = report?.income_statement
  const balance = report?.balance_sheet
  const cashflow = report?.cash_flow
  const queue = report?.review_queue
  const ratios = report?.ratios

  const postedCount = summary?.posted_journals ?? queue?.approved_posted ?? 0
  const journalCount = report?.journal_count ?? queue?.total ?? 0
  const hasPostedJournals = Boolean(report?.has_posted_journals ?? postedCount > 0)

  const kasUtamaLine = (balance?.lines || []).find(
    (l) => String(l.code) === '1001' || String(l.label || '').toLowerCase().includes('kas utama'),
  )
  const kasUtamaAmount = kasUtamaLine ? Number(kasUtamaLine.amount ?? 0) : 0
  const endingCashAmount = Number(cashflow?.ending_cash ?? summary?.ending_cash ?? 0)
  const hasCashMismatch = Boolean(kasUtamaLine && kasUtamaAmount !== endingCashAmount)

  const queueItems = [
    { label: 'Draft', count: queue?.draft ?? 0, tone: 'neutral' },
    {
      label: 'Menunggu ACC Supervisor',
      count: queue?.pending_supervisor_approval ?? 0,
      tone: 'warn',
    },
    {
      label: 'Menunggu ACC Admin',
      count: queue?.pending_admin_approval ?? 0,
      tone: 'warn',
    },
    { label: 'Perlu Revisi', count: queue?.needs_revision ?? 0, tone: 'danger' },
    { label: 'Approved & Posted', count: queue?.approved_posted ?? 0, tone: 'ok' },
    { label: 'Ditolak', count: queue?.rejected ?? 0, tone: 'danger' },
  ]

  return (
    <div className="finance-view">
      <div className="finance-intro">
        <div>
          <div className="finance-eyebrow">ARUNA FINANCE</div>
          <h2>Dashboard keuangan</h2>
          <p>Kinerja dan wawasan bisnis perusahaan.</p>
        </div>
        <div
          className={`finance-mode-badge is-${activeMode}`}
          role="status"
          aria-label={`Mode aktif perusahaan: ${MODE_LABELS[activeMode]}`}
        >
          <span className="finance-mode-dot" aria-hidden="true" />
          <span>Mode {MODE_LABELS[activeMode]}</span>
        </div>
      </div>

      <div className="finance-tabs" aria-label="Tampilan dashboard">
        {[
          ['insight', 'Business Insight'],
          ['products', 'Produk Keuangan'],
          ['reports', 'Laporan'],
        ].map(([id, label]) => (
          <button
            key={id}
            className={view === id ? 'selected' : ''}
            aria-pressed={view === id}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'reports' ? (
        <FinancialReports session={session} operatingMode={activeMode} onNavigate={onNavigate} />
      ) : view === 'products' ? (
        <section className="finance-panel">
          <h3>Produk Keuangan</h3>
          <p>Modul sesuai paket dan akses akun.</p>
          <div className="finance-products">
            {PRODUCTS.filter(([, min]) => min <= level).map(([name, , desc, target]) => {
              const available = target && canAccessNavItem(session, target, activeMode)
              return (
                <article className="finance-product" key={name}>
                  <h4>{name}</h4>
                  <p>{desc}</p>
                  {available ? (
                    <button className="finance-link" onClick={() => onNavigate(target)}>
                      Buka modul
                    </button>
                  ) : (
                    <span className="finance-muted">Belum tersedia untuk akun ini</span>
                  )}
                </article>
              )
            })}
          </div>
        </section>
      ) : (
        <div className="bi-wrap">
          <section className="finance-panel finance-reports-toolbar">
            <div className="finance-reports-filters">
              <div className="finance-field finance-field-period">
                <label htmlFor="insight-period">Periode Fiskal</label>
                <SearchableSelect
                  id="insight-period"
                  value={selectedPeriodId}
                  onChange={(val) => setSelectedPeriodId(val)}
                  options={periodOptions}
                  loading={periodsLoading}
                  error={periodsError}
                  onRetry={loadPeriods}
                  allowClear={false}
                  placeholder="Pilih Periode Fiskal..."
                  emptyText="Belum ada periode fiskal."
                  ariaLabel="Pilih periode fiskal Business Insight"
                />
              </div>

              <div className="finance-field finance-field-mode">
                <span>Mode Aktif</span>
                <div
                  className={`finance-mode-badge is-${activeMode}`}
                  role="status"
                  aria-label={`Mode aktif perusahaan: ${MODE_LABELS[activeMode]}`}
                >
                  <span className="finance-mode-dot" aria-hidden="true" />
                  <span>{MODE_LABELS[activeMode]}</span>
                </div>
              </div>
            </div>

            <div className="finance-reports-actions">
              <button
                type="button"
                className="finance-btn-secondary"
                onClick={() => void loadReport(selectedPeriodId)}
                disabled={reportLoading}
              >
                {reportLoading ? 'Memuat...' : 'Segarkan'}
              </button>
              {canOpenJournals && onNavigate && (
                <button
                  type="button"
                  className="finance-btn-secondary"
                  onClick={() => onNavigate('journals')}
                >
                  Buka Jurnal &amp; Dual-Approval
                </button>
              )}
              <button
                type="button"
                className="finance-button"
                onClick={() => setView('reports')}
              >
                Lihat Tab Laporan
              </button>
            </div>
          </section>

          <div className="bi-context-line" role="status">
            Berdasarkan data resmi periode aktif
            {report?.period?.name ? ` ${report.period.name}` : ''} (<strong>{postedCount} jurnal posted</strong>)
          </div>

          <div className="bi-split-layout">
            <div className="bi-left-col">
              {reportError && (
                <section className="finance-panel finance-error-panel" role="alert">
                  <div>
                    <h3>Gagal memuat data Business Insight</h3>
                    <p>{reportError}</p>
                  </div>
                  <button
                    type="button"
                    className="finance-button"
                    onClick={() => void loadReport(selectedPeriodId)}
                  >
                    Coba Lagi
                  </button>
                </section>
              )}

              {reportLoading && !report && !reportError && (
                <section className="finance-panel">
                  <div className="finance-loading-state" role="status">
                    Memuat ringkasan dan grafik periode terpilih...
                  </div>
                </section>
              )}

              {!reportError && report && (
                <>
                  {(!hasPostedJournals || hasCashMismatch) && (
                    <div className="bi-audit-callout" role="status">
                      <strong>Catatan Audit Data</strong>
                      {!hasPostedJournals && (
                        <p>
                          {report.message ||
                            (journalCount > 0
                              ? `Terdapat ${journalCount} jurnal pada periode ${report.period?.name || '-'}, namun belum ada yang berstatus approved_posted. Nilai Rp 0,00 ditampilkan sebagai kondisi resmi sebelum jurnal disetujui.`
                              : `Belum ada jurnal yang tercatat pada periode ${report.period?.name || '-'}.`)}
                        </p>
                      )}
                      {hasCashMismatch && (
                        <p>
                          Saldo <strong>Kas Utama</strong> di Neraca (
                          {formatMinorUnit(kasUtamaAmount, 'IDR')}) berbeda dengan{' '}
                          <strong>Kas Akhir</strong> di Arus Kas (
                          {formatMinorUnit(endingCashAmount, 'IDR')}). Periksa flag{' '}
                          <em>Akun Kas / Bank</em> pada Bagan Akun (COA).
                        </p>
                      )}
                    </div>
                  )}

                  <div className="finance-kpis bi-kpi-strip">
                    <article className="finance-panel finance-kpi-card">
                      <small>Total Pendapatan</small>
                      <strong>{formatMinorUnit(summary?.revenue ?? 0, 'IDR')}</strong>
                      <span className="finance-muted">
                        Periode: {report.period?.name || '-'}
                      </span>
                    </article>
                    <article className="finance-panel finance-kpi-card">
                      <small>Laba Bersih</small>
                      <strong>{formatMinorUnit(summary?.net_income ?? 0, 'IDR')}</strong>
                      <span className="finance-muted">
                        Margin Bersih: {formatRatioBPS(ratios?.npm_bps)}
                      </span>
                    </article>
                    <article className="finance-panel finance-kpi-card">
                      <small>Kas Akhir</small>
                      <strong>{formatMinorUnit(endingCashAmount, 'IDR')}</strong>
                      <span className="finance-muted">
                        Neraca: {balance?.balanced ? 'Seimbang' : 'Perlu cek selisih'}
                      </span>
                    </article>
                    <article className="finance-panel finance-kpi-card">
                      <small>Jurnal Resmi (Approved &amp; Posted)</small>
                      <strong>{postedCount}</strong>
                      <span className="finance-muted">
                        Total Antrean: {journalCount} jurnal
                      </span>
                    </article>
                  </div>

                  <ReportCharts
                    periodName={report.period?.name || '-'}
                    hasPostedJournals={hasPostedJournals}
                    queueItems={queueItems}
                    queueTotal={journalCount}
                    income={income}
                    balance={balance}
                    cashflow={cashflow}
                  />
                </>
              )}
            </div>

            <div className="bi-right-col">
              <BusinessInsightChat
                idToken={idToken}
                session={session}
                activeMode={activeMode}
                selectedPeriodId={selectedPeriodId}
                report={report}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
