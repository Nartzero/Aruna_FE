import { formatMinorUnit } from '../../utils/money'

function toAbsNumber(val) {
  const n = Number(val ?? 0)
  return Number.isFinite(n) ? Math.abs(n) : 0
}

function toNumber(val) {
  const n = Number(val ?? 0)
  return Number.isFinite(n) ? n : 0
}

function sumMinor(a, b) {
  try {
    return (BigInt(String(a ?? 0)) + BigInt(String(b ?? 0))).toString()
  } catch {
    return toNumber(a) + toNumber(b)
  }
}

function pctHeight(val, maxVal) {
  if (!maxVal || maxVal <= 0) return 0
  const raw = (Math.abs(val) / maxVal) * 100
  if (val !== 0 && raw < 4) return 4
  return Math.min(100, raw)
}

function pctWidth(val, maxVal) {
  if (!maxVal || maxVal <= 0) return 0
  const raw = (Math.abs(val) / maxVal) * 100
  if (val !== 0 && raw < 3) return 3
  return Math.min(100, raw)
}

function EmptyChartNote({ text }) {
  return (
    <div className="finance-chart-note" role="status">
      {text}
    </div>
  )
}

export default function ReportCharts({
  periodName = '-',
  hasPostedJournals = false,
  queueItems = [],
  queueTotal = 0,
  income,
  balance,
  cashflow,
}) {
  const maxQueue = Math.max(1, ...queueItems.map((i) => toNumber(i.count)))

  const incomeSeries = [
    { label: 'Pendapatan Usaha', value: toNumber(income?.revenue), tone: 'indigo' },
    { label: 'Laba Kotor', value: toNumber(income?.gross_profit), tone: 'blue' },
    { label: 'Laba Usaha (EBIT)', value: toNumber(income?.ebit), tone: 'violet' },
    {
      label: 'Laba Bersih',
      value: toNumber(income?.net_income),
      tone: toNumber(income?.net_income) < 0 ? 'neg' : 'pos',
    },
  ]
  const incomeAmounts = [income?.revenue, income?.gross_profit, income?.ebit, income?.net_income]
  const maxIncome = Math.max(0, ...incomeSeries.map((s) => toAbsNumber(s.value)))

  const totalAssets = toNumber(balance?.total_assets)
  const totalLiabilities = toNumber(balance?.total_liabilities)
  const totalEquity = toNumber(balance?.total_equity)
  const kasUtamaLine = (balance?.lines || []).find(
    (l) => String(l.code) === '1001' || String(l.label || '').toLowerCase().includes('kas utama'),
  )
  const kasUtamaAmount = kasUtamaLine?.amount ?? 0
  const liabPlusEquity = totalLiabilities + totalEquity
  const maxBalance = Math.max(0, toAbsNumber(totalAssets), toAbsNumber(liabPlusEquity))

  const cashSeries = [
    { label: 'Kas Awal', value: toNumber(cashflow?.opening_cash), tone: 'slate' },
    { label: 'Kas Masuk', value: toNumber(cashflow?.cash_inflow), tone: 'pos' },
    { label: 'Kas Keluar', value: toNumber(cashflow?.cash_outflow), tone: 'neg' },
    {
      label: 'Arus Kas Bersih',
      value: toNumber(cashflow?.net_cashflow),
      tone: toNumber(cashflow?.net_cashflow) < 0 ? 'neg' : 'blue',
    },
    { label: 'Kas Akhir', value: toNumber(cashflow?.ending_cash), tone: 'indigo' },
  ]
  const cashAmounts = [cashflow?.opening_cash, cashflow?.cash_inflow, cashflow?.cash_outflow, cashflow?.net_cashflow, cashflow?.ending_cash]
  const maxCash = Math.max(0, ...cashSeries.map((s) => toAbsNumber(s.value)))

  return (
    <div className="finance-charts-grid" aria-label="Visualisasi data laporan keuangan">
      {/* 1. Antrean Review & Sinkronisasi Jurnal */}
      <article className="finance-panel finance-chart-card">
        <div className="finance-panel-head">
          <div>
            <h3>Distribusi Antrean Review Jurnal</h3>
            <p>Total {queueTotal} jurnal pada periode {periodName}.</p>
          </div>
          <span className={`finance-status-pill ${hasPostedJournals ? 'is-ok' : 'is-warn'}`}>
            {hasPostedJournals ? 'Ada Posted' : 'Belum Ada Posted'}
          </span>
        </div>

        <div className="finance-hbar-list">
          {queueItems.map((item) => {
            const count = toNumber(item.count)
            const share = queueTotal > 0 ? Math.round((count / queueTotal) * 100) : 0
            return (
              <div key={item.label} className="finance-hbar-row">
                <div className="finance-hbar-meta">
                  <span>{item.label}</span>
                  <strong>
                    {count} <small>({share}%)</small>
                  </strong>
                </div>
                <div className="finance-hbar-track" aria-hidden="true">
                  <div
                    className={`finance-hbar-fill tone-${item.tone}`}
                    style={{ width: `${pctWidth(count, maxQueue)}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        {queueTotal === 0 && (
          <EmptyChartNote text={`Belum ada jurnal yang tercatat pada periode ${periodName}.`} />
        )}
      </article>

      {/* 2. Laba Rugi */}
      <article className="finance-panel finance-chart-card">
        <div className="finance-panel-head">
          <div>
            <h3>Grafik Laba Rugi</h3>
            <p>Ringkasan kinerja usaha (hanya jurnal disetujui &amp; diposting).</p>
          </div>
        </div>

        <div className="finance-vbar-chart" role="img" aria-label="Grafik batang Laba Rugi">
          {incomeSeries.map((s, index) => (
            <div key={s.label} className="finance-vbar-col">
              <div className="finance-vbar-value">{formatMinorUnit(incomeAmounts[index] ?? 0, 'IDR')}</div>
              <div className="finance-vbar-track">
                <div
                  className={`finance-vbar-fill tone-${s.tone}`}
                  style={{ height: `${pctHeight(s.value, maxIncome)}%` }}
                />
              </div>
              <div className="finance-vbar-label">{s.label}</div>
            </div>
          ))}
        </div>

        {!hasPostedJournals && (
          <EmptyChartNote
            text={`Belum ada jurnal berstatus approved_posted pada periode ${periodName}. Nilai Rp 0,00 mencerminkan belum adanya transaksi resmi.`}
          />
        )}
      </article>

      {/* 3. Neraca */}
      <article className="finance-panel finance-chart-card">
        <div className="finance-panel-head">
          <div>
            <h3>Komposisi Neraca</h3>
            <p>Perbandingan Total Aset vs Total Liabilitas &amp; Ekuitas.</p>
          </div>
          <span className={`finance-status-pill ${balance?.balanced ? 'is-ok' : 'is-warn'}`}>
            {balance?.balanced ? 'Seimbang' : `Selisih ${formatMinorUnit(balance?.delta ?? 0, 'IDR')}`}
          </span>
        </div>

        <div className="finance-balance-bars">
          <div className="finance-balance-row">
            <div className="finance-hbar-meta">
              <span>
                Total Aset
                {kasUtamaLine && (
                  <small className="finance-sub-meta"> (termasuk Kas Utama: {formatMinorUnit(kasUtamaAmount, 'IDR')})</small>
                )}
              </span>
              <strong>{formatMinorUnit(balance?.total_assets ?? 0, 'IDR')}</strong>
            </div>
            <div className="finance-hbar-track is-tall" aria-hidden="true">
              <div
                className="finance-hbar-fill tone-indigo"
                style={{ width: `${pctWidth(totalAssets, maxBalance)}%` }}
              />
            </div>
          </div>

          <div className="finance-balance-row">
            <div className="finance-hbar-meta">
              <span>Total Liabilitas + Total Ekuitas (incl. Laba Berjalan)</span>
              <strong>{formatMinorUnit(sumMinor(balance?.total_liabilities, balance?.total_equity), 'IDR')}</strong>
            </div>
            <div className="finance-hbar-track is-tall is-stacked" aria-hidden="true">
              <div
                className="finance-hbar-fill tone-warn"
                style={{ width: `${pctWidth(totalLiabilities, maxBalance)}%` }}
                title={`Total Liabilitas: ${formatMinorUnit(balance?.total_liabilities ?? 0, 'IDR')}`}
              />
              <div
                className="finance-hbar-fill tone-ok"
                style={{ width: `${pctWidth(totalEquity, maxBalance)}%` }}
                title={`Total Ekuitas: ${formatMinorUnit(balance?.total_equity ?? 0, 'IDR')}`}
              />
            </div>
            <div className="finance-legend-row">
              <span>
                <i className="finance-dot tone-warn" /> Liabilitas: {formatMinorUnit(balance?.total_liabilities ?? 0, 'IDR')}
              </span>
              <span>
                <i className="finance-dot tone-ok" /> Ekuitas: {formatMinorUnit(balance?.total_equity ?? 0, 'IDR')}
              </span>
            </div>
          </div>
        </div>

        {!hasPostedJournals && maxBalance === 0 && (
          <EmptyChartNote
            text={`Belum ada saldo aset, liabilitas, atau ekuitas yang diposting pada periode ${periodName}.`}
          />
        )}
      </article>

      {/* 4. Arus Kas */}
      <article className="finance-panel finance-chart-card">
        <div className="finance-panel-head">
          <div>
            <h3>Grafik Arus Kas</h3>
            <p>Pergerakan kas dan bank dari akun berlabel Kas / Bank.</p>
          </div>
        </div>

        <div className="finance-vbar-chart is-five" role="img" aria-label="Grafik batang Arus Kas">
          {cashSeries.map((s, index) => (
            <div key={s.label} className="finance-vbar-col">
              <div className="finance-vbar-value">{formatMinorUnit(cashAmounts[index] ?? 0, 'IDR')}</div>
              <div className="finance-vbar-track">
                <div
                  className={`finance-vbar-fill tone-${s.tone}`}
                  style={{ height: `${pctHeight(s.value, maxCash)}%` }}
                />
              </div>
              <div className="finance-vbar-label">{s.label}</div>
            </div>
          ))}
        </div>

        {!hasPostedJournals && maxCash === 0 && (
          <EmptyChartNote
            text={`Belum ada mutasi kas yang diposting pada periode ${periodName}.`}
          />
        )}
      </article>
    </div>
  )
}
