import { useCallback, useEffect, useState } from 'react'
import { listAgentRuns, startAgentRun, reviewAgentRun } from '../../services/apiService'
import './AuditAgentPanel.css'

const toolLabels = {
  plan_tasks: 'Menyusun rencana', get_journals: 'Membaca jurnal',
  calculate_cashflow: 'Menghitung arus kas',
  analyze_financial_metrics: 'Menganalisis hasil',
  propose_review_task: 'Mengajukan tindak lanjut', finish: 'Menyelesaikan pemeriksaan',
}
const statusLabels = {
  completed: 'Selesai', pending_review: 'Menunggu persetujuan',
  rejected: 'Ditolak', executing: 'Sedang dijalankan', running: 'Diproses',
}
const rupiah = value => value == null || value === '' || !Number.isFinite(Number(value))
  ? '—' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 }).format(Number(value))

export default function AuditAgentPanel({ idToken, periodId }) {
  const [goal, setGoal] = useState('Periksa kondisi arus kas dan usulkan tindak lanjut bila diperlukan.')
  const [runs, setRuns] = useState([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await listAgentRuns(idToken)
      if (res.ok) { setRuns(Array.isArray(res.data) ? res.data : []); setError('') }
      else setError(res.error || 'Riwayat pemeriksaan gagal dimuat.')
    } catch { setError('Riwayat pemeriksaan gagal dimuat.') }
    finally { setLoading(false) }
  }, [idToken])
  useEffect(() => { void load() }, [load])

  async function start(event) {
    event.preventDefault()
    if (!periodId || goal.trim().length < 3) return
    setBusy(true); setError('')
    try {
      const res = await startAgentRun({ idToken, periodId, goal: goal.trim() })
      if (!res.ok) setError(res.error || 'Pemeriksaan gagal.')
      else await load()
    } catch { setError('Pemeriksaan gagal. Silakan coba lagi.') }
    finally { setBusy(false) }
  }
  async function decide(run, decision) {
    setBusy(true); setError('')
    try {
      const res = await reviewAgentRun({ idToken, id: run.id, decision,
        title: decision === 'revise' ? title.trim() : '',
        reason: decision === 'revise' ? reason.trim() : '',
      })
      if (!res.ok) setError(res.error || 'Keputusan gagal disimpan.')
      else { setEditing(null); await load() }
    } catch { setError('Keputusan gagal disimpan. Silakan coba lagi.') }
    finally { setBusy(false) }
  }
  return <section className="agent-panel" aria-label="AI Audit Agent">
    <header className="agent-header">
      <span className="agent-eyebrow">ASISTEN AUDIT</span>
      <h2>AI Audit Agent</h2>
      <p>Periksa jurnal dan arus kas, lalu tinjau usulan sebelum membuat tugas.</p>
    </header>
    <form className="agent-form" onSubmit={start}>
      <label htmlFor="agent-goal">Tujuan pemeriksaan</label>
      <textarea id="agent-goal" value={goal} onChange={e => setGoal(e.target.value)} maxLength={1000} required />
      <div className="agent-form-actions">
        <span>{periodId ? 'Periode fiskal sudah dipilih' : 'Pilih periode fiskal pada panel AI Auditor di bawah.'}</span>
        <button className="agent-primary" disabled={busy || !periodId || goal.trim().length < 3}>
          {busy ? 'Memproses…' : 'Jalankan agen'}
        </button>
      </div>
    </form>
    {error && <div className="agent-error" role="alert">{error} <button type="button" onClick={load} disabled={busy}>Muat ulang riwayat</button></div>}
    <div className="agent-history-heading"><h3>Riwayat pemeriksaan</h3><button type="button" onClick={load} disabled={loading || busy}>Muat ulang</button></div>
    <div aria-live="polite">
      {loading && <p className="agent-muted">Memuat riwayat…</p>}
      {!loading && !error && runs.length === 0 && <p className="agent-muted">Belum ada pemeriksaan. Pilih periode dan jalankan agen untuk memulai.</p>}
      {runs.map(run => <article className="agent-run" key={run.id}>
        <div className="agent-run-heading">
          <h4>{run.goal}</h4>
          <span className={'agent-status ' + (run.status === 'pending_review' ? 'agent-pending' : '')}>{statusLabels[run.status] || run.status}</span>
        </div>
        <p className="agent-muted">{run.created_at ? new Date(run.created_at).toLocaleString('id-ID') : ''}</p>
        {run.summary && <div className="agent-summary"><strong>Ringkasan hasil</strong><p>{run.summary}</p></div>}
        {run.metrics && <div className="agent-metrics">
          {[['Jurnal posted', run.metrics.journal_count], ['Kas masuk', rupiah(run.metrics.cash_in)],
            ['Kas keluar', rupiah(run.metrics.cash_out)], ['Kas bersih', rupiah(run.metrics.net_cash)],
            ['Saldo akhir', rupiah(run.metrics.closing_cash)]].map(([label, value]) =>
              <div key={label}><span>{label}</span><strong>{value ?? '—'}</strong></div>)}
        </div>}
        <details className="agent-details">
          <summary>Rencana dan riwayat alat</summary>
          <h5>Rencana</h5><ol>{(run.plan || []).map((item, i) => <li key={i}>{item}</li>)}</ol>
          <h5>Langkah yang dijalankan</h5><ol>{(run.steps || []).map((step, i) =>
            <li key={i}><strong>{toolLabels[step.tool] || step.tool}</strong> — {step.result}</li>)}</ol>
        </details>
        {run.proposal && <div className="agent-summary"><strong>Usulan tindak lanjut</strong><p>{run.proposal.title}</p><p>{run.proposal.reason}</p></div>}
        {run.status === 'pending_review' && <div className="agent-review">
          <p>Keputusan Admin diperlukan sebelum tugas dibuat.</p>
          <div className="agent-buttons">
            <button className="agent-primary" disabled={busy} onClick={() => decide(run, 'approve')}>Setujui dan buat tugas</button>
            <button disabled={busy} onClick={() => decide(run, 'reject')}>Tolak</button>
            <button disabled={busy} onClick={() => { setEditing(run.id); setTitle(run.proposal?.title || ''); setReason(run.proposal?.reason || '') }}>Revisi</button>
          </div>
          {editing === run.id && <div className="agent-form">
            <label>Judul <input value={title} maxLength={200} onChange={e => setTitle(e.target.value)} /></label>
            <label>Alasan <textarea value={reason} maxLength={3000} onChange={e => setReason(e.target.value)} /></label>
            <button className="agent-primary" disabled={busy || title.trim().length < 3 || reason.trim().length < 3} onClick={() => decide(run, 'revise')}>Simpan revisi</button>
          </div>}
        </div>}
        {run.task_id && <p>Tugas dibuat. Lihat halaman Tugas.</p>}
      </article>)}
    </div>
  </section>
}
