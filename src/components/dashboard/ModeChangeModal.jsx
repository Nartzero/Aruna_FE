import { useMemo, useState } from 'react'
import { createModeChangeRequest } from '../../services/apiService'
import { getFriendlyErrorMessage } from '../../utils/friendlyMessages'
import { OPERATING_MODES } from '../../utils/rbac'

const MODE_RANK = { lean: 1, growth: 2, enterprise: 3 }

function getImpactDetails(fromMode, toMode) {
  const fromRank = MODE_RANK[fromMode] || 1
  const toRank = MODE_RANK[toMode] || 1
  const isDowngrade = toRank < fromRank

  const byokImpact =
    toMode === 'lean'
      ? 'BYOK dinonaktifkan — sistem menggunakan kuota AI bawaan platform.'
      : 'BYOK diaktifkan — Anda dapat menghubungkan API key Gemini / OpenAI-compatible milik perusahaan.'

  const encryptionImpact =
    'Seluruh kredensial BYOK disimpan terenkripsi AES-256-GCM di server dan tidak pernah dikembalikan dalam plaintext.'

  const aiRuleImpact =
    toMode === 'lean'
      ? 'Aturan AI dikunci ke standar aman platform (read-only).'
      : toMode === 'growth'
        ? 'Aturan AI kustom tingkat dasar/menengah per divisi aktif.'
        : 'AI Tracer penuh aktif dengan validasi state_hash & proteksi STALE sebelum period lock.'

  const downgradeImpact = isDowngrade
    ? `Perhatian downgrade (${String(fromMode).toUpperCase()} → ${String(toMode).toUpperCase()}): menu dan aturan lanjutan disembunyikan sementara, namun seluruh data historis dan periode LOCKED tetap aman.`
    : 'Perubahan bersifat forward-looking: periode LOCKED tetap tidak berubah dan tidak memerlukan migrasi data.'

  return { isDowngrade, byokImpact, encryptionImpact, aiRuleImpact, downgradeImpact }
}

export default function ModeChangeModal({
  open,
  onClose,
  idToken,
  companyId,
  currentMode = 'lean',
  activeAdminCount = 1,
  termsVersion = 'v1.0.0',
  onSubmitted,
}) {
  const availableTargets = useMemo(
    () => OPERATING_MODES.filter((m) => m.value !== currentMode),
    [currentMode],
  )
  const [targetMode, setTargetMode] = useState(
    () => availableTargets[0]?.value || 'growth',
  )
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  if (!open) return null

  const safeTarget =
    targetMode && targetMode !== currentMode
      ? targetMode
      : availableTargets[0]?.value || 'growth'
  const impact = getImpactDetails(currentMode, safeTarget)
  const flowLabel =
    activeAdminCount >= 2
      ? 'Persetujuan Dua Admin — wajib disetujui Admin atau Pemilik Perusahaan yang berbeda'
      : 'Verifikasi OTP Admin — kode OTP 5-digit akan dikirim ke email Anda'

  async function handleSubmit(e) {
    e.preventDefault()
    setErrorMsg('')
    if (!termsAccepted) {
      setErrorMsg(`Anda wajib menyetujui Ketentuan Perubahan Mode (${termsVersion}).`)
      return
    }
    setSubmitting(true)
    const res = await createModeChangeRequest({
      idToken,
      companyId,
      toMode: safeTarget,
      termsVersion,
      termsAccepted: true,
      note,
    })
    setSubmitting(false)
    if (!res.ok) {
      setErrorMsg(getFriendlyErrorMessage(res, { fallback: 'Permintaan perubahan mode belum dapat dikirim. Silakan coba kembali.' }))
      return
    }
    setTermsAccepted(false)
    setNote('')
    if (typeof onSubmitted === 'function') {
      onSubmitted(res.data?.request, res.data?.active_admin_count)
    }
    if (typeof onClose === 'function') {
      onClose()
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mode-change-modal-title">
      <div className="modal-card" style={{ maxWidth: 620, width: '92vw' }}>
        <div className="modal-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 id="mode-change-modal-title" style={{ margin: 0 }}>Ajukan Perubahan Mode Operasi</h3>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
              Mode aktif saat ini: <strong>{String(currentMode).toUpperCase()}</strong>
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose} disabled={submitting}>
            Tutup
          </button>
        </div>

        <form onSubmit={handleSubmit} className="dash-form">
          <div className="form-field">
            <label htmlFor="mode-target-select">Pilih Mode Tujuan</label>
            <select
              id="mode-target-select"
              value={safeTarget}
              onChange={(e) => setTargetMode(e.target.value)}
            >
              {availableTargets.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label} — {m.desc}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              background: impact.isDowngrade ? 'rgba(245, 158, 11, 0.08)' : 'rgba(14, 116, 144, 0.06)',
              border: `1px solid ${impact.isDowngrade ? 'rgba(245, 158, 11, 0.35)' : 'rgba(14, 116, 144, 0.25)'}`,
              borderRadius: 10,
              padding: 14,
              marginBottom: 12,
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            <strong style={{ display: 'block', marginBottom: 8 }}>
              Ringkasan Dampak ({String(currentMode).toUpperCase()} → {String(safeTarget).toUpperCase()})
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li><strong>BYOK:</strong> {impact.byokImpact}</li>
              <li><strong>Enkripsi:</strong> {impact.encryptionImpact}</li>
              <li><strong>Aturan AI:</strong> {impact.aiRuleImpact}</li>
              <li><strong>Dampak Transisi:</strong> {impact.downgradeImpact}</li>
              <li><strong>Alur Otorisasi:</strong> {flowLabel}</li>
            </ul>
          </div>

          <div className="form-field">
            <label htmlFor="mode-change-note">Alasan / Catatan (Opsional)</label>
            <textarea
              id="mode-change-note"
              rows={2}
              placeholder="Contoh: Aktivasi kontrol divis dan BYOK untuk kebutuhan audit kuartalan."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              fontSize: 13,
              marginBottom: 12,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>
              Saya memahami ringkasan dampak di atas dan menyetujui ketentuan perubahan mode operasi
              versi <code>{termsVersion}</code> (tercatat pada log persetujuan permanen).
            </span>
          </label>

          {errorMsg && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: 10 }}>
              {errorMsg}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting || !termsAccepted}>
              {submitting ? 'Mengirim...' : 'Ajukan Perubahan Mode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
