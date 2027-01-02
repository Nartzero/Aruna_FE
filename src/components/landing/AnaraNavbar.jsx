export default function AnaraNavbar({ onLogin, onStart }) {
  return (
    <header className="an-nav">
      <div className="an-container an-nav-inner">
        <a href="#top" className="an-logo" aria-label="aruna beranda">
          <img className="an-logo-img" src="/aruna-logo.png" alt="" />
          <span>aruna</span>
        </a>

        <nav className="an-nav-links" aria-label="Navigasi utama aruna">
          <a href="#fitur">Fitur</a>
          <a href="#mode">Mode Operasi</a>
          <a href="#keamanan">Keamanan</a>
          <a href="#faq">FAQ</a>
        </nav>

        <div className="an-nav-actions">
          <button type="button" className="an-btn an-btn-ghost" onClick={onLogin}>
            Masuk
          </button>
          <button type="button" className="an-btn an-btn-primary" onClick={onStart}>
            Mulai Sekarang
          </button>
        </div>
      </div>
    </header>
  )
}
