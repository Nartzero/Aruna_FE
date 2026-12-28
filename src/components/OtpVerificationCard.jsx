import { useEffect, useRef, useState } from 'react'
import { normalizeOtpCode } from '../services/apiService'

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

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export default function OtpVerificationCard({
  accessType,
  emailMasked,
  expiresAt,
  initialCooldown = 60,
  isVerifying = false,
  isResending = false,
  error = '',
  notice = '',
  onVerify,
  onResend,
  onCancel,
}) {
  const [digits, setDigits] = useState(['', '', '', '', ''])
  const [localError, setLocalError] = useState('')
  const [resendCooldown, setResendCooldown] = useState(
    Math.max(0, Number(initialCooldown) || 0),
  )
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!expiresAt) return 300
    const diff = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
    return Math.max(0, diff)
  })
  const inputRefs = useRef([])

  useEffect(() => {
    inputRefs.current[0]?.focus()
  }, [])

  useEffect(() => {
    setResendCooldown(Math.max(0, Number(initialCooldown) || 0))
  }, [initialCooldown, expiresAt])

  useEffect(() => {
    if (!expiresAt) return
    const updateExpiry = () => {
      const diff = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)
      setSecondsLeft(Math.max(0, diff))
    }
    updateExpiry()
    const timer = window.setInterval(updateExpiry, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt])

  useEffect(() => {
    if (resendCooldown <= 0) return undefined
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [resendCooldown])

  const otpValue = digits.join('')
  const isExpired = secondsLeft <= 0
  const isOperator = accessType === 'operator'
  const roleLabel = isOperator ? 'Operator' : 'Pengguna'
  const displayError = localError || error

  function handleDigitChange(index, rawValue) {
    setLocalError('')
    const numeric = String(rawValue ?? '').replace(/\D/g, '')
    if (!numeric) {
      setDigits((prev) => {
        const next = [...prev]
        next[index] = ''
        return next
      })
      return
    }

    if (numeric.length > 1) {
      const pasted = normalizeOtpCode(numeric)
      setDigits((prev) => {
        const next = [...prev]
        for (let i = 0; i < pasted.length && index + i < 5; i += 1) {
          next[index + i] = pasted[i]
        }
        return next
      })
      const focusIdx = Math.min(4, index + pasted.length)
      inputRefs.current[focusIdx]?.focus()
      return
    }

    setDigits((prev) => {
      const next = [...prev]
      next[index] = numeric
      return next
    })
    if (index < 4) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  function handleKeyDown(index, event) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
    if (event.key === 'ArrowRight' && index < 4) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  function handlePaste(event) {
    const text = normalizeOtpCode(event.clipboardData?.getData('text') || '')
    if (!text) return
    event.preventDefault()
    setLocalError('')
    const next = ['', '', '', '', '']
    for (let i = 0; i < text.length && i < 5; i += 1) {
      next[i] = text[i]
    }
    setDigits(next)
    const focusIdx = Math.min(4, text.length - 1)
    inputRefs.current[Math.max(0, focusIdx)]?.focus()
  }

  function handleSubmit(event) {
    event.preventDefault()
    setLocalError('')

    if (isExpired) {
      setLocalError('Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode OTP baru.')
      return
    }
    if (otpValue.length !== 5) {
      setLocalError('Masukkan 5 digit kode OTP yang dikirim ke email Anda.')
      return
    }
    onVerify?.(otpValue)
  }

  async function handleResendClick() {
    setLocalError('')
    const ok = await onResend?.()
    if (ok) {
      setDigits(['', '', '', '', ''])
      inputRefs.current[0]?.focus()
    }
  }

  return (
    <main className="page">
      <section className="auth-card" aria-labelledby="otp-title">
        <div className="card-topbar">
          <button
            type="button"
            className="back-button"
            onClick={onCancel}
            disabled={isVerifying || isResending}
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
          <h1 id="otp-title" className="auth-title role-title">
            Verifikasi Email OTP
          </h1>
          <p className="auth-subtitle">
            Kami telah mengirim kode OTP 5 digit ke{' '}
            <strong>{emailMasked || 'email Anda'}</strong>. Masukkan kode
            tersebut sebelum sesi penuh diberikan.
          </p>
        </div>

        {displayError && (
          <p className="alert alert-error" role="alert">
            {displayError}
          </p>
        )}

        {!displayError && notice && (
          <p className="alert alert-success" role="status">
            {notice}
          </p>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <span className="field-label" style={{ textAlign: 'center' }}>
              Kode OTP (5 Digit Angka)
            </span>
            <div className="otp-grid" onPaste={handlePaste}>
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputRefs.current[index] = el
                  }}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  maxLength={5}
                  className="otp-digit-input"
                  aria-label={`Digit OTP ke-${index + 1}`}
                  value={digit}
                  onChange={(e) => handleDigitChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  disabled={isVerifying || isResending}
                />
              ))}
            </div>
            <div className="otp-meta">
              <span className={isExpired ? 'otp-expired-text' : ''}>
                {isExpired
                  ? 'Kode OTP telah kedaluwarsa'
                  : `Berlaku selama ${formatCountdown(secondsLeft)}`}
              </span>
              <button
                type="button"
                className="text-link-button"
                onClick={handleResendClick}
                disabled={resendCooldown > 0 || isResending || isVerifying}
              >
                {isResending
                  ? 'Mengirim ulang...'
                  : resendCooldown > 0
                    ? `Kirim ulang (${resendCooldown}d)`
                    : 'Kirim ulang OTP'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="submit-button"
            disabled={isVerifying || isResending || otpValue.length !== 5 || isExpired}
          >
            {isVerifying ? 'Memverifikasi OTP...' : 'Verifikasi & Masuk'}
          </button>
        </form>
      </section>
    </main>
  )
}
