import { useCallback, useEffect, useState } from 'react'
import { listAgentRuns, startAgentRun, reviewAgentRun } from '../../services/apiService'

export default function AuditAgentPanel({ idToken, periodId }) {
  const [goal, setGoal] = useState('Periksa kondisi arus kas dan usulkan tindak lanjut bila diperlukan.')
  const [runs, setRuns] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const load = useCallback(async () => {
    const res = await listAgentRuns(idToken)
    if (res.ok) setRuns(Array.isArray(res.data) ? res.data : [])
    else setError(res.error || 'Riwayat gagal dimuat.')
  }, [idToken])
  useEffect(() => { void load() }, [load])

  async function start(event) {
    event.preventDefault()
    if (!periodId || !goal.trim()) return
    setBusy(true); setError('')
    const res = await startAgentRun({ idToken, periodId, goal: goal.trim() })
    if (!res.ok) setError(res.error || 'Pemeriksaan gagal.')
    else await load()
    setBusy(false)
  }
  async function decide(run, decision) {
    setBusy(true); setError('')
    const res = await reviewAgentRun({ idToken, id: run.id, decision,
      title: decision === 'revise' ? title : '',
      reason: decision === 'revise' ? reason : '',
    })
    if (!res.ok) setError(res.error || 'Keputusan gagal disimpan.')
    else { setEditing(null); await load() }
    setBusy(false)
  }
  return (
    <section className="dash-card">
      <h2 className="dash-card-title">AI Audit Agent</h2>
      <p>Masukkan tujuan untuk periode fiskal yang dipilih pada panel auditor.</p>
      <form onSubmit={start}>
        <label className="field">Tujuan pemeriksaan
          <textarea className="dash-input" value={goal} onChange={e => setGoal(e.target.value)} maxLength={1000} required />
        </label>
        <button className="btn btn-primary" disabled={busy || !periodId || goal.trim().length < 3}>
          {busy ? 'Memproses...' : 'Jalankan agen'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {runs.map(run => (
        <article className="dash-card" key={run.id}>
          <h3>{run.goal}</h3><p>Periode {run.period_id} · {run.status}</p>
          <h4>Rencana</h4>
          <ol>{run.plan.map((item, i) => <li key={i}>{item}</li>)}</ol>
          <h4>Riwayat alat</h4>
          <ol>{run.steps.map((step, i) => <li key={i}><strong>{step.tool}</strong> — {step.result}</li>)}</ol>
          {run.proposal && <div>
            <h4>Usulan tindak lanjut</h4><p>{run.proposal.title}</p><p>{run.proposal.reason}</p>
          </div>}
          {run.status === 'pending_review' && <div>
            <p>Menunggu keputusan Admin.</p>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide(run, 'approve')}>Setujui dan buat tugas</button>{' '}
            <button type="button" className="btn" disabled={busy} onClick={() => decide(run, 'reject')}>Tolak</button>{' '}
            <button type="button" className="btn" disabled={busy} onClick={() => {
              setEditing(run.id); setTitle(run.proposal?.title || ''); setReason(run.proposal?.reason || '')
            }}>Revisi</button>
            {editing === run.id && <div>
              <label>Judul <input className="dash-input" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} /></label>
              <label>Alasan <textarea className="dash-input" value={reason} onChange={e => setReason(e.target.value)} maxLength={3000} /></label>
              <button type="button" className="btn" disabled={busy || title.trim().length < 3 || reason.trim().length < 3}
                onClick={() => decide(run, 'revise')}>Simpan revisi</button>
            </div>}
          </div>}
          {run.task_id && <p>Tugas dibuat · {run.task_id}. Lihat halaman Tugas.</p>}
        </article>
      ))}
    </section>
  )
}
