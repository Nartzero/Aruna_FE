export default function AnaraHero({ onStart, onDemo }) {
  return (
    <section id="top" className="an-hero">
      <div className="an-container an-hero-grid">
        <div>
          <div className="an-badge-row">
            <span className="an-badge an-badge-lean">Lean</span>
            <span className="an-badge an-badge-growth">Growth</span>
            <span className="an-badge an-badge-enterprise">Enterprise</span>
            <span className="an-badge an-badge-role">Owner &amp; Admin</span>
          </div>
          <h1>
            Kendali Finansial &amp; Business Insight dalam Satu Platform Aman
          </h1>
          <p className="an-hero-sub">
            aruna menyatukan Dashboard Keuangan, Produk Keuangan, Laporan Otomatis,
            serta kontrol persetujuan RBAC/SoD agar tim Anda mengambil keputusan lebih cepat
            dan tetap patuh terhadap audit.
          </p>
          <div className="an-hero-cta">
            <button type="button" className="an-btn an-btn-primary an-btn-lg" onClick={onStart}>
              Mulai Sekarang
            </button>
            <button type="button" className="an-btn an-btn-ghost an-btn-lg" onClick={onDemo}>
              Lihat Demo Dashboard
            </button>
          </div>
        </div>

        <div className="an-mockup" aria-label="Pratinjau Dashboard Keuangan aruna">
          <div className="an-mockup-top">
            <div className="an-mockup-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span>aruna · Dashboard Keuangan</span>
            <span className="an-badge an-badge-growth">GROWTH</span>
          </div>
          <div className="an-mockup-body">
            <div className="an-kpi-grid">
              <div className="an-kpi">
                <div className="an-kpi-label">Arus Kas Bersih</div>
                <div className="an-kpi-val">Rp 1,42 M</div>
                <div className="an-kpi-up">+14,2% QoQ</div>
              </div>
              <div className="an-kpi">
                <div className="an-kpi-label">Margin Laba</div>
                <div className="an-kpi-val">28,6%</div>
                <div className="an-kpi-up">Terkendali</div>
              </div>
              <div className="an-kpi">
                <div className="an-kpi-label">Status Audit</div>
                <div className="an-kpi-val">98 / 100</div>
                <div className="an-kpi-up">SoD Aktif</div>
              </div>
            </div>

            <div className="an-bars" aria-hidden="true">
              <div className="an-bar" style={{ height: '42%' }} />
              <div className="an-bar" style={{ height: '58%' }} />
              <div className="an-bar" style={{ height: '52%' }} />
              <div className="an-bar" style={{ height: '74%' }} />
              <div className="an-bar" style={{ height: '68%' }} />
              <div className="an-bar" style={{ height: '86%' }} />
              <div className="an-bar" style={{ height: '94%' }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#475569' }}>
              <span>Persetujuan Mode: Persetujuan Dua Admin</span>
              <span style={{ fontWeight: 700, color: '#181e54' }}>Pemilik &amp; Admin Terverifikasi</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
