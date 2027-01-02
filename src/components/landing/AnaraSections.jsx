const FEATURES = [
  {
    icon: '📊',
    title: 'Dashboard Keuangan & Business Insight',
    desc: 'Pantau arus kas kuartalan, margin operasional, dan indikator kesehatan bisnis secara real-time dalam satu tampilan terpadu.',
  },
  {
    icon: '📑',
    title: 'Produk Keuangan & Pelaporan',
    desc: 'Kelola jurnal double-entry, sub-ledger AR/AP, aset tetap, hingga ekspor laporan keuangan posisi & laba rugi siap audit.',
  },
  {
    icon: '🛡️',
    title: 'Persetujuan & Kontrol Akses Berlapis',
    desc: 'Pemisahan tugas yang ketat untuk peran Pemilik, Admin, Supervisor, dan Staf — dilengkapi verifikasi OTP 5-digit untuk admin tunggal.',
  },
  {
    icon: '✨',
    title: 'Analisis AI',
    desc: 'Deteksi anomali transaksi, proyeksi arus kas 90 hari, dan asisten Business Insight berbasis data terverifikasi (grounded).',
  },
]

const MODES = [
  {
    name: 'Lean',
    badgeClass: 'an-badge-lean',
    subtitle: 'Untuk UMKM & tim kecil yang bergerak cepat',
    items: [
      'Modul inti keuangan, jurnal, dan laporan standar',
      'Alur persetujuan sederhana & mudah dipakai',
      'Aturan AI aman bawaan platform (read-only)',
      'Konfirmasi perubahan mode via OTP 5-digit',
    ],
  },
  {
    name: 'Growth',
    badgeClass: 'an-badge-growth',
    subtitle: 'Untuk bisnis berkembang multi-tim & kontrol divisi',
    featured: true,
    items: [
      'Sub-ledger AR/AP, Treasury, dan Aset Tetap terpisah',
      'Delegasi RBAC divisi dengan batas wewenang',
      'BYOK (Bring Your Own Key) terenkripsi AES-256-GCM',
      'Aturan AI kustom tingkat dasar/menengah per divisi',
    ],
  },
  {
    name: 'Enterprise',
    badgeClass: 'an-badge-enterprise',
    subtitle: 'Untuk organisasi besar dengan tata kelola audit ketat',
    items: [
      '12 divisi aktif & checklist penutupan periode',
      'Persetujuan dua admin wajib untuk perubahan penting',
      'Pelacakan audit AI otomatis dengan perlindungan data terkunci',
      'Dasbor Eksekutif dari ringkasan periode yang sudah final',
    ],
  },
]

const SECURITY_PILLARS = [
  {
    title: 'Enkripsi AES-256-GCM',
    desc: 'Seluruh kunci API BYOK dienkripsi di sisi server menggunakan AES-256-GCM dan tidak pernah dikembalikan dalam bentuk teks terbuka.',
  },
  {
    title: 'Catatan Persetujuan Permanen',
    desc: 'Setiap pengajuan, verifikasi OTP, persetujuan, dan penerapan mode dicatat permanen lengkap dengan versi ketentuan, aktor, dan stempel waktu.',
  },
  {
    title: 'Pemisahan Tugas & Otorisasi Ganda',
    desc: 'Perubahan penting tidak dapat disetujui sendiri oleh pengaju, sehingga keputusan strategis selalu tervalidasi oleh pihak yang berbeda.',
  },
]

export default function AnaraSections() {
  return (
    <>
      <section id="fitur" className="an-section an-section-alt">
        <div className="an-container">
          <div className="an-section-head">
            <span className="an-eyebrow">Fitur Utama</span>
            <h2>Dirancang untuk Kejelasan Angka &amp; Ketegasan Kontrol</h2>
            <p>
              Semua modul bekerja selaras dari pencatatan harian hingga laporan eksekutif dan
              audit berbasis AI.
            </p>
          </div>
          <div className="an-grid-2">
            {FEATURES.map((f) => (
              <article key={f.title} className="an-card">
                <span className="an-icon-box" aria-hidden="true">{f.icon}</span>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="mode" className="an-section">
        <div className="an-container">
          <div className="an-section-head">
            <span className="an-eyebrow">Mode Operasi</span>
            <h2>Tumbuh dari Lean ke Enterprise Tanpa Migrasi Ulang</h2>
            <p>
              Sesuaikan kedalaman kontrol dan aturan AI kapan saja. Seluruh periode yang sudah
              LOCKED tetap utuh.
            </p>
          </div>
          <div className="an-grid-3">
            {MODES.map((m) => (
              <article
                key={m.name}
                className={`an-card ${m.featured ? 'an-card-featured' : ''}`}
              >
                <span className={`an-badge ${m.badgeClass}`} style={{ marginBottom: 12 }}>
                  {m.name.toUpperCase()}
                </span>
                <h3>{m.name}</h3>
                <p>{m.subtitle}</p>
                <ul className="an-list">
                  {m.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="keamanan" className="an-section an-section-alt">
        <div className="an-container">
          <div className="an-section-head">
            <span className="an-eyebrow">Keamanan &amp; Kepatuhan</span>
            <h2>Keamanan Berlapis dari Level Kredensial hingga Keputusan</h2>
            <p>
              Dibangun untuk menjaga integritas data keuangan dan akuntabilitas setiap peran di
              dalam organisasi Anda.
            </p>
          </div>
          <div className="an-grid-3">
            {SECURITY_PILLARS.map((p) => (
              <article key={p.title} className="an-card">
                <h3>{p.title}</h3>
                <p>{p.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
