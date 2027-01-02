import { useEffect, useRef, useState } from 'react'
import {
  bootstrapCompany,
  checkAvailability,
  getLoginOTPStatus,
  joinCompany,
  normalizeCompanyName,
  requestLoginOTP,
  verifyLoginOTP,
} from '../services/apiService'
import {
  cleanupFirebaseUser,
  loginAccount,
  loginWithGoogle,
  logoutAccount,
  mapAuthError,
  registerFirebaseAccount,
} from '../services/authService'
import ForgotPasswordCard from '../components/ForgotPasswordCard'
import OperatingModeOnboardingCard from '../components/OperatingModeOnboardingCard'
import OtpVerificationCard from '../components/OtpVerificationCard'
import RoleSelector from '../components/RoleSelector'
import { getSavedCompanyMode, saveCompanyMode } from '../utils/rbac'
import '../App.css'

const PASSWORD_RULES = [
  { id: 'length', label: 'Minimal 6 karakter', test: (value) => value.length >= 6 },
  { id: 'upper', label: 'Harus ada huruf besar', test: (value) => /[A-Z]/.test(value) },
  { id: 'number', label: 'Harus ada nomor', test: (value) => /[0-9]/.test(value) },
  {
    id: 'symbol',
    label: 'Harus ada simbol',
    test: (value) => /[^A-Za-z0-9]/.test(value),
  },
]

const INITIAL_FORM = {
  fullName: '',
  companyName: '',
  adminUserCode: '',
  email: '',
  password: '',
  confirmPassword: '',
}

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

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.3a7.21 7.21 0 0 1 0-4.6V6.6H1.27a12 12 0 0 0 0 10.8l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.6 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.6l4.01 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  )
}

function validateCompanyFields(mode, form) {
  if (mode === 'register') {
    const cleanName = normalizeCompanyName(form.companyName)
    if (cleanName.length < 2) {
      return 'Nama perusahaan wajib diisi minimal 2 karakter.'
    }
  }
  return ''
}

function validateForm(mode, form, { requireCredentials = true } = {}) {
  const companyError = validateCompanyFields(mode, form)
  if (companyError) return companyError

  if (!requireCredentials) return ''

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  if (mode === 'register' && form.fullName.trim().length < 2) {
    return 'Nama lengkap wajib diisi minimal 2 karakter.'
  }

  if (!emailRegex.test(form.email.trim())) {
    return 'Masukkan alamat email yang valid.'
  }

  if (mode === 'login') {
    if (form.password.length < 6) {
      return 'Kata sandi minimal 6 karakter.'
    }
    return ''
  }

  const failedRule = PASSWORD_RULES.find((rule) => !rule.test(form.password))
  if (failedRule) {
    return `Kata sandi belum memenuhi syarat: ${failedRule.label.toLowerCase()}.`
  }

  if (form.password !== form.confirmPassword) {
    return 'Konfirmasi kata sandi tidak cocok.'
  }

  return ''
}

export default function AuthPage({
  initialNotice = '',
  pendingOtpAuth = null,
  onPendingOtpHandled,
  onBackToHome,
  onAuthenticated,
  onAuthFlowChange,
}) {
  const [accessType, setAccessType] = useState(null) // null | 'operator' | 'pengguna'
  const [mode, setMode] = useState('login') // 'login' | 'register'
  const [form, setForm] = useState(INITIAL_FORM)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(initialNotice)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [generatedCompany, setGeneratedCompany] = useState(null)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [otpChallenge, setOtpChallenge] = useState(null)
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
  const [isResendingOtp, setIsResendingOtp] = useState(false)
  const [otpError, setOtpError] = useState('')
  const [otpNotice, setOtpNotice] = useState('')
  const restoredOtpUidRef = useRef('')

  // Restore active OTP challenge & remaining cooldown read-only on page refresh.
  // NEVER triggers requestLoginOTP (never sends a new Resend email).
  useEffect(() => {
    const uid = pendingOtpAuth?.user?.uid || ''
    if (!uid || !pendingOtpAuth?.idToken) return undefined
    if (restoredOtpUidRef.current === uid) return undefined
    restoredOtpUidRef.current = uid

    let cancelled = false
    ;(async () => {
      const res = await getLoginOTPStatus({ idToken: pendingOtpAuth.idToken })
      if (cancelled) return
      if (res.ok && res.data?.active && res.data?.challenge_id) {
        setOtpError('')
        setOtpNotice(
          `Masukkan kode OTP 5 digit yang telah dikirim ke ${res.data.email_masked || pendingOtpAuth.user?.email}.`,
        )
        setOtpChallenge({
          challengeId: res.data.challenge_id,
          emailMasked: res.data.email_masked || pendingOtpAuth.user?.email || '',
          expiresAt: res.data.expires_at,
          resendAvailableIn: Math.max(0, Number(res.data.resend_available_in) || 0),
          user: pendingOtpAuth.user,
          profile: pendingOtpAuth.profile,
          idToken: pendingOtpAuth.idToken,
          accessType: pendingOtpAuth.accessType || 'pengguna',
        })
        onAuthFlowChange?.(true)
      } else {
        onPendingOtpHandled?.()
      }
    })()

    return () => {
      cancelled = true
    }
  }, [pendingOtpAuth, onAuthFlowChange, onPendingOtpHandled])

  useEffect(() => {
    if (otpChallenge) {
      document.title = 'Verifikasi Email OTP — aruna'
      return
    }
    if (generatedCompany) {
      document.title = 'Pilih Jenis Perusahaan — aruna'
      return
    }
    if (showForgotPassword) {
      document.title = 'Lupa Kata Sandi — aruna'
      return
    }
    if (!accessType) {
      document.title = 'Pilih Akses Masuk — aruna'
      return
    }
    const roleLabel = accessType === 'operator' ? 'Operator' : 'Pengguna'
    const actionLabel =
      mode === 'login'
        ? 'Masuk'
        : accessType === 'operator'
          ? 'Daftar Perusahaan'
          : 'Daftar Akun'
    document.title = `${actionLabel} (${roleLabel}) — aruna`
  }, [accessType, mode, generatedCompany, showForgotPassword, otpChallenge])

  function handleSelectAccess(nextAccess) {
    setAccessType(nextAccess)
    setMode('login')
    setForm(INITIAL_FORM)
    setError('')
    setNotice('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    setGeneratedCompany(null)
    setShowForgotPassword(false)
    setOtpChallenge(null)
    setOtpError('')
    setOtpNotice('')
  }

  function handleBackToSelector() {
    setAccessType(null)
    setMode('login')
    setForm(INITIAL_FORM)
    setError('')
    setNotice('')
    setGeneratedCompany(null)
    setShowForgotPassword(false)
    setOtpChallenge(null)
    setOtpError('')
    setOtpNotice('')
  }

  function handleSwitchMode(nextMode) {
    setMode(nextMode)
    setError('')
    setNotice('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    setForm((prev) => ({
      ...INITIAL_FORM,
      companyName: prev.companyName,
      email: prev.email,
    }))
  }

  function handleChange(event) {
    const { name, value } = event.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (error) setError('')
  }

  async function startLoginOtpChallenge(result, targetAccessType = accessType) {
    const res = await requestLoginOTP({
      idToken: result.idToken,
      accessType: targetAccessType,
    })

    // If backend indicates cooldown with an existing active challenge, open OTP screen
    // with the remaining server cooldown instead of forcing a logout/new email.
    if (
      !res.ok &&
      res.status === 429 &&
      res.code === 'OTP_COOLDOWN' &&
      res.data?.challenge_id
    ) {
      setOtpError('')
      setOtpNotice(
        res.error ||
          `Kode OTP masih aktif untuk ${res.data.email_masked || result.user?.email}.`,
      )
      setOtpChallenge({
        challengeId: res.data.challenge_id,
        emailMasked: res.data.email_masked || result.user?.email || '',
        expiresAt: res.data.expires_at,
        resendAvailableIn: Math.max(0, Number(res.data.resend_available_in) || 60),
        user: result.user,
        profile: result.profile,
        idToken: result.idToken,
        accessType: targetAccessType,
      })
      return
    }

    if (!res.ok || !res.data?.challenge_id) {
      await logoutAccount().catch(() => {})
      throw new Error(res.error || 'Gagal mengirim kode OTP ke email Anda.')
    }

    setOtpError('')
    setOtpNotice(
      `Kode OTP 5 digit telah dikirim ke ${res.data.email_masked || result.user?.email}.`,
    )
    setOtpChallenge({
      challengeId: res.data.challenge_id,
      emailMasked: res.data.email_masked || result.user?.email || '',
      expiresAt: res.data.expires_at,
      resendAvailableIn: Number(res.data.resend_available_in) || 60,
      user: result.user,
      profile: result.profile,
      idToken: result.idToken,
      accessType: targetAccessType,
    })
  }

  async function handleVerifyOtp(otpCode) {
    if (!otpChallenge) return
    setOtpError('')
    setOtpNotice('')
    setIsVerifyingOtp(true)

    try {
      const res = await verifyLoginOTP({
        idToken: otpChallenge.idToken,
        challengeId: otpChallenge.challengeId,
        otp: otpCode,
        accessType: otpChallenge.accessType,
      })

      if (!res.ok) {
        setOtpError(res.error || 'Kode OTP tidak valid atau sudah kedaluwarsa.')
        return
      }

      const member = res.data?.member ?? null
      const company = res.data?.company ?? null
      const userProfile = res.data?.user ?? otpChallenge.profile
      const resolvedCompanyId = company?.id || member?.company_id || ''
      const resolvedMode =
        company?.operating_mode ||
        member?.operating_mode ||
        getSavedCompanyMode(resolvedCompanyId) ||
        'lean'
      if (resolvedCompanyId && resolvedMode) {
        saveCompanyMode(resolvedCompanyId, resolvedMode)
      }

      onAuthenticated?.({
        user: otpChallenge.user,
        profile: userProfile,
        idToken: otpChallenge.idToken,
        accessType: otpChallenge.accessType,
        companyId: resolvedCompanyId,
        operatingMode: resolvedMode,
        companyName: company?.name || '',
        backendStatus: member?.status === 'active' ? 'verified' : 'pending',
        backendMessage:
          member?.status === 'active'
            ? ''
            : 'Permintaan bergabung terkirim. Menunggu persetujuan Operator/Admin.',
        member,
      })
      setOtpChallenge(null)
      setForm(INITIAL_FORM)
      onAuthFlowChange?.(false)
    } catch (err) {
      setOtpError(mapAuthError(err))
    } finally {
      setIsVerifyingOtp(false)
    }
  }

  async function handleResendOtp() {
    if (!otpChallenge) return false
    setOtpError('')
    setOtpNotice('')
    setIsResendingOtp(true)

    try {
      const res = await requestLoginOTP({
        idToken: otpChallenge.idToken,
        accessType: otpChallenge.accessType,
      })

      if (!res.ok || !res.data?.challenge_id) {
        if (res.status === 429 && res.code === 'OTP_COOLDOWN' && res.data?.resend_available_in) {
          setOtpChallenge((prev) => ({
            ...prev,
            resendAvailableIn: Number(res.data.resend_available_in) || 60,
          }))
        }
        setOtpError(res.error || 'Gagal mengirim ulang kode OTP.')
        return false
      }

      setOtpChallenge((prev) => ({
        ...prev,
        challengeId: res.data.challenge_id,
        emailMasked: res.data.email_masked || prev.emailMasked,
        expiresAt: res.data.expires_at,
        resendAvailableIn: Number(res.data.resend_available_in) || 60,
      }))
      setOtpNotice(
        `Kode OTP baru telah dikirim ke ${res.data.email_masked || otpChallenge.emailMasked}.`,
      )
      return true
    } catch (err) {
      setOtpError(mapAuthError(err))
      return false
    } finally {
      setIsResendingOtp(false)
    }
  }

  async function handleCancelOtp() {
    await logoutAccount().catch(() => {})
    restoredOtpUidRef.current = ''
    setOtpChallenge(null)
    setOtpError('')
    setOtpNotice('')
    onPendingOtpHandled?.()
    onAuthFlowChange?.(false)
  }

  async function handleOperatorBootstrap(
    idToken,
    user,
    fullName = '',
    { isNewUser = true } = {},
  ) {
    const res = await bootstrapCompany({
      idToken,
      companyName: form.companyName,
      adminUserCode: form.adminUserCode,
      fullName: fullName || user?.displayName || '',
    })

    if (!res.ok) {
      if (isNewUser) {
        await cleanupFirebaseUser(user)
      } else {
        await logoutAccount().catch(() => {})
      }
      throw new Error(res.error)
    }

    const company = res.data?.company ?? {}
    setGeneratedCompany({
      companyName: company.name || normalizeCompanyName(form.companyName),
      companyId: company.id || '-',
      email: user?.email || form.email.trim(),
      idToken,
      user,
      profile: res.data?.user ?? null,
    })
  }

  async function handleContinueAfterBootstrap(selectedMode = 'lean') {
    const currentCompany = generatedCompany
    const prefillName = normalizeCompanyName(currentCompany?.companyName)
    const prefillEmail = currentCompany?.email ?? ''
    const modeLabelMap = {
      lean: 'UMKM (Lean)',
      growth: 'Growth (Menengah)',
      enterprise: 'Enterprise (Besar)',
    }
    const modeLabel = modeLabelMap[selectedMode] || 'UMKM (Lean)'

    try {
      await startLoginOtpChallenge(
        {
          idToken: currentCompany?.idToken,
          user: currentCompany?.user,
          profile: currentCompany?.profile,
        },
        'operator',
      )
      setGeneratedCompany(null)
      setOtpNotice(
        `Perusahaan berhasil didaftarkan (${modeLabel}). Kode OTP 5 digit telah dikirim ke email Anda untuk menyelesaikan verifikasi.`,
      )
    } catch (err) {
      setGeneratedCompany(null)
      setMode('login')
      setForm({
        ...INITIAL_FORM,
        companyName: prefillName,
        email: prefillEmail,
      })
      setError(
        mapAuthError(err) ||
          'Perusahaan berhasil dibuat, tetapi pengiriman OTP email gagal. Silakan masuk kembali untuk meminta OTP baru.',
      )
      onAuthFlowChange?.(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const validationError = validateForm(mode, form)
    if (validationError) {
      setError(validationError)
      return
    }

    setIsSubmitting(true)
    onAuthFlowChange?.(true)
    let keptAuthFlowOpen = false

    try {
      if (mode === 'register' && accessType === 'operator') {
        const avail = await checkAvailability({
          email: form.email,
          companyName: form.companyName,
          fullName: form.fullName,
        })
        if (!avail.ok) {
          throw new Error(avail.error)
        }

        const { user, idToken } = await registerFirebaseAccount({
          fullName: form.fullName,
          email: form.email,
          password: form.password,
        })
        await handleOperatorBootstrap(idToken, user, form.fullName)
        keptAuthFlowOpen = true
        return
      }

      if (mode === 'register' && accessType === 'pengguna') {
        const avail = await checkAvailability({
          email: form.email,
          fullName: form.fullName,
        })
        if (!avail.ok) {
          throw new Error(avail.error)
        }

        const { user, idToken } = await registerFirebaseAccount({
          fullName: form.fullName,
          email: form.email,
          password: form.password,
        })

        const joinRes = await joinCompany({
          idToken,
          companyName: form.companyName,
          fullName: form.fullName,
        })

        if (!joinRes.ok) {
          await cleanupFirebaseUser(user)
          throw new Error(joinRes.error)
        }

        await logoutAccount().catch(() => {})
        setMode('login')
        setForm({
          ...INITIAL_FORM,
          companyName: normalizeCompanyName(form.companyName),
          email: form.email.trim().toLowerCase(),
        })
        setNotice(
          'Akun berhasil dibuat (role: user) dan pengajuan bergabung menunggu persetujuan Admin. Silakan masuk untuk verifikasi OTP email.',
        )
        return
      }

      // Login flow: authenticate with Firebase, then immediately issue 5-digit email OTP via Resend
      const result = await loginAccount({
        email: form.email,
        password: form.password,
      })
      await startLoginOtpChallenge(result)
      keptAuthFlowOpen = true
    } catch (err) {
      setError(mapAuthError(err))
    } finally {
      if (!keptAuthFlowOpen) {
        onAuthFlowChange?.(false)
      }
      setIsSubmitting(false)
    }
  }

  async function handleGoogleAuth() {
    setError('')
    setNotice('')

    const validationError = validateForm(mode, form, {
      requireCredentials: false,
    })
    if (validationError) {
      setError(validationError)
      return
    }

    setIsSubmitting(true)
    onAuthFlowChange?.(true)
    let keptAuthFlowOpen = false

    try {
      if (mode === 'register' && accessType === 'operator') {
        const avail = await checkAvailability({
          companyName: form.companyName,
        })
        if (!avail.ok) {
          throw new Error(avail.error)
        }
      }

      const result = await loginWithGoogle()

      if (mode === 'register' && accessType === 'operator') {
        await handleOperatorBootstrap(
          result.idToken,
          result.user,
          result.user.displayName || '',
          { isNewUser: false },
        )
        keptAuthFlowOpen = true
        return
      }

      if (mode === 'register' && accessType === 'pengguna') {
        const joinRes = await joinCompany({
          idToken: result.idToken,
          companyName: form.companyName,
          fullName: result.user.displayName || '',
        })
        if (!joinRes.ok) {
          await logoutAccount().catch(() => {})
          throw new Error(joinRes.error)
        }
        await logoutAccount().catch(() => {})
        setMode('login')
        setForm({
          ...INITIAL_FORM,
          companyName: normalizeCompanyName(form.companyName),
          email: result.user.email || '',
        })
        setNotice(
          'Pengajuan bergabung berhasil dikirim. Silakan masuk kembali untuk verifikasi OTP email.',
        )
        return
      }

      await startLoginOtpChallenge(result)
      keptAuthFlowOpen = true
    } catch (err) {
      setError(mapAuthError(err))
    } finally {
      if (!keptAuthFlowOpen) {
        onAuthFlowChange?.(false)
      }
      setIsSubmitting(false)
    }
  }

  if (otpChallenge) {
    return (
      <OtpVerificationCard
        accessType={otpChallenge.accessType}
        emailMasked={otpChallenge.emailMasked}
        expiresAt={otpChallenge.expiresAt}
        initialCooldown={otpChallenge.resendAvailableIn}
        isVerifying={isVerifyingOtp}
        isResending={isResendingOtp}
        error={otpError}
        notice={otpNotice}
        onVerify={handleVerifyOtp}
        onResend={handleResendOtp}
        onCancel={handleCancelOtp}
      />
    )
  }

  if (generatedCompany) {
    return (
      <OperatingModeOnboardingCard
        companyName={generatedCompany.companyName}
        companyId={generatedCompany.companyId}
        idToken={generatedCompany.idToken}
        onComplete={handleContinueAfterBootstrap}
      />
    )
  }

  if (showForgotPassword && accessType) {
    return (
      <ForgotPasswordCard
        accessType={accessType}
        initialEmail={form.email}
        passwordRules={PASSWORD_RULES}
        onBackToLogin={() => {
          setShowForgotPassword(false)
          setError('')
        }}
        onResetSuccess={async ({ email, newPassword, data }) => {
          // Auto-login immediately using the new password WITHOUT triggering a second login OTP.
          // Backend /forgot-password/confirm already verified the OTP and set the HttpOnly session cookie.
          onAuthFlowChange?.(true)
          try {
            const loginResult = await loginAccount({ email, password: newPassword })
            const member = data?.member ?? null
            const company = data?.company ?? null
            const userProfile = data?.user ?? loginResult.profile
            const resolvedCompanyId = company?.id || member?.company_id || ''
            const resolvedMode =
              company?.operating_mode ||
              member?.operating_mode ||
              getSavedCompanyMode(resolvedCompanyId) ||
              'lean'
            if (resolvedCompanyId && resolvedMode) {
              saveCompanyMode(resolvedCompanyId, resolvedMode)
            }
            const resolvedAccess =
              data?.access_type ||
              (member?.role === 'admin' ? 'operator' : accessType || 'pengguna')

            setShowForgotPassword(false)
            setForm(INITIAL_FORM)
            setError('')
            onAuthenticated?.({
              user: loginResult.user,
              profile: userProfile,
              idToken: loginResult.idToken,
              accessType: resolvedAccess,
              companyId: resolvedCompanyId,
              operatingMode: resolvedMode,
              companyName: company?.name || '',
              backendStatus: member?.status === 'active' ? 'verified' : 'pending',
              backendMessage:
                member?.status === 'active'
                  ? ''
                  : 'Permintaan bergabung terkirim. Menunggu persetujuan Operator/Admin.',
              member,
            })
          } catch {
            // Graceful fallback if auto-login fails due to transient network error.
            setShowForgotPassword(false)
            setMode('login')
            setError('')
            setForm((prev) => ({
              ...prev,
              email,
              password: '',
              confirmPassword: '',
            }))
            setNotice('Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.')
          } finally {
            onAuthFlowChange?.(false)
          }
        }}
      />
    )
  }

  if (!accessType) {
    return (
      <RoleSelector
        onSelect={handleSelectAccess}
        onBackToHome={onBackToHome}
        notice={notice}
      />
    )
  }

  const isOperator = accessType === 'operator'
  const isLogin = mode === 'login'
  const roleLabel = isOperator ? 'Operator' : 'Pengguna'
  const submitLabel = isSubmitting
    ? 'Memproses...'
    : isLogin
      ? 'Masuk & Kirim OTP Email'
      : isOperator
        ? 'Daftar Perusahaan'
        : 'Daftar & Ajukan Bergabung'

  return (
    <main className="page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="card-topbar">
          <button
            type="button"
            className="back-button"
            onClick={handleBackToSelector}
            disabled={isSubmitting}
          >
            <ArrowLeftIcon />
            Ganti opsi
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
          <h1 id="auth-title" className="auth-title role-title">
            {isLogin
              ? `Masuk ${roleLabel}`
              : isOperator
                ? 'Daftar Perusahaan Baru'
                : 'Daftar Akun Pengguna'}
          </h1>
          <p className="auth-subtitle">
            {isLogin
              ? 'Setelah login, kode OTP 5 digit akan dikirim otomatis ke email Anda melalui Resend.'
              : isOperator
                ? 'Daftarkan perusahaan baru. Setiap login berikutnya akan diverifikasi via OTP email.'
                : 'Masukkan nama perusahaan tujuan untuk mengajukan bergabung.'}
          </p>
        </div>

        <div className="mode-tabs" role="tablist" aria-label="Mode autentikasi">
          <button
            type="button"
            role="tab"
            aria-selected={isLogin}
            className={`mode-tab ${isLogin ? 'mode-tab-active' : ''}`}
            onClick={() => handleSwitchMode('login')}
            disabled={isSubmitting}
          >
            Masuk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isLogin}
            className={`mode-tab ${!isLogin ? 'mode-tab-active' : ''}`}
            onClick={() => handleSwitchMode('register')}
            disabled={isSubmitting}
          >
            {isOperator ? 'Daftar Perusahaan' : 'Daftar Akun'}
          </button>
        </div>

        {error && (
          <p className="alert alert-error" role="alert">
            {error}
          </p>
        )}

        {notice && (
          <p className="alert alert-success" role="status">
            {notice}
          </p>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {!isLogin && (
            <div className="field">
              <label className="field-label" htmlFor="companyName">
                {isOperator ? 'Nama Perusahaan' : 'Nama Perusahaan Tujuan'}
              </label>
              <input
                id="companyName"
                name="companyName"
                type="text"
                className="field-input"
                placeholder="Contoh: PT Aruna Nusantara"
                autoComplete="organization"
                value={form.companyName}
                onChange={handleChange}
                disabled={isSubmitting}
                required
              />
            </div>
          )}

          {isOperator && !isLogin && (
            <div className="field">
              <label className="field-label" htmlFor="adminUserCode">
                Kode Operator{' '}
                <span className="field-optional">(opsional)</span>
              </label>
              <input
                id="adminUserCode"
                name="adminUserCode"
                type="text"
                className="field-input field-mono"
                placeholder="Default: ADM-001"
                autoComplete="off"
                value={form.adminUserCode}
                onChange={handleChange}
                disabled={isSubmitting}
              />
            </div>
          )}

          {!isLogin && (
            <div className="field">
              <label className="field-label" htmlFor="fullName">
                Nama Lengkap
              </label>
              <input
                id="fullName"
                name="fullName"
                type="text"
                className="field-input"
                placeholder="Nama lengkap kamu"
                autoComplete="name"
                value={form.fullName}
                onChange={handleChange}
                disabled={isSubmitting}
                required
              />
            </div>
          )}

          <div className="field">
            <label className="field-label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              className="field-input"
              placeholder="nama@perusahaan.com"
              autoComplete="email"
              value={form.email}
              onChange={handleChange}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="field">
            <div className="field-label-row">
              <label className="field-label" htmlFor="password">
                Kata Sandi
              </label>
              {isLogin && (
                <button
                  type="button"
                  className="text-link-button"
                  onClick={() => {
                    setError('')
                    setNotice('')
                    setShowForgotPassword(true)
                  }}
                  disabled={isSubmitting}
                >
                  Lupa kata sandi?
                </button>
              )}
            </div>
            <div className="password-wrapper">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="field-input field-input-password"
                placeholder="Kata sandi"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                value={form.password}
                onChange={handleChange}
                disabled={isSubmitting}
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword
                    ? 'Sembunyikan kata sandi'
                    : 'Perlihatkan kata sandi'
                }
                aria-pressed={showPassword}
                disabled={isSubmitting}
              >
                <EyeIcon visible={showPassword} />
              </button>
            </div>
            {!isLogin && (
              <ul className="password-rules" aria-live="polite">
                {PASSWORD_RULES.map((rule) => {
                  const passed = rule.test(form.password)
                  const hasInput = form.password.length > 0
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
            )}
          </div>

          {!isLogin && (
            <div className="field">
              <label className="field-label" htmlFor="confirmPassword">
                Konfirmasi Kata Sandi
              </label>
              <div className="password-wrapper">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="field-input field-input-password"
                  placeholder="Ulangi kata sandi"
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={handleChange}
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? 'Sembunyikan konfirmasi kata sandi'
                      : 'Perlihatkan konfirmasi kata sandi'
                  }
                  aria-pressed={showConfirmPassword}
                  disabled={isSubmitting}
                >
                  <EyeIcon visible={showConfirmPassword} />
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            className="submit-button"
            disabled={isSubmitting}
          >
            {submitLabel}
          </button>
        </form>

        <div className="divider" aria-hidden="true">
          <span>atau</span>
        </div>

        <button
          type="button"
          className="google-button"
          onClick={handleGoogleAuth}
          disabled={isSubmitting}
        >
          <GoogleIcon />
          <span>
            {isLogin
              ? 'Masuk dengan Google'
              : isOperator
                ? 'Daftar Perusahaan dengan Google'
                : 'Lanjutkan dengan Google'}
          </span>
        </button>
      </section>
    </main>
  )
}
