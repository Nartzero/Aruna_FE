import { useEffect, useState } from 'react'
import {
  normalizeOtpCode,
  requestForgotPasswordOTP,
  resetForgotPassword,
} from '../services/apiService'

function EyeIcon({ visible }) {
  if (visible) {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
        <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
        <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
        <line x1="2" y1="2" x2="22" y2="22" />
      </svg>
    )
  }

  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function ArrowLeftIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  )
}

export default function ForgotPasswordCard({
  accessType,
  initialEmail = '',
  passwordRules = [],
  onBackToLogin,
  onResetSuccess,
}) {
  const [step, setStep] = useState('request') // 'request' | 'reset'
  const [email, setEmail] = useState(initialEmail)
  const [challengeData, setChallengeData] = useState(null)
  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [cooldown, setCooldown] = useState(0)

  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const isOperator = accessType === 'operator'
  const roleLabel = isOperator ? 'Operator' : 'Pengguna'

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  async function issueOtp() {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email.trim())) {
      setError('Masukkan alamat email yang valid.')
      return false
    }

    setError('')
    setNotice('')
    setIsSubmitting(true)
    const res = await requestForgotPasswordOTP({ email })
    setIsSubmitting(false)

    if (!res.ok || !res.data?.challenge_id) {
      setError(res.error || 'Gagal mengirim kode OTP ke email Anda.')
      return false
    }

    setChallengeData({
      challengeId: res.data.challenge_id,
      emailMasked: res.data.email_masked || email.trim().toLowerCase(),
      expiresAt: res.data.expires_at,
    })
    setCooldown(Math.max(0, Number(res.data.resend_available_in) || 30))
    setNotice(`Kode OTP 5 digit telah dikirim ke ${res.data.email_masked || email.trim()}.`)
    setStep('reset')
    return true
  }

  async function handleRequestOtp(event) {
    event.preventDefault()
    await issueOtp()
  }

  function handleChangeEmail() {
    setStep('request')
    setChallengeData(null)
    setOtp('')
    setNewPassword('')
    setConfirmPassword('')
    setError('')
    setNotice('')
  }

  async function handleResetSubmit(event) {
    event.preventDefault()
    setError('')

    const cleanOtp = normalizeOtpCode(otp)
    if (cleanOtp.length !== 5) {
      setError('Masukkan 5 digit kode OTP yang dikirim ke email Anda.')
      return
    }

    const failedRule = passwordRules.find((rule) => !rule.test(newPassword))
    if (failedRule) {
      setError(`Kata sandi baru belum memenuhi syarat: ${failedRule.label.toLowerCase()}.`)
      return
    }

    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi baru tidak cocok.')
      return
    }

    setIsSubmitting(true)
    const res = await resetForgotPassword({
      challengeId: challengeData?.challengeId || '',
      email,
      otp: cleanOtp,
      newPassword,
    })
    setIsSubmitting(false)

    if (!res.ok) {
      setError(res.error || 'Gagal memperbarui kata sandi.')
      return
    }

    onResetSuccess?.({
      email: email.trim().toLowerCase(),
    })
  }

  return (
    <main className="page">
      <section className="auth-card" aria-labelledby="forgot-title">
        <div className="card-topbar">
          <button
            type="button"
            className="back-button"
            onClick={onBackToLogin}
            disabled={isSubmitting}
          >
            <ArrowLeftIcon />
            Kembali ke masuk
          </button>
          <span
            className={`role-pill ${
              isOperator ? 'role-pill-operator' : 'role-pill-user'
            }`}
          >
            {roleLabel}
          </span>
        </div>

        <div className="brand-header brand-header-compact">
          <span className="brand-mark" aria-hidden="true">
            <img className="brand-logo" src="/aruna-logo.png" alt="" /> aruna
          </span>
          <h1 id="forgot-title" className="auth-title role-title">
            Lupa Kata Sandi
          </h1>
          <p className="auth-subtitle">
            {step === 'request'
              ? 'Masukkan email terdaftar Anda. Kami akan mengirimkan kode OTP 5 digit melalui Resend.'
              : 'Masukkan kode OTP 5 digit dari email Anda dan tentukan kata sandi baru.'}
          </p>
        </div>

        <div className="reset-steps" aria-label="Tahapan reset kata sandi">
          <div
            className={`reset-step-pill ${
              step === 'request' ? 'active' : 'done'
            }`}
          >
            <span className="reset-step-num" aria-hidden="true">
              {step === 'reset' ? '✓' : '1'}
            </span>
            <span>Kirim OTP Email</span>
          </div>
          <div
            className={`reset-step-pill ${step === 'reset' ? 'active' : ''}`}
          >
            <span className="reset-step-num" aria-hidden="true">
              2
            </span>
            <span>Verifikasi & Sandi Baru</span>
          </div>
        </div>

        {error && (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        )}

        {!error && notice && (
          <p className="alert alert-success" role="status">
            {notice}
          </p>
        )}

        {step === 'request' ? (
          <form className="auth-form" onSubmit={handleRequestOtp} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="fp-email">
                Email Akun Terdaftar
              </label>
              <input
                id="fp-email"
                name="email"
                type="email"
                className="field-input"
                placeholder="nama@perusahaan.com"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (error) setError('')
                }}
                disabled={isSubmitting}
                required
              />
              <span className="field-hint">
                Kode OTP hanya berlaku satu kali dan memiliki batas waktu kedaluwarsa.
              </span>
            </div>

            <button
              type="submit"
              className="submit-button"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Mengirim OTP...' : 'Kirim Kode OTP'}
            </button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={handleResetSubmit} noValidate>
            <div className="field">
              <div className="field-label-row">
                <label className="field-label" htmlFor="fp-otp">
                  Kode OTP 5 Digit ({challengeData?.emailMasked})
                </label>
                <button
                  type="button"
                  className="text-link-button"
                  onClick={handleChangeEmail}
                  disabled={isSubmitting}
                >
                  Ubah email
                </button>
              </div>
              <input
                id="fp-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={5}
                className="field-input field-mono"
                placeholder="00000"
                autoComplete="one-time-code"
                value={otp}
                onChange={(e) => {
                  setOtp(normalizeOtpCode(e.target.value))
                  if (error) setError('')
                }}
                disabled={isSubmitting}
                required
              />
              <div className="otp-meta">
                <span>Cek kotak masuk atau folder spam email Anda.</span>
                <button
                  type="button"
                  className="text-link-button"
                  onClick={issueOtp}
                  disabled={cooldown > 0 || isSubmitting}
                >
                  {cooldown > 0 ? `Kirim ulang (${cooldown}d)` : 'Kirim ulang OTP'}
                </button>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="fp-newPassword">
                Kata Sandi Baru
              </label>
              <div className="password-wrapper">
                <input
                  id="fp-newPassword"
                  name="newPassword"
                  type={showNewPassword ? 'text' : 'password'}
                  className="field-input field-input-password"
                  placeholder="Masukkan kata sandi baru"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value)
                    if (error) setError('')
                  }}
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={
                    showNewPassword
                      ? 'Sembunyikan kata sandi baru'
                      : 'Perlihatkan kata sandi baru'
                  }
                  aria-pressed={showNewPassword}
                  disabled={isSubmitting}
                >
                  <EyeIcon visible={showNewPassword} />
                </button>
              </div>
              <ul className="password-rules" aria-live="polite">
                {passwordRules.map((rule) => {
                  const passed = rule.test(newPassword)
                  const hasInput = newPassword.length > 0
                  const statusClass = !hasInput
                    ? ''
                    : passed
                      ? 'rule-passed'
                      : 'rule-pending'
                  return (
                    <li
                      key={rule.id}
                      className={`password-rule ${statusClass}`}
                    >
                      {rule.label}
                    </li>
                  )
                })}
              </ul>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="fp-confirmPassword">
                Konfirmasi Kata Sandi Baru
              </label>
              <div className="password-wrapper">
                <input
                  id="fp-confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="field-input field-input-password"
                  placeholder="Ulangi kata sandi baru"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    if (error) setError('')
                  }}
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? 'Sembunyikan konfirmasi kata sandi baru'
                      : 'Perlihatkan konfirmasi kata sandi baru'
                  }
                  aria-pressed={showConfirmPassword}
                  disabled={isSubmitting}
                >
                  <EyeIcon visible={showConfirmPassword} />
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="submit-button"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Memperbarui...' : 'Perbarui Kata Sandi'}
            </button>
          </form>
        )}
      </section>
    </main>
  )
}
