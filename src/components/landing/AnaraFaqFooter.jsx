import { useState } from 'react'

const FAQS = [
  {
    q: 'Apakah perubahan mode operasi memengaruhi data historis?',
    a: 'Tidak. Perubahan mode bersifat forward-looking sehingga seluruh data historis dan periode berstatus LOCKED tetap utuh dan tidak berubah.',
  },
  {
    q: 'Bagaimana proses persetujuan perubahan mode bekerja?',
    a: 'Jika perusahaan hanya memiliki 1 admin aktif, verifikasi dilakukan dengan kode OTP 5-digit via email. Jika ada 2 atau lebih admin aktif, wajib melalui persetujuan oleh admin atau pemilik perusahaan yang berbeda.',
  },
  {
    q: 'Apakah kunci API AI (BYOK) aman disimpan di Anara?',
    a: 'Ya. Kunci API BYOK disimpan terenkripsi menggunakan AES-256-GCM di server dan hanya digunakan saat mengeksekusi permintaan analisis yang Anda izinkan.',
  },
  {
    q: 'Apakah Anara cocok untuk UMKM maupun perusahaan besar?',
    a: 'Ya. Anda dapat memulai dari mode Lean untuk alur kerja ringan, lalu beralih ke Growth atau Enterprise saat kebutuhan kontrol divisi dan audit meningkat.',
  },
]

export default function AnaraFaqFooter() {
  const [openIdx, setOpenIdx] = useState(0)

  return (
    <>
      <section id="faq" className="an-section">
        <div className="an-container">
          <div className="an-section-head">
            <span className="an-eyebrow">FAQ</span>
            <h2>Pertanyaan yang Sering Diajukan</h2>
          </div>

          <div className="an-faq">
            {FAQS.map((item, idx) => {
              const isOpen = openIdx === idx
              return (
                <div key={item.q} className="an-faq-item">
                  <button
                    type="button"
                    className="an-faq-btn"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                  >
                    <span>{item.q}</span>
                    <span aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && <div className="an-faq-ans">{item.a}</div>}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <footer className="an-footer">
        <div className="an-container an-footer-inner">
          <div>
            <strong style={{ color: '#fff', fontSize: 16 }}>Anara</strong>
            <span style={{ marginLeft: 10 }}>Platform Finansial &amp; Business Insight</span>
          </div>
          <div>
            <a href="#fitur">Fitur</a>
            <a href="#mode">Mode</a>
            <a href="#keamanan">Keamanan</a>
            <a href="#faq">FAQ</a>
          </div>
        </div>
      </footer>
    </>
  )
}
