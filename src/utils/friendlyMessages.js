/**
 * Centralized user-friendly message, status, workflow, and label mapper.
 * Prevents raw backend errors, SQL/HTTP codes, and internal enums from leaking into the UI.
 */

const ERROR_BY_CODE = {
  MEMBERSHIP_UPDATED:
    'Hak akses Anda baru saja diperbarui oleh Admin. Silakan muat ulang halaman agar sesi terbaru diterapkan.',
  FEATURE_NOT_AVAILABLE_IN_MODE:
    'Fitur ini belum tersedia pada mode operasi Anda saat ini. Silakan ajukan perubahan ke mode Growth atau Enterprise melalui menu Persetujuan Mode.',
  MODE_APPROVAL_REQUIRED:
    'Perubahan mode operasi harus melalui proses persetujuan (Verifikasi OTP Admin atau Persetujuan Dua Admin). Silakan ajukan melalui menu Persetujuan Mode.',
  OTP_REQUIRED:
    'Silakan selesaikan verifikasi kode OTP yang dikirim ke email Anda terlebih dahulu.',
  RATE_LIMITED:
    'Permintaan dilakukan terlalu sering. Mohon tunggu sebentar sebelum mencoba kembali.',
  EMAIL_DELIVERY_FAILED:
    'Email verifikasi belum berhasil dikirim saat ini. Mohon periksa alamat email Anda atau coba beberapa saat lagi.',
  FORBIDDEN:
    'Anda tidak memiliki izin untuk melakukan tindakan ini. Silakan hubungi Pemilik Perusahaan atau Admin.',
  UNAUTHORIZED:
    'Sesi masuk Anda telah berakhir. Silakan masuk kembali untuk melanjutkan.',
  NOT_FOUND:
    'Data yang Anda cari tidak ditemukan atau sudah tidak tersedia.',
  CONFLICT:
    'Tindakan tidak dapat dilanjutkan karena status data telah berubah. Silakan muat ulang halaman dan coba lagi.',
}

const MODE_STATUS_LABELS = {
  awaiting_otp: 'Menunggu Verifikasi OTP',
  pending_approval: 'Menunggu Persetujuan Admin Lain',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
  expired: 'Kedaluwarsa',
}

const APPROVAL_FLOW_LABELS = {
  single_admin_otp: 'Verifikasi OTP Admin',
  dual_approval: 'Persetujuan Dua Admin',
}

const CONSENT_ACTION_LABELS = {
  requested: 'Pengajuan Dibuat',
  otp_verified: 'OTP Terverifikasi',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
  mode_applied: 'Mode Diterapkan',
}

const OPERATING_MODE_LABELS = {
  lean: 'Lean',
  growth: 'Growth',
  enterprise: 'Enterprise',
}

const ROLE_LABELS = {
  admin: 'Admin',
  supervisor: 'Supervisor',
  staff: 'Staf',
  executive: 'Eksekutif',
  user: 'Pengguna',
}

const ROLE_SCOPE_LABELS = {
  owner: 'Pemilik Perusahaan',
  main_admin: 'Admin Utama',
  maker: 'Pembuat Data',
  editor: 'Penyunting Data',
  checker: 'Pemeriksa',
  approver: 'Penyetuju',
  viewer: 'Hanya Lihat',
  auditor: 'Auditor',
}

const DIVISION_LABELS = {
  ar_billing: 'Penjualan & Penagihan',
  ap_procurement: 'Pembelian & Utang',
  treasury: 'Kas & Bank',
  inventory: 'Persediaan',
  fixed_assets: 'Aset Tetap',
  payroll: 'Penggajian',
  tax: 'Perpajakan',
  gl_close: 'Buku Besar & Tutup Buku',
  general_ledger: 'Buku Besar',
  fpa: 'Perencanaan & Analisis Keuangan',
  audit: 'Audit Internal',
  compliance: 'Kepatuhan',
  executive: 'Eksekutif',
}

const TECHNICAL_ERROR_PATTERN =
  /(\bsql\s*:|\bpgx\b|\bpq:\b|duplicate key|violates\s+\w+\s+constraint|foreign key|syntax error|invalid input syntax|connection refused|econnrefused|dial tcp|nil pointer|panic:|stack trace|undefined method|bad gateway|internal server error|service unavailable|gateway timeout|endpoint is scaffolded|not implemented|company scope mismatch|insufficient role permissions|\bhttp\s*\d{3}\b|status\s+code\s*\d{3}|\bERR_[A-Z_]+\b|\bFEATURE_NOT_AVAILABLE_IN_MODE\b|\bMODE_APPROVAL_REQUIRED\b|\{\s*"|\[\s*\{)/i

export function statusFallbackMessage(status) {
  const code = Number(status || 0)
  if (code === 0) {
    return 'Tidak dapat terhubung ke layanan saat ini. Pastikan koneksi internet Anda stabil lalu coba kembali.'
  }
  if (code === 400 || code === 422) {
    return 'Data yang dikirim belum lengkap atau belum sesuai format. Mohon periksa kembali isian Anda.'
  }
  if (code === 401) {
    return 'Sesi masuk Anda telah berakhir. Silakan masuk kembali untuk melanjutkan.'
  }
  if (code === 403) {
    return 'Anda belum memiliki akses untuk tindakan ini. Silakan hubungi Pemilik Perusahaan atau Admin.'
  }
  if (code === 404) {
    return 'Data yang diminta tidak ditemukan. Silakan muat ulang halaman.'
  }
  if (code === 409) {
    return 'Data sudah berubah atau sedang menunggu proses lain. Silakan muat ulang halaman terlebih dahulu.'
  }
  if (code === 429) {
    return 'Terlalu banyak percobaan dalam waktu singkat. Mohon tunggu sebentar lalu coba lagi.'
  }
  if (code >= 500) {
    return 'Layanan sedang mengalami kendala sementara. Silakan coba beberapa saat lagi.'
  }
  return 'Terjadi kendala saat memproses permintaan. Silakan coba kembali.'
}

/**
 * Turns any backend error string, Error object, or HTTP failure into polite, actionable Indonesian.
 */
export function getFriendlyErrorMessage(input, options = {}) {
  const { status = 0, code = '', fallback = '' } = options
  const upperCode = String(code || '').trim().toUpperCase()
  if (upperCode && ERROR_BY_CODE[upperCode]) {
    return ERROR_BY_CODE[upperCode]
  }

  const raw =
    typeof input === 'string'
      ? input
      : input && typeof input === 'object'
        ? input.error || input.message || ''
        : ''

  const cleaned = String(raw || '').trim()
  if (!cleaned) {
    return fallback || statusFallbackMessage(status)
  }

  const lower = cleaned.toLowerCase()
  if (lower.includes('unauthorized') || lower.includes('invalid token') || lower.includes('token expired')) {
    return statusFallbackMessage(401)
  }
  if (lower.includes('forbidden') || lower.includes('permission') || lower.includes('insufficient role') || lower.includes('scope mismatch')) {
    return statusFallbackMessage(403)
  }
  if (lower.includes('not found') || lower.includes('no rows')) {
    return statusFallbackMessage(404)
  }
  if (lower.includes('duplicate') || lower.includes('already exists') || lower.includes('conflict')) {
    return 'Data tersebut sudah ada atau sedang dalam proses lain. Silakan periksa kembali daftar yang tersedia.'
  }
  if (lower.includes('invalid request body') || lower.includes('invalid json')) {
    return 'Format data yang dikirim tidak valid. Mohon muat ulang halaman lalu coba kembali.'
  }
  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('tidak dapat terhubung')) {
    return statusFallbackMessage(0)
  }
  if (lower.includes('segregation of duties') || lower.includes('persetujuan sendiri')) {
    return 'Permintaan ini harus disetujui oleh Admin atau Pemilik Perusahaan yang berbeda.'
  }

  if (TECHNICAL_ERROR_PATTERN.test(cleaned)) {
    return fallback || statusFallbackMessage(status)
  }

  return cleaned
    .replace(/\bterms_version\b/gi, 'ketentuan layanan')
    .replace(/\bsingle_admin_otp\b/gi, 'Verifikasi OTP Admin')
    .replace(/\bdual_approval\b/gi, 'Persetujuan Dua Admin')
    .replace(/\bawaiting_otp\b/gi, 'Menunggu Verifikasi OTP')
    .replace(/\bpending_approval\b/gi, 'Menunggu Persetujuan Admin Lain')
    .replace(/\bar_billing\b/gi, 'Penjualan & Penagihan')
    .replace(/\bap_procurement\b/gi, 'Pembelian & Utang')
    .replace(/\brole_scope\b/gi, 'batas wewenang')
    .replace(/\bmodule_key\b/gi, 'modul')
    .replace(/\s*\(HTTP\s*\d{3}\)\.?/gi, '')
    .trim()
}

export function getModeStatusLabel(status) {
  const key = String(status || '').trim().toLowerCase()
  return MODE_STATUS_LABELS[key] || 'Dalam Proses'
}

export function getApprovalFlowLabel(flow) {
  const key = String(flow || '').trim().toLowerCase()
  return APPROVAL_FLOW_LABELS[key] || 'Persetujuan Admin'
}

export function getConsentActionLabel(action) {
  const key = String(action || '').trim().toLowerCase()
  return CONSENT_ACTION_LABELS[key] || 'Aktivitas Sistem'
}

export function getOperatingModeLabel(mode) {
  const key = String(mode || '').trim().toLowerCase()
  return OPERATING_MODE_LABELS[key] || 'Lean'
}

export function getRoleLabel(role) {
  const key = String(role || '').trim().toLowerCase()
  return ROLE_LABELS[key] || 'Pengguna'
}

export function getRoleScopeLabel(scope) {
  const key = String(scope || '').trim().toLowerCase()
  return ROLE_SCOPE_LABELS[key] || 'Akses Standar'
}

export function getDivisionLabelFriendly(division) {
  const key = String(division || '').trim().toLowerCase()
  return DIVISION_LABELS[key] || String(division || 'Umum').replace(/[_-]+/g, ' ')
}

export function getModuleLabelFriendly(moduleKey) {
  const raw = String(moduleKey || '').trim()
  if (!raw) return 'Modul Keuangan'
  return raw
    .replace(/[_.-]+/g, ' ')
    .replace(/\bar\b/gi, 'Piutang')
    .replace(/\bap\b/gi, 'Utang')
    .replace(/\bgl\b/gi, 'Buku Besar')
    .replace(/\bfpa\b/gi, 'Perencanaan Keuangan')
    .replace(/\bvat\b/gi, 'PPN')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toLocaleUpperCase('id-ID'))
}
