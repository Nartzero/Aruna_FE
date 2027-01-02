import AnaraNavbar from '../components/landing/AnaraNavbar'
import AnaraHero from '../components/landing/AnaraHero'
import AnaraSections from '../components/landing/AnaraSections'
import AnaraFaqFooter from '../components/landing/AnaraFaqFooter'
import '../components/landing/anara-landing.css'

/**
 * Standalone, modular Anara Landing Page.
 * Does not modify existing authentication or dashboard logic.
 */
export default function AnaraLandingPage({ onLogin, onStart, onDemo }) {
  const handleLogin = onLogin || (() => {})
  const handleStart = onStart || handleLogin
  const handleDemo =
    onDemo ||
    (() => {
      document.getElementById('mode')?.scrollIntoView({ behavior: 'smooth' })
    })

  return (
    <div className="anara-lp">
      <AnaraNavbar onLogin={handleLogin} onStart={handleStart} />
      <main>
        <AnaraHero onStart={handleStart} onDemo={handleDemo} />
        <AnaraSections />
        <AnaraFaqFooter />
      </main>
    </div>
  )
}
