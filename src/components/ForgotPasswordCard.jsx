import { useEffect, useRef, useState } from 'react'
import {
  confirmForgotPassword,
  normalizeOtpCode,
  requestForgotPassword,
  verifyForgotPasswordOTP,
} from '../services/apiService'

const OTP_LENGTH = 5
const DEFAULT_COOLDOWN_SECONDS = 60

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

function friendlyErrorMessage(res, fallback) {
  const status = res?.status || 0
  const msg = String(res?.error || '').trim()

  if (res?.networkError) {
    return 'Koneksi ke server sedang bermasalah. Pastikan jaringan Anda stabil lalu coba lagi.'
  }
  if (status === 429) {
    if (msg.toLowerCase().includes('percobaan otp')) {
      return 'Terlalu banyak percobaan OTP salah. Silakan kirim ulang kode OTP baru.'
    }
    if (msg.toLowerCase().includes('harian')) {
      return 'Batas permintaan reset kata sandi harian telah tercapai. Silakan coba lagi besok.'
    }
    return msg || 'Terlalu banyak permintaan. Silakan tunggu beberapa saat sebelum mencoba lagi.'
  }
  if (msg.toLowerCase().includes('kedaluwarsa') || msg.toLowerCase().includes('expired')) {
    return 'Kode OTP sudah kedaluwarsa. Silakan tekan "Kirim ulang kode" untuk mendapatkan kode baru.'
  }
  if (msg.toLowerCase().includes('sudah pernah digunakan')) {
    return 'Kode OTP ini sudah pernah digunakan. Silakan minta kode baru.'
  }
  if (status === 401 && msg.toLowerCase().includes('otp')) {
    return msg
  }
  if (status === 401 && msg.toLowerCase().includes('token')) {
    return 'Sesi verifikasi reset sudah tidak berlaku. Silakan ulangi dari awal.'
  }
  if (status === 403 && msg.toLowerCase().includes('otp')) {
    return 'Kode OTP tidak ditemukan atau sudah tidak berlaku. Silakan kirim ulang kode.'
  }
  return msg || fallback
}

export default function ForgotPasswordCard({
  accessType,
  initialEmail = '',
  passwordRules = [],
  onBackToLogin,
  onResetSuccess,
}) {
  const [step, setStep] = useState('email') // 'email' | 'otp' | 'password'
  const [email, setEmail] = useState(initialEmail)
  const [digits, setDigits] = useState(() => Array(OTP_LENGTH).fill(''))
  // resetToken is kept strictly in React memory state — NEVER persisted to localStorage/sessionStorage.
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [cooldown, setCooldown] = useState(0)

  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const inputRefs = useRef([])

  const isOperator = accessType === 'operator'
  const roleLabel = isOperator ? 'Operator' : 'Pengguna'

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  useEffect(() => {
    if (step === 'otp') {
      inputRefs.current[0]?.focus()
    }
  }, [step])

  const otpCode = digits.join('')

  async function sendResetCode({ isResend = false } = {}) {
    const cleanEmail = email.trim().toLowerCase()
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(cleanEmail)) {
      setError('Masukkan alamat email yang valid.')
      return false
    }

    setError('')
    setNotice('')
    setIsSubmitting(true)
    const res = await requestForgotPassword({ email: cleanEmail })
    setIsSubmitting(false)

    if (!res.ok) {
      setError(friendlyErrorMessage(res, 'Gagal mengirim permintaan kode OTP.'))
      return false
    }

    setCooldown(Math.max(0, Number(res.data?.resend_available_in) || DEFAULT_COOLDOWN_SECONDS))
    setNotice(
      res.data?.message || 'Jika email terdaftar, kode OTP telah dikirim.',
    )
    if (isResend) {
      setDigits(Array(OTP_LENGTH).fill(''))
      inputRefs.current[0]?.focus()
    } else {
      setDigits(Array(OTP_LENGTH).fill(''))
      setResetToken('')
      setStep('otp')
    }
    return true
  }

  async function handleRequestSubmit(event) {
    event.preventDefault()
    await sendResetCode({ isResend: false })
  }

  function handleChangeEmail() {
    setStep('email')
    setDigits(Array(OTP_LENGTH).fill(''))
    setResetToken('')
    setNewPassword('')
    setConfirmPassword('')
    setError('')
    setNotice('')
  }

  function handleDigitChange(index, rawValue) {
    const cleaned = normalizeOtpCode(rawValue)
    if (error) setError('')

    if (cleaned.length > 1) {
      const next = Array(OTP_LENGTH).fill('')
      for (let i = 0; i < OTP_LENGTH && i < cleaned.length; i += 1) {
        next[i] = cleaned[i]
      }
      setDigits(next)
      const focusIdx = Math.min(cleaned.length, OTP_LENGTH - 1)
      inputRefs.current[focusIdx]?.focus()
      return
    }

    const next = [...digits]
    next[index] = cleaned
    setDigits(next)

    if (cleaned && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  function handleDigitKeyDown(index, event) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      const next = [...digits]
      next[index - 1] = ''
      setDigits(next)
      inputRefs.current[index - 1]?.focus()
    }
  }

  async function handleVerifyOtpSubmit(event) {
    event.preventDefault()
    setError('')

    const cleanOtp = normalizeOtpCode(otpCode)
    if (cleanOtp.length !== OTP_LENGTH) {
      setError('Masukkan 5 digit kode OTP yang dikirim ke email Anda.')
      return
    }

    setIsSubmitting(true)
    const res = await verifyForgotPasswordOTP({
      email: email.trim().toLowerCase(),
      otp: cleanOtp,
    })
    setIsSubmitting(false)

    if (!res.ok || !res.data?.reset_token) {
      setError(friendlyErrorMessage(res, 'Kode OTP tidak valid atau sudah kedaluwarsa.'))
      return
    }

    setResetToken(res.data.reset_token)
    setDigits(Array(OTP_LENGTH).fill(''))
    setNotice('Kode OTP terverifikasi. Silakan buat kata sandi baru Anda.')
    setStep('password')
  }

  async function handleConfirmSubmit(event) {
    event.preventDefault()
    setError('')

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
    const res = await confirmForgotPassword({
      email: email.trim().toLowerCase(),
      resetToken,
      newPassword,
    })
    setIsSubmitting(false)

    if (!res.ok) {
      setError(friendlyErrorMessage(res, 'Gagal memperbarui kata sandi.'))
      if (res.status === 401 || res.status === 403) {
        setResetToken('')
        setStep('email')
      }
      return
    }

    // Clear token from memory right away and hand off to AuthPage for direct auto-login.
    setResetToken('')
    await onResetSuccess?.({
      email: email.trim().toLowerCase(),
      newPassword,
      data: res.data,
    })
  }

  const stepIndex = step === 'email' ? 1 : step === 'otp' ? 2 : 3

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
            {step === 'email'
              ? 'Masukkan email akun Anda untuk menerima kode verifikasi OTP 5 digit.'
              : step === 'otp'
                ? 'Masukkan kode OTP 5 digit yang telah kami kirim ke email Anda.'
                : 'Buat kata sandi baru yang kuat. Anda akan langsung masuk ke dashboard tanpa OTP kedua.'}
          </p>
        </div>

        <div className="reset-steps" aria-label="Tahapan reset kata sandi">
          <div
            className={`reset-step-pill ${
              stepIndex === 1 ? 'active' : 'done'
            }`}
          >
            <span className="reset-step-num" aria-hidden="true">
              {stepIndex > 1 ? '✓' : '1'}
            </span>
            <span>Email</span>
          </div>
          <div
            className={`reset-step-pill ${
              stepIndex === 2 ? 'active' : stepIndex > 2 ? 'done' : ''
            }`}
          >
            <span className="reset-step-num" aria-hidden="true">
              {stepIndex > 2 ? '✓' : '2'}
            </span>
            <span>OTP</span>
          </div>
          <div
            className={`reset-step-pill ${stepIndex === 3 ? 'active' : ''}`}
          >
            <span className="reset-step-num" aria-hidden="true">
              3
            </span>
            <span>Sandi Baru</span>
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

        {step === 'email' && (
          <form className="auth-form" onSubmit={handleRequestSubmit} noValidate>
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
                Demi keamanan, respons selalu bersifat netral dan kode OTP hanya berlaku satu kali.
              </span>
            </div>

            <button
              type="submit"
              className="submit-button"
              disabled={isSubmitting || cooldown > 0}
            >
              {isSubmitting
                ? 'Mengirim kode...'
                : cooldown > 0
                  ? `Tunggu ${cooldown} detik`
                  : 'Kirim Kode OTP'}
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form className="auth-form" onSubmit={handleVerifyOtpSubmit} noValidate>
            <div className="field">
              <div className="field-label-row">
                <label className="field-label" htmlFor="fp-otp-0">
                  Kode OTP 5 Digit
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
              <div className="otp-grid" role="group" aria-label="Masukkan 5 digit kode OTP">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    id={`fp-otp-${index}`}
                    ref={(el) => {
                      inputRefs.current[index] = el
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={OTP_LENGTH}
                    className="otp-digit-input field-mono"
                    value={digit}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    disabled={isSubmitting}
                    aria-label={`Digit ${index + 1}`}
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  />
                ))}
              </div>
              <div className="otp-meta">
                <span>Cek kotak masuk atau folder spam email Anda.</span>
                <button
                  type="button"
                  className="text-link-button"
                  onClick={() => sendResetCode({ isResend: true })}
                  disabled={cooldown > 0 || isSubmitting}
                >
                  {cooldown > 0
                    ? `Kirim ulang kode (${cooldown}d)`
                    : 'Kirim ulang kode'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="submit-button"
              disabled={isSubmitting || otpCode.length !== OTP_LENGTH}
            >
              {isSubmitting ? 'Memverifikasi...' : 'Verifikasi Kode OTP'}
            </button>
          </form>
        )}

        {step === 'password' && (
          <form className="auth-form" onSubmit={handleConfirmSubmit} noValidate>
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
              {isSubmitting ? 'Menyimpan & masuk...' : 'Simpan Kata Sandi & Masuk'}
            </button>
          </form>
        )}
      </section>
    </main>
  )
}
