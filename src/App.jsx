import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { onAuthStateChanged, onIdTokenChanged } from 'firebase/auth'
import { auth, isFirebaseConfigured } from './lib/firebase'
import { getAuthMe, logoutSession } from './services/apiService'
import { getUserProfile, logoutAccount } from './services/authService'
import { getMemberStatus, getSavedCompanyMode, saveCompanyMode } from './utils/rbac'
import AuthPage from './pages/AuthPage'
import LobbyView from './components/LobbyView'
import './App.css'

const DashboardLayout = lazy(() => import('./components/dashboard/DashboardLayout'))
const AnaraLandingPage = lazy(() => import('./pages/AnaraLandingPage'))

function normalizePathname(pathname) {
  const raw = String(pathname || '/').replace(/\/+$/, '')
  if (raw === '' || raw === '/anara') return '/'
  return raw
}

function getCurrentPathname() {
  if (typeof window === 'undefined') return '/'
  return normalizePathname(window.location.pathname)
}

export default function App() {
  const [pathname, setPathname] = useState(() => getCurrentPathname())
  const [session, setSession] = useState(null)
  const [isAuthLoading, setIsAuthLoading] = useState(Boolean(isFirebaseConfigured && auth))
  const [pendingOtpAuth, setPendingOtpAuth] = useState(null)
  const [authNotice, setAuthNotice] = useState('')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const isAuthFlowActiveRef = useRef(false)
  const rehydratedUidRef = useRef('')

  const isLoginRoute = pathname === '/login'

  function navigateTo(nextPath, { replace = false } = {}) {
    const normalized = normalizePathname(nextPath)
    if (typeof window !== 'undefined' && normalizePathname(window.location.pathname) !== normalized) {
      if (replace) {
        window.history.replaceState({}, '', normalized)
      } else {
        window.history.pushState({}, '', normalized)
      }
    }
    setPathname(normalized)
  }

  useEffect(() => {
    const onPopState = () => setPathname(getCurrentPathname())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      String(window.location.pathname || '').replace(/\/+$/, '') === '/anara'
    ) {
      window.history.replaceState({}, '', '/')
    }
  }, [pathname])

  useEffect(() => {
    if (!session && !pendingOtpAuth && !isLoginRoute) {
      document.title = 'aruna — Platform Finansial & Business Insight'
      return
    }
    if (!session) return
    const status = getMemberStatus(session)
    document.title =
      status === 'active'
        ? 'Dashboard — aruna'
        : 'Menu Lobi — aruna'
  }, [session, pendingOtpAuth, isLoginRoute])

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setIsAuthLoading(false)
      return undefined
    }

    let cancelled = false

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (isAuthFlowActiveRef.current) {
        if (!cancelled) setIsAuthLoading(false)
        return
      }

      if (!user) {
        rehydratedUidRef.current = ''
        if (!cancelled) {
          setSession(null)
          setPendingOtpAuth(null)
          setIsAuthLoading(false)
        }
        return
      }

      // Avoid re-running session check on duplicate callbacks/StrictMode for the same UID
      if (rehydratedUidRef.current === user.uid) {
        if (!cancelled) setIsAuthLoading(false)
        return
      }
      rehydratedUidRef.current = user.uid

      try {
        const idToken = await user.getIdToken()
        const meRes = await getAuthMe({ idToken })

        if (cancelled || isAuthFlowActiveRef.current) return

        if (meRes.ok && meRes.data?.otp_verified) {
          const member = meRes.data?.member ?? null
          const company = meRes.data?.company ?? null
          const profile = meRes.data?.user ?? (await getUserProfile(user.uid))
          const resolvedCompanyId = company?.id || member?.company_id || ''
          const resolvedMode =
            company?.operating_mode ||
            member?.operating_mode ||
            getSavedCompanyMode(resolvedCompanyId) ||
            'lean'
          if (resolvedCompanyId && resolvedMode) {
            saveCompanyMode(resolvedCompanyId, resolvedMode)
          }
          const accessType =
            meRes.data?.access_type ||
            (member?.role === 'admin' ? 'operator' : 'pengguna')

          setPendingOtpAuth(null)
          setAuthNotice('')
          setSession({
            user,
            profile,
            idToken,
            accessType,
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
          return
        }

        // User has a Firebase session but has NOT completed email OTP verification.
        // Never bypass OTP: pass pendingOtpAuth so AuthPage reads GET /api/v1/auth/otp/status
        // WITHOUT triggering a new Resend email.
        if (meRes.status === 403 && meRes.code === 'OTP_REQUIRED') {
          const profile = await getUserProfile(user.uid)
          const inferredAccess =
            String(profile?.role || '').toLowerCase() === 'admin'
              ? 'operator'
              : 'pengguna'
          setSession(null)
          setPendingOtpAuth({
            user,
            profile,
            idToken,
            accessType: inferredAccess,
          })
          return
        }

        // Any other failure (network error, missing member, etc.): keep safe on AuthPage
        setSession(null)
        setPendingOtpAuth(null)
      } catch {
        if (!cancelled) {
          setSession(null)
          setPendingOtpAuth(null)
        }
      } finally {
        if (!cancelled) setIsAuthLoading(false)
      }
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  // Keep session.idToken synchronized whenever Firebase rotates tokens (including 401 retry)
  // without re-running getAuthMe, triggering OTP, logging out, or resetting dashboard state.
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return undefined

    const unsubscribeToken = onIdTokenChanged(auth, async (user) => {
      if (!user || isAuthFlowActiveRef.current) return
      try {
        const freshToken = await user.getIdToken(false)
        if (!freshToken) return
        setSession((prev) => {
          if (!prev || prev.user?.uid !== user.uid || prev.idToken === freshToken) {
            return prev
          }
          return { ...prev, user, idToken: freshToken }
        })
      } catch {
        // Biarkan request retry 401 yang menangani jika refresh gagal sementara.
      }
    })

    return () => unsubscribeToken()
  }, [])

  async function handleLogout() {
    setIsLoggingOut(true)
    try {
      await logoutSession().catch(() => {})
      await logoutAccount()
      rehydratedUidRef.current = ''
      setSession(null)
      setPendingOtpAuth(null)
      setAuthNotice('Berhasil keluar.')
      navigateTo('/login')
    } finally {
      setIsLoggingOut(false)
    }
  }

  if (isAuthLoading) {
    return (
      <main className="page">
        <section className="auth-card" role="status" aria-live="polite">
          <div className="brand-header brand-header-compact">
            <span className="brand-mark" aria-hidden="true">
              <img className="brand-logo" src="/aruna-logo.png" alt="" /> aruna
            </span>
            <p className="auth-subtitle">Memeriksa sesi login Anda...</p>
          </div>
        </section>
      </main>
    )
  }

  if (session) {
    if (getMemberStatus(session) !== 'active') {
      return (
        <LobbyView
          session={session}
          isLoggingOut={isLoggingOut}
          onLogout={handleLogout}
          onSessionConfirmed={(nextSession) => setSession(nextSession)}
        />
      )
    }

    return (
      <Suspense fallback={<div role="status">Memuat dashboard...</div>}>
        <DashboardLayout
          session={session}
          isLoggingOut={isLoggingOut}
          onLogout={handleLogout}
          onSessionUpdate={(nextSession) => setSession(nextSession)}
        />
      </Suspense>
    )
  }

  if (!isLoginRoute && !pendingOtpAuth) {
    const goToLogin = () => navigateTo('/login')
    return (
      <Suspense fallback={<div role="status">Memuat halaman aruna...</div>}>
        <AnaraLandingPage onLogin={goToLogin} onStart={goToLogin} />
      </Suspense>
    )
  }

  return (
    <AuthPage
      initialNotice={authNotice}
      pendingOtpAuth={pendingOtpAuth}
      onPendingOtpHandled={() => setPendingOtpAuth(null)}
      onBackToHome={() => navigateTo('/')}
      onAuthenticated={(nextSession) => {
        rehydratedUidRef.current = nextSession?.user?.uid || ''
        setPendingOtpAuth(null)
        setAuthNotice('')
        setSession(nextSession)
      }}
      onAuthFlowChange={(active) => {
        isAuthFlowActiveRef.current = active
      }}
    />
  )
}
