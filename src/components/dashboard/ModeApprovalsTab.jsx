import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  approveModeChangeRequest,
  cancelModeChangeRequest,
  listModeChangeRequests,
  rejectModeChangeRequest,
  resendModeChangeOTP,
  verifyModeChangeOTP,
} from '../../services/apiService'
import { formatDateID } from '../../utils/money'
import {
  getApprovalFlowLabel,
  getConsentActionLabel,
  getFriendlyErrorMessage,
  getModeStatusLabel,
  getRoleLabel,
} from '../../utils/friendlyMessages'
import ModeChangeModal from './ModeChangeModal'

const STATUS_BADGE = {
  awaiting_otp: 'badge-warning',
  pending_approval: 'badge-warning',
  approved: 'badge-success',
  rejected: 'badge-error',
  cancelled: 'badge-info',
  expired: 'badge-info',
}

function isSameActor(session, req) {
  const uid = String(session?.user?.uid || session?.profile?.uid || '').trim()
  const email = String(session?.user?.email || session?.profile?.email || '').trim().toLowerCase()
  const reqUid = String(req?.requested_by_uid || '').trim()
  const reqEmail = String(req?.requested_by_email || '').trim().toLowerCase()
  return (uid && reqUid && uid === reqUid) || (email && reqEmail && email === reqEmail)
}

export default function ModeApprovalsTab({
  idToken,
  session,
  operatingMode = 'lean',
  onModeChanged,
  onPendingCountChange,
}) {
  const companyId = session?.companyId || session?.member?.company_id || ''
  const [subTab, setSubTab] = useState('action')
  const [requests, setRequests] = useState([])
  const [logs, setLogs] = useState([])
  const [activeAdminCount, setActiveAdminCount] = useState(1)
  const [currentMode, setCurrentMode] = useState(operatingMode)
  const [termsVersion, setTermsVersion] = useState('v1.0.0')
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [otpInputs, setOtpInputs] = useState({})
  const [decisionNotes, setDecisionNotes] = useState({})
  const [cooldowns, setCooldowns] = useState({})
  const [notice, setNotice] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const loadData = useCallback(async () => {
    if (!idToken || !companyId) return
    setLoading(true)
    const res = await listModeChangeRequests({ idToken, companyId })
    setLoading(false)
    if (!res.ok) {
      setErrorMsg(getFriendlyErrorMessage(res, { fallback: 'Belum dapat memuat daftar persetujuan mode.' }))
      return
    }
    const data = res.data || {}
    setRequests(Array.isArray(data.requests) ? data.requests : [])
    setLogs(Array.isArray(data.logs) ? data.logs : [])
    setActiveAdminCount(Number(data.active_admin_count || 1))
    if (data.current_mode) setCurrentMode(data.current_mode)
    if (data.terms_version) setTermsVersion(data.terms_version)
    if (typeof onPendingCountChange === 'function') {
      onPendingCountChange(Number(data.pending_action_count || 0))
    }
  }, [idToken, companyId, onPendingCountChange])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData()
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadData])

  useEffect(() => {
    setCurrentMode(operatingMode)
  }, [operatingMode])

  useEffect(() => {
    const hasTimer = Object.values(cooldowns).some((v) => v > 0)
    if (!hasTimer) return undefined
    const interval = window.setInterval(() => {
      setCooldowns((prev) => {
        const next = {}
        for (const [k, v] of Object.entries(prev)) {
          if (v > 1) next[k] = v - 1
        }
        return next
      })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [cooldowns])

  const { waitingAction, waitingOthers, history } = useMemo(() => {
    const actionList = []
    const othersList = []
    const historyList = []
    for (const r of requests) {
      const mine = isSameActor(session, r)
      if (r.status === 'awaiting_otp') {
        if (mine) actionList.push(r)
        else othersList.push(r)
      } else if (r.status === 'pending_approval') {
        if (mine) othersList.push(r)
        else actionList.push(r)
      } else {
        historyList.push(r)
      }
    }
    return { waitingAction: actionList, waitingOthers: othersList, history: historyList }
  }, [requests, session])

  async function handleVerifyOTP(req) {
    const code = String(otpInputs[req.id] || '').trim()
    if (!/^\d{5}$/.test(code)) {
      setErrorMsg('Masukkan kode OTP 5-digit angka.')
      return
    }
    setNotice('')
    setErrorMsg('')
    setBusyId(req.id)
    const res = await verifyModeChangeOTP({ idToken, companyId, reqId: req.id, otp: code })
    setBusyId('')
    if (!res.ok) {
      setErrorMsg(getFriendlyErrorMessage(res, { fallback: 'Kode OTP belum sesuai atau sudah kedaluwarsa. Silakan periksa kembali.' }))
      void loadData()
      return
    }
    const nextMode = res.data?.operating_mode || req.to_mode
    setNotice(`OTP terverifikasi! Mode operasi perusahaan berubah ke ${String(nextMode).toUpperCase()}.`)
    setOtpInputs((prev) => ({ ...prev, [req.id]: '' }))
    if (typeof onModeChanged === 'function') onModeChanged(nextMode)
    await loadData()
  }

  async function handleResendOTP(req) {
    setNotice('')
    setErrorMsg('')
    setBusyId(req.id)
    const res = await resendModeChangeOTP({ idToken, companyId, reqId: req.id })
    setBusyId('')
    if (!res.ok) {
      const wait = Number(res.data?.resend_available_in || 0)
      if (wait > 0) setCooldowns((prev) => ({ ...prev, [req.id]: wait }))
      setErrorMsg(getFriendlyErrorMessage(res, { fallback: 'Kode OTP belum dapat dikirim ulang saat ini. Mohon tunggu sebentar.' }))
      return
    }
    const wait = Number(res.data?.resend_available_in || 60)
    setCooldowns((prev) => ({ ...prev, [req.id]: wait }))
    setNotice('Kode OTP baru telah dikirim ke email Anda.')
    await loadData()
  }

  async function handleApprove(req) {
    setNotice('')
    setErrorMsg('')
    setBusyId(req.id)
    const res = await approveModeChangeRequest({
      idToken,
      companyId,
      reqId: req.id,
      note: decisionNotes[req.id] || '',
    })
    setBusyId('')
    if (!res.ok) {
      setErrorMsg(getFriendlyErrorMessage(res, { fallback: 'Permintaan belum dapat disetujui. Silakan muat ulang halaman.' }))
      return
    }
    const nextMode = res.data?.operating_mode || req.to_mode
    setNotice(`Permintaan disetujui! Mode operasi berubah ke ${String(nextMode).toUpperCase()}.`)
    if (typeof onModeChanged === 'function') onModeChanged(nextMode)
    await loadData()
  }

  async function handleReject(req) {
    setNotice('')
    setErrorMsg('')
    setBusyId(req.id)
    const res = await rejectModeChangeRequest({
      idToken,
      companyId,
      reqId: req.id,
      note: decisionNotes[req.id] || '',
    })
    setBusyId('')
    if (!res.ok) {
      setErrorMsg(getFriendlyErrorMessage(res, { fallback: 'Permintaan belum dapat ditolak saat ini.' }))
      return
    }
    setNotice('Permintaan perubahan mode ditolak.')
    await loadData()
  }

  async function handleCancel(req) {
    setNotice('')
    setErrorMsg('')
    setBusyId(req.id)
    const res = await cancelModeChangeRequest({
      idToken,
      companyId,
      reqId: req.id,
      note: 'Dibatalkan oleh pengaju',
    })
    setBusyId('')
    if (!res.ok) {
      setErrorMsg(getFriendlyErrorMessage(res, { fallback: 'Permintaan belum dapat dibatalkan saat ini.' }))
      return
    }
    setNotice('Permintaan perubahan mode dibatalkan.')
    await loadData()
  }

  return (
    <section className="dash-section">
      <div className="dash-card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0 }}>Persetujuan Perubahan Mode Operasi</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
              Mode aktif: <strong className={`mode-pill mode-pill-${currentMode}`}>{String(currentMode).toUpperCase()}</strong>
              {' · '}Admin/Owner aktif: <strong>{activeAdminCount}</strong>
              {' · '}Alur:{' '}
              <strong>{activeAdminCount >= 2 ? 'Persetujuan Dua Admin' : 'Verifikasi OTP Admin (5-digit)'}</strong>
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={loadData} disabled={loading}>
              {loading ? 'Memuat...' : 'Muat Ulang'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
              + Ajukan Perubahan Mode
            </button>
          </div>
        </div>

        {notice && (
          <div className="alert alert-success" role="status" style={{ marginTop: 12 }}>
            {notice}
          </div>
        )}
        {errorMsg && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>
            {errorMsg}
          </div>
        )}
      </div>

      <div className="dash-tabs" style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'action' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setSubTab('action')}
        >
          Menunggu Tindakan ({waitingAction.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'others' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setSubTab('others')}
        >
          Menunggu Pihak Lain ({waitingOthers.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subTab === 'history' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setSubTab('history')}
        >
          Riwayat ({history.length})
        </button>
      </div>

      {subTab === 'action' && (
        <div className="dash-card">
          {waitingAction.length === 0 ? (
            <div className="empty-state">Tidak ada permintaan perubahan mode yang memerlukan tindakan Anda.</div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {waitingAction.map((req) => (
                <div
                  key={req.id}
                  style={{ border: '1px solid var(--border-subtle, #e2e8f0)', borderRadius: 10, padding: 14 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                    <strong>
                      {String(req.from_mode).toUpperCase()} → {String(req.to_mode).toUpperCase()}
                    </strong>
                    <span className={`badge ${STATUS_BADGE[req.status] || 'badge-info'}`}>
                      {getModeStatusLabel(req.status)}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
                    Pengaju: {req.requested_by_email} · Ketentuan: {req.terms_version} · Dibuat:{' '}
                    {formatDateID(req.created_at, { withTime: true })}
                    {req.decision_note ? ` · Catatan: ${req.decision_note}` : ''}
                  </div>

                  {req.status === 'awaiting_otp' ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        placeholder="OTP 5-digit"
                        aria-label="Kode OTP 5-digit"
                        value={otpInputs[req.id] || ''}
                        onChange={(e) =>
                          setOtpInputs((prev) => ({
                            ...prev,
                            [req.id]: e.target.value.replace(/\D/g, '').slice(0, 5),
                          }))
                        }
                        style={{ width: 140, letterSpacing: '0.25em', textAlign: 'center', fontWeight: 700 }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === req.id}
                        onClick={() => handleVerifyOTP(req)}
                      >
                        {busyId === req.id ? 'Memverifikasi...' : 'Verifikasi & Terapkan'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={busyId === req.id || (cooldowns[req.id] || 0) > 0}
                        onClick={() => handleResendOTP(req)}
                      >
                        {(cooldowns[req.id] || 0) > 0
                          ? `Kirim Ulang (${cooldowns[req.id]}d)`
                          : 'Kirim Ulang OTP'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyId === req.id}
                        onClick={() => handleCancel(req)}
                      >
                        Batalkan
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      <input
                        type="text"
                        placeholder="Catatan keputusan (opsional)"
                        value={decisionNotes[req.id] || ''}
                        onChange={(e) =>
                          setDecisionNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busyId === req.id}
                          onClick={() => handleApprove(req)}
                        >
                          Setujui & Terapkan
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={busyId === req.id}
                          onClick={() => handleReject(req)}
                        >
                          Tolak
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'others' && (
        <div className="dash-card">
          {waitingOthers.length === 0 ? (
            <div className="empty-state">Tidak ada permintaan yang sedang menunggu pihak lain.</div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {waitingOthers.map((req) => {
                const mine = isSameActor(session, req)
                return (
                  <div
                    key={req.id}
                    style={{ border: '1px solid var(--border-subtle, #e2e8f0)', borderRadius: 10, padding: 14 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                      <strong>
                        {String(req.from_mode).toUpperCase()} → {String(req.to_mode).toUpperCase()}
                      </strong>
                      <span className={`badge ${STATUS_BADGE[req.status] || 'badge-info'}`}>
                        {getModeStatusLabel(req.status)}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
                      Menunggu persetujuan Admin atau Pemilik Perusahaan lain · Ketentuan: {req.terms_version} · Dibuat:{' '}
                      {formatDateID(req.created_at, { withTime: true })}
                    </div>
                    {mine && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyId === req.id}
                        onClick={() => handleCancel(req)}
                      >
                        Batalkan Permintaan Saya
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="dash-card">
            <h3 style={{ marginTop: 0 }}>Riwayat Permintaan</h3>
            {history.length === 0 ? (
              <div className="empty-state">Belum ada riwayat perubahan mode.</div>
            ) : (
              <div className="table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Transisi</th>
                      <th>Alur</th>
                      <th>Status</th>
                      <th>Pengaju</th>
                      <th>Pemutus</th>
                      <th>Terms</th>
                      <th>Waktu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((r) => (
                      <tr key={r.id}>
                        <td>{String(r.from_mode).toUpperCase()} → {String(r.to_mode).toUpperCase()}</td>
                        <td>{getApprovalFlowLabel(r.approval_mode)}</td>
                        <td>
                          <span className={`badge ${STATUS_BADGE[r.status] || 'badge-info'}`}>
                            {getModeStatusLabel(r.status)}
                          </span>
                        </td>
                        <td>{r.requested_by_email}</td>
                        <td>{r.approved_by_email || '—'}</td>
                        <td>{r.terms_version}</td>
                        <td>{formatDateID(r.decided_at || r.created_at, { withTime: true })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="dash-card">
            <h3 style={{ marginTop: 0 }}>Catatan Persetujuan Permanen</h3>
            {logs.length === 0 ? (
              <div className="empty-state">Belum ada catatan persetujuan perubahan mode.</div>
            ) : (
              <div className="table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Aksi</th>
                      <th>Transisi</th>
                      <th>Oleh</th>
                      <th>Peran</th>
                      <th>Ketentuan</th>
                      <th>Alamat IP</th>
                      <th>Waktu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td>{getConsentActionLabel(l.action)}</td>
                        <td>{String(l.from_mode).toUpperCase()} → {String(l.to_mode).toUpperCase()}</td>
                        <td>{l.actor_email}</td>
                        <td>{getRoleLabel(l.role)}</td>
                        <td>{l.terms_version}</td>
                        <td>{l.ip_address || '—'}</td>
                        <td>{formatDateID(l.created_at, { withTime: true })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <ModeChangeModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        idToken={idToken}
        companyId={companyId}
        currentMode={currentMode}
        activeAdminCount={activeAdminCount}
        termsVersion={termsVersion}
        onSubmitted={(created) => {
          setNotice(
            created?.approval_mode === 'single_admin_otp'
              ? 'Permintaan dibuat. Kode OTP 5-digit telah dikirim ke email Anda untuk verifikasi.'
              : 'Permintaan dibuat dan menunggu persetujuan Admin atau Pemilik Perusahaan lain.',
          )
          setSubTab(created?.approval_mode === 'single_admin_otp' ? 'action' : 'others')
          void loadData()
        }}
      />
    </section>
  )
}
