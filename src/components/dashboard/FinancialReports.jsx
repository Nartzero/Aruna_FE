import AppSelect from '../common/AppSelect'
import SearchableSelect from '../common/SearchableSelect'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  exportFinancialReportCsv,
  getFinancialReport,
  listPeriods,
} from '../../services/apiService'
import { formatPeriodOptions } from '../../hooks/useLookupOptions'
import { formatDateID, formatMinorUnit } from '../../utils/money'
import { canAccessNavItem, getEffectiveRole } from '../../utils/rbac'

function formatRatioBPS(bps) {
  if (bps === null || bps === undefined) return '—'
  const pct = Number(bps) / 100
  if (!Number.isFinite(pct)) return '—'
  return `${pct.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`
}

function StatementTable({ title, subtitle, rows, summaryRows, emptyText, badge }) {
  return (
    <article className="finance-panel finance-statement-card">
      <div className="finance-panel-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {badge}
      </div>
      <div className="finance-table-wrap">
        <table className="finance-table">
          <thead>
            <tr>
              <th>Akun</th>
              <th>Kategori</th>
              <th className="num">Nilai</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="finance-table-empty">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((item) => (
                <tr key={`${item.code}-${item.section}-${item.label}`}>
                  <td>
                    <span className="finance-account-label">{item.label}</span>
                    {item.code && <small className="finance-account-code">{item.code}</small>}
                  </td>
                  <td>
                    <span className="finance-section-tag">{item.section || 'Umum'}</span>
                  </td>
                  <td className="num">{formatMinorUnit(item.amount, 'IDR')}</td>
                </tr>
              ))
            )}
          </tbody>
          {summaryRows?.length > 0 && (
            <tfoot>
              {summaryRows.map((row) => (
                <tr key={row.label} className={row.emphasis ? 'is-emphasis' : ''}>
                  <td colSpan={2}>{row.label}</td>
                  <td className="num">{formatMinorUnit(row.amount, 'IDR')}</td>
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
    </article>
  )
}

export default function FinancialReports({ session, operatingMode = 'lean', onNavigate }) {
  const idToken = session?.idToken || ''
  const role = getEffectiveRole(session)
  const canOpenJournals = canAccessNavItem(session, 'journals', operatingMode)

  const [periods, setPeriods] = useState([])
  const [selectedPeriodId, setSelectedPeriodId] = useState('')
  const [selectedMode, setSelectedMode] = useState(operatingMode || 'lean')
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [periodsLoading, setPeriodsLoading] = useState(false)
  const [periodsError, setPeriodsError] = useState('')
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')

  const periodOptions = useMemo(() => formatPeriodOptions(periods), [periods])

  useEffect(() => {
    if (operatingMode === 'lean' || operatingMode === 'growth' || operatingMode === 'enterprise') {
      setSelectedMode(operatingMode)
    }
  }, [operatingMode])

  const loadPeriods = useCallback(async () => {
    if (!idToken) return
    setPeriodsLoading(true)
    setPeriodsError('')
    const res = await listPeriods({ idToken })
    if (res.ok && Array.isArray(res.data)) {
      setPeriods(res.data)
      setPeriodsError('')
      if (res.data.length > 0) {
        const openFirst = res.data.find((p) => String(p.status).toLowerCase() === 'open') || res.data[0]
        setSelectedPeriodId((prev) => prev || openFirst.id || '')
      }
    } else {
      setPeriods([])
      setPeriodsError(res.error || 'Gagal memuat daftar periode fiskal.')
    }
    setPeriodsLoading(false)
  }, [idToken])

  const loadReport = useCallback(
    async ({ periodId = selectedPeriodId, mode = selectedMode } = {}) => {
      if (!idToken) return
      setLoading(true)
      setError('')
      setExportError('')
      const res = await getFinancialReport({
        idToken,
        periodId,
        mode,
      })
      if (!res.ok) {
        setReport(null)
        setError(res.error || 'Gagal memuat laporan keuangan dari server.')
      } else {
        setReport(res.data || null)
        if (!periodId && res.data?.period?.id) {
          setSelectedPeriodId(res.data.period.id)
        }
      }
      setLoading(false)
    },
    [idToken, selectedPeriodId, selectedMode],
  )

  useEffect(() => {
    void loadPeriods()
  }, [loadPeriods])

  useEffect(() => {
    if (!idToken) return
    void loadReport({ periodId: selectedPeriodId, mode: selectedMode })
  }, [idToken, selectedPeriodId, selectedMode, loadReport])

  const canExport = Boolean(
    report ? report.can_export : role === 'admin' || role === 'supervisor' || role === 'executive',
  )

  async function handleExportCsv() {
    if (!canExport || !idToken || exporting) return
    setExporting(true)
    setExportError('')
    const res = await exportFinancialReportCsv({
      idToken,
      periodId: selectedPeriodId || report?.period?.id || '',
      mode: selectedMode,
    })
    if (!res.ok) {
      setExportError(res.error || 'Gagal mengunduh file CSV.')
      setExporting(false)
      return
    }
    const url = window.URL.createObjectURL(res.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = res.filename || 'laporan-keuangan.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
    setExporting(false)
  }

  function handlePrintPdf() {
    if (!canExport) return
    window.print()
  }

  const summary = report?.summary
  const income = report?.income_statement
  const balance = report?.balance_sheet
  const cashflow = report?.cash_flow
  const queue = report?.review_queue
  const ratios = report?.ratios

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
    <div className="finance-reports-wrap">
      <section className="finance-panel finance-reports-toolbar">
        <div className="finance-reports-filters">
          <div className="finance-field finance-field-period">
            <label htmlFor="report-period">Periode Fiskal</label>
            <SearchableSelect
              id="report-period"
              value={selectedPeriodId}
              onChange={(val) => setSelectedPeriodId(val)}
              options={periodOptions}
              loading={periodsLoading}
              error={periodsError}
              onRetry={loadPeriods}
              allowClear={false}
              placeholder="Pilih Periode Fiskal..."
              emptyText="Belum ada periode fiskal."
              ariaLabel="Pilih periode fiskal"
            />
          </div>

          <div className="finance-field">
            <label htmlFor="report-mode">Mode Laporan</label>
            <AppSelect
              id="report-mode"
              value={selectedMode}
              onChange={(e) => setSelectedMode(e.target.value)}
              aria-label="Pilih mode operasi laporan"
            >
              <option value="lean">Lean</option>
              <option value="growth">Growth</option>
              <option value="enterprise">Enterprise</option>
            </AppSelect>
          </div>
        </div>

        <div className="finance-reports-actions">
          <button
            type="button"
            className="finance-btn-secondary"
            onClick={() => void loadReport({ periodId: selectedPeriodId, mode: selectedMode })}
            disabled={loading}
          >
            {loading ? 'Memuat...' : 'Segarkan'}
          </button>
          <button
            type="button"
            className="finance-btn-secondary"
            onClick={handlePrintPdf}
            disabled={!canExport || !report || loading}
            title={canExport ? 'Cetak atau simpan laporan sebagai PDF' : 'Akses export dibatasi untuk Supervisor, Admin/Owner, dan Executive'}
          >
            Cetak / PDF
          </button>
          <button
            type="button"
            className="finance-button"
            onClick={handleExportCsv}
            disabled={!canExport || !report || exporting || loading}
            title={canExport ? 'Unduh laporan dalam format CSV' : 'Akses export dibatasi untuk Supervisor, Admin/Owner, dan Executive'}
          >
            {exporting ? 'Mengunduh...' : 'Export CSV'}
          </button>
        </div>
      </section>

      {!canExport && (
        <div className="finance-banner" role="note">
          Anda masuk sebagai <strong>Staff</strong>. Anda dapat meninjau ringkasan resmi dan status jurnal milik Anda; fitur export CSV/PDF dibatasi untuk Supervisor, Owner/Admin, dan Executive.
        </div>
      )}

      {exportError && (
        <div className="finance-error-box" role="alert">
          <span>{exportError}</span>
        </div>
      )}

      {loading && !report && (
        <section className="finance-panel">
          <div className="finance-loading-state" role="status">
            Memuat laporan keuangan periode terpilih...
          </div>
        </section>
      )}

      {error && (
        <section className="finance-panel finance-error-panel" role="alert">
          <div>
            <h3>Gagal memuat laporan keuangan</h3>
            <p>{error}</p>
          </div>
          <button
            type="button"
            className="finance-button"
            onClick={() => void loadReport({ periodId: selectedPeriodId, mode: selectedMode })}
          >
            Coba Lagi
          </button>
        </section>
      )}

      {!error && report && !report.period_found && (
        <section className="finance-panel finance-empty-card" role="status">
          <h3>Belum ada periode fiskal</h3>
          <p>{report.message || 'Silakan buat periode fiskal terlebih dahulu di menu COA & Periode.'}</p>
          {canAccessNavItem(session, 'coa_periods', operatingMode) && onNavigate && (
            <button type="button" className="finance-button" onClick={() => onNavigate('coa_periods')}>
              Buka COA &amp; Periode
            </button>
          )}
        </section>
      )}

      {!error && report && report.period_found && (
        <>
          {!report.has_data && (
            <div className="finance-banner" role="status">
              {report.message ||
                'Belum ada jurnal yang disetujui & diposting pada periode ini. Angka Rp 0,00 ditampilkan setelah pengecekan data selesai.'}
            </div>
          )}

          <div className="finance-kpis">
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
              <small>Total Aset</small>
              <strong>{formatMinorUnit(summary?.total_assets ?? 0, 'IDR')}</strong>
              <span className="finance-muted">
                Status Neraca: {balance?.balanced ? 'Seimbang' : 'Perlu cek selisih'}
              </span>
            </article>
            <article className="finance-panel finance-kpi-card">
              <small>Kas Akhir</small>
              <strong>{formatMinorUnit(summary?.ending_cash ?? 0, 'IDR')}</strong>
              <span className="finance-muted">
                Jurnal Posted: {summary?.posted_journals ?? 0}
              </span>
            </article>
          </div>

          <section className="finance-panel">
            <div className="finance-panel-head">
              <div>
                <h3>Antrean Review &amp; Sinkronisasi Jurnal</h3>
                <p>
                  Disinkronkan langsung dengan alur persetujuan di Jurnal &amp; Dual-Approval
                  {queue?.scope === 'own' ? ' (hanya jurnal yang Anda buat).' : ' (seluruh perusahaan).'}
                </p>
              </div>
              {canOpenJournals && onNavigate && (
                <button
                  type="button"
                  className="finance-btn-secondary"
                  onClick={() => onNavigate('journals')}
                >
                  Buka Jurnal &amp; Dual-Approval
                </button>
              )}
            </div>
            <div className="finance-queue-grid">
              {queueItems.map((item) => (
                <div key={item.label} className={`finance-queue-item tone-${item.tone}`}>
                  <span className="finance-queue-label">{item.label}</span>
                  <strong className="finance-queue-count">{item.count}</strong>
                </div>
              ))}
            </div>
          </section>

          <div className="finance-reports-grid">
            <StatementTable
              title="Laba Rugi"
              subtitle="Ringkasan pendapatan, beban, dan laba periode berjalan (approved_posted)."
              rows={income?.lines || []}
              emptyText="Belum ada transaksi pendapatan atau beban yang diposting pada periode ini."
              summaryRows={[
                { label: 'Laba Kotor', amount: income?.gross_profit ?? 0 },
                { label: 'Laba Usaha (EBIT)', amount: income?.ebit ?? 0 },
                { label: 'Laba Bersih', amount: income?.net_income ?? 0, emphasis: true },
              ]}
            />

            <StatementTable
              title="Neraca"
              subtitle="Posisi aset, liabilitas, dan ekuitas (termasuk laba berjalan)."
              rows={balance?.lines || []}
              emptyText="Belum ada saldo aset, liabilitas, atau ekuitas pada periode ini."
              badge={
                <span className={`finance-status-pill ${balance?.balanced ? 'is-ok' : 'is-warn'}`}>
                  {balance?.balanced ? 'Seimbang' : `Selisih ${formatMinorUnit(balance?.delta ?? 0, 'IDR')}`}
                </span>
              }
              summaryRows={[
                { label: 'Total Aset', amount: balance?.total_assets ?? 0, emphasis: true },
                { label: 'Total Liabilitas', amount: balance?.total_liabilities ?? 0 },
                { label: 'Total Ekuitas (incl. Laba Berjalan)', amount: balance?.total_equity ?? 0 },
              ]}
            />
          </div>

          <section className="finance-panel">
            <div className="finance-panel-head">
              <div>
                <h3>Arus Kas</h3>
                <p>Pergerakan kas dan bank dari jurnal resmi pada periode terpilih.</p>
              </div>
              {report.generated_at && (
                <small>Diperbarui: {formatDateID(report.generated_at, { withTime: true })}</small>
              )}
            </div>
            <div className="finance-cashflow-strip">
              <div className="finance-cashflow-cell">
                <span>Kas Awal</span>
                <strong>{formatMinorUnit(cashflow?.opening_cash ?? 0, 'IDR')}</strong>
              </div>
              <div className="finance-cashflow-cell">
                <span>Kas Masuk</span>
                <strong className="is-pos">{formatMinorUnit(cashflow?.cash_inflow ?? 0, 'IDR')}</strong>
              </div>
              <div className="finance-cashflow-cell">
                <span>Kas Keluar</span>
                <strong className="is-neg">{formatMinorUnit(cashflow?.cash_outflow ?? 0, 'IDR')}</strong>
              </div>
              <div className="finance-cashflow-cell">
                <span>Arus Kas Bersih</span>
                <strong>{formatMinorUnit(cashflow?.net_cashflow ?? 0, 'IDR')}</strong>
              </div>
              <div className="finance-cashflow-cell is-total">
                <span>Kas Akhir</span>
                <strong>{formatMinorUnit(cashflow?.ending_cash ?? 0, 'IDR')}</strong>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
