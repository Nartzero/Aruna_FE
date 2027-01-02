/**
 * Sumber kebenaran tunggal untuk RBAC hierarkis & pemetaan menu sesuai A.1.0.0.0.md,
 * diselaraskan dengan guard role/scope/permission di D:\aruna\GDGoC_BE\internal\routes\routes.go.
 */

const ALL_SCOPES = ['sales', 'procurement', 'treasury', 'assets']

export const SCOPE_LABELS = {
  sales: 'Penjualan (AR)',
  procurement: 'Pembelian (AP)',
  treasury: 'Kasir / Treasury',
  assets: 'Aset Tetap',
}

export const OPERATING_MODES = [
  {
    value: 'lean',
    label: 'Lean (UMKM)',
    desc: 'Modul inti, approval sederhana, aturan AI kustom & BYOK nonaktif.',
  },
  {
    value: 'growth',
    label: 'Growth (Menengah)',
    desc: 'Sub-ledger terpisah, delegasi role divisi, aturan AI dasar & BYOK.',
  },
  {
    value: 'enterprise',
    label: 'Enterprise (Besar)',
    desc: '12 divisi aktif, Dual Approval ketat, AI Tracer penuh & Exec Dashboard.',
  },
]

export const ENTERPRISE_DIVISIONS = [
  { value: 'corpsec_legal', label: 'CorpSec & Legal' },
  { value: 'fpa_strategy', label: 'FP&A / Strategy' },
  { value: 'treasury', label: 'Treasury & Cash' },
  { value: 'ar_billing', label: 'Sales, Billing & AR' },
  { value: 'ap_procurement', label: 'Procurement & AP' },
  { value: 'warehouse_inventory', label: 'Warehouse & Inventory' },
  { value: 'operations_assets', label: 'Operations & Assets' },
  { value: 'hr_payroll', label: 'HR & Payroll' },
  { value: 'tax', label: 'Tax' },
  { value: 'accounting_gl', label: 'Accounting / GL' },
  { value: 'internal_control', label: 'Internal Control' },
  { value: 'internal_audit', label: 'Internal Audit' },
]

export const OPERATIONAL_GROUPS = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'opening_balance', label: 'Kelompok 1 · Saldo Awal' },
  { id: 'period_audit', label: 'Kelompok 2 · Audit Transaksi' },
  { id: 'final_audit', label: 'Kelompok 3 · Audit Hasil Akhir' },
  { id: 'admin', label: 'Administrasi & Pengaturan' },
]

/**
 * Daftar menu lengkap sesuai D:\aruna\GDGoC_BE\doc\A.1.0.0.0.md.
 * Setiap item memiliki `tab` (komponen yang dirender) dan opsional `enterpriseSubTab`.
 */
export const NAV_ITEMS = [
  // Workspace umum
  {
    id: 'tasks',
    group: 'workspace',
    label: 'Tugas',
    tab: 'tasks',
    title: 'Manajemen & Daftar Tugas',
    sub: 'Pembagian tugas, pemantauan progres, dan persetujuan hasil.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'profile',
    group: 'workspace',
    label: 'Profil',
    tab: 'profile',
    title: 'Profil Akun',
    sub: 'Kelola nama, foto profil, dan kata sandi.',
    modes: ['lean', 'growth', 'enterprise'],
  },

  // Kelompok 1 — Saldo Awal (opening_balance)
  {
    id: 'opening_balance',
    group: 'opening_balance',
    label: 'Roll-Forward & Saldo Awal',
    tab: 'enterprise',
    enterpriseSubTab: 'close',
    title: 'Saldo Awal & Roll-Forward',
    sub: 'Roll-forward saldo akhir terkunci ke periode berikutnya dan kesiapan divisi.',
    modes: ['growth', 'enterprise'],
  },

  // Kelompok 2 — Audit Transaksi per Periode (period_audit)
  {
    id: 'journals',
    group: 'period_audit',
    label: 'Jurnal & Dual-Approval',
    tab: 'journals',
    title: 'Jurnal & Dual-Approval',
    sub: 'Buku besar double-entry, pengajuan review, dan persetujuan berjenjang.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'subledger',
    group: 'period_audit',
    label: 'Sub-Ledger AR/AP & Aset',
    tab: 'subledger',
    title: 'Sub-Ledger AR/AP & Aset',
    sub: 'Dokumen tagihan, pembayaran, pihak, dan aset tetap terpisah dari jurnal manual.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'coa_periods',
    group: 'period_audit',
    label: 'COA & Periode',
    tab: 'coa_periods',
    title: 'Bagan Akun (COA) & Periode Fiskal',
    sub: 'Kelola daftar akun buku besar (COA) dan periode fiskal aktif.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'cashflow',
    group: 'period_audit',
    label: 'Cashflow Kuartalan',
    tab: 'cashflow',
    title: 'Cashflow Kuartalan',
    sub: 'Ringkasan kas kuartalan deterministik dan proyeksi 90 hari.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'audit',
    group: 'period_audit',
    label: 'Audit AI & Chat',
    tab: 'audit',
    title: 'Audit AI & Chat',
    sub: 'Audit anomali transaksi grounded dan asisten tanya-jawab read-only.',
    modes: ['lean', 'growth', 'enterprise'],
  },

  // Kelompok 3 — Audit Hasil Akhir (final_audit)
  {
    id: 'ai_tracer',
    group: 'final_audit',
    label: 'AI Tracer & Temuan',
    tab: 'enterprise',
    enterpriseSubTab: 'tracer',
    title: 'AI Financial Tracer & Aturan',
    sub: 'Pelacakan end-to-end berbasis state_hash, review temuan SoD, dan aturan divisi.',
    modes: ['growth', 'enterprise'],
  },
  {
    id: 'executive',
    group: 'final_audit',
    label: 'Executive Dashboard',
    tab: 'enterprise',
    enterpriseSubTab: 'executive',
    title: 'Executive Dashboard (LOCKED)',
    sub: '6 chart finansial eksekutif dari snapshot periode yang sudah terkunci.',
    modes: ['enterprise'],
  },

  // Administrasi & Pengaturan
  {
    id: 'rbac_requests',
    group: 'admin',
    label: 'Delegasi RBAC',
    tab: 'enterprise',
    enterpriseSubTab: 'rbac',
    title: 'Delegasi Akses Divisi',
    sub: 'Pengajuan perubahan peran divisi yang menunggu persetujuan selama 7 hari.',
    modes: ['growth', 'enterprise'],
  },
  {
    id: 'members',
    group: 'admin',
    label: 'Manajemen Anggota',
    tab: 'members',
    title: 'Manajemen Anggota',
    sub: 'Setujui anggota baru, atur peran dasar (global), permintaan ubah nama, dan cabut akses.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'operating_mode',
    group: 'admin',
    label: 'Mode Operasi',
    tab: 'enterprise',
    enterpriseSubTab: 'mode',
    title: 'Mode Operasi Perusahaan',
    sub: 'Soft-switch antara Lean, Growth, dan Enterprise untuk periode OPEN.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'mode_approvals',
    group: 'admin',
    label: 'Persetujuan Mode',
    tab: 'mode_approvals',
    title: 'Persetujuan Perubahan Mode',
    sub: 'Konfirmasi perubahan mode operasi melalui Verifikasi OTP Admin atau Persetujuan Dua Admin.',
    modes: ['lean', 'growth', 'enterprise'],
  },
  {
    id: 'settings',
    group: 'admin',
    label: 'Pengaturan AI (BYOK)',
    tab: 'settings',
    title: 'Pengaturan AI & BYOK (Admin)',
    sub: 'Konfigurasi API Key Gemini dan aturan AI kustom sesuai mode operasi.',
    modes: ['growth', 'enterprise'],
  },
]

function isDelegationExpired(session) {
  const expiresAt = session?.member?.expires_at || session?.member?.delegation_expires_at
  if (!expiresAt) return false
  const ms = Date.parse(expiresAt)
  return Number.isFinite(ms) && ms <= Date.now()
}

function getActivePermissions(session) {
  if (isDelegationExpired(session)) return []
  return Array.isArray(session?.member?.permissions) ? session.member.permissions : []
}

export function getMemberStatus(session) {
  if (!session) return 'pending'
  const rawStatus = String(session.member?.status || '').trim().toLowerCase()
  if (rawStatus === 'revoked' || rawStatus === 'inactive') return rawStatus
  if (session.member?.status) return session.member.status
  if (session.backendStatus === 'pending') return 'pending'
  if (session.backendStatus === 'verified') return 'active'
  return 'pending'
}

const COMPANY_MODE_STORAGE_KEY = 'aruna_company_operating_modes'

export function getSavedCompanyMode(companyId) {
  if (!companyId || typeof window === 'undefined') return ''
  try {
    const raw = window.localStorage.getItem(COMPANY_MODE_STORAGE_KEY)
    const map = raw ? JSON.parse(raw) : {}
    const mode = String(map?.[companyId] || '').trim().toLowerCase()
    return mode === 'lean' || mode === 'growth' || mode === 'enterprise' ? mode : ''
  } catch {
    return ''
  }
}

export function saveCompanyMode(companyId, mode) {
  if (!companyId || typeof window === 'undefined') return
  const normalized = String(mode || '').trim().toLowerCase()
  if (normalized !== 'lean' && normalized !== 'growth' && normalized !== 'enterprise') {
    return
  }
  try {
    const raw = window.localStorage.getItem(COMPANY_MODE_STORAGE_KEY)
    const map = raw ? JSON.parse(raw) : {}
    map[companyId] = normalized
    window.localStorage.setItem(COMPANY_MODE_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Abaikan error storage browser
  }
}

export function getOperatingMode(session, overrideMode = '') {
  const companyId = session?.companyId || session?.member?.company_id || ''
  const candidate = String(
    overrideMode ||
      session?.member?.operating_mode ||
      session?.operatingMode ||
      getSavedCompanyMode(companyId) ||
      'lean',
  )
    .trim()
    .toLowerCase()
  if (candidate === 'growth' || candidate === 'enterprise' || candidate === 'lean') {
    return candidate
  }
  return 'lean'
}

export function getRoleScope(session) {
  const scope = String(session?.member?.role_scope || '').trim().toLowerCase()
  if (scope) return scope
  const role = getEffectiveRole(session)
  if (role === 'admin') return 'owner'
  if (role === 'supervisor') return 'division_admin'
  if (role === 'executive') return 'executive'
  if (role === 'staff') return 'maker'
  return 'pending'
}

export function getUserDivision(session) {
  return String(session?.member?.division || '').trim().toLowerCase()
}

export function getUserGroup(session) {
  return String(session?.member?.group || '').trim().toLowerCase()
}

export function getEffectiveRole(session) {
  const status = getMemberStatus(session)
  if (status !== 'active') return 'pending'
  const rawRole = String(session?.member?.role || session?.profile?.role || '').toLowerCase()
  if (
    rawRole === 'admin' ||
    rawRole === 'supervisor' ||
    rawRole === 'staff' ||
    rawRole === 'executive'
  ) {
    return rawRole
  }
  const roleScope = String(session?.member?.role_scope || '').toLowerCase()
  if (roleScope === 'owner' || roleScope === 'main_admin') return 'admin'
  if (roleScope === 'division_admin' || roleScope === 'checker') return 'supervisor'
  if (roleScope === 'executive') return 'executive'
  if (roleScope === 'maker' || roleScope === 'viewer') return 'staff'
  return session?.accessType === 'operator' ? 'admin' : 'pending'
}

export function hasPermission(session, permission) {
  const role = getEffectiveRole(session)
  if (role === 'pending') return false
  if (role === 'executive') {
    return permission === 'executive:view' || permission === 'executive_snapshots:view'
  }
  if (role === 'admin') return true
  const perms = session?.member?.permissions
  if (Array.isArray(perms) && perms.includes(permission)) return true
  return false
}

function normalizeScopes(scopes) {
  if (!Array.isArray(scopes)) return []
  return scopes
    .map((s) => String(s ?? '').trim().toLowerCase())
    .filter((s) => ALL_SCOPES.includes(s))
}

export function getEffectiveScopes(session) {
  const role = getEffectiveRole(session)
  if (role === 'admin') return ALL_SCOPES
  if (role === 'supervisor') {
    if (isDelegationExpired(session)) return []
    const raw = normalizeScopes(session?.member?.scopes)
    return raw.length > 0 ? raw : ALL_SCOPES
  }
  if (role === 'staff') {
    return normalizeScopes(session?.member?.scopes)
  }
  return []
}

export function hasScope(session, scope) {
  const role = getEffectiveRole(session)
  const target = String(scope ?? '').trim().toLowerCase()
  if (role === 'admin') return true
  if (role === 'supervisor') {
    if (isDelegationExpired(session)) return false
    return getEffectiveScopes(session).includes(target)
  }
  if (role !== 'staff') return false
  return getEffectiveScopes(session).includes(target)
}

export function getRoleDisplayLabel(session) {
  const role = getEffectiveRole(session)
  const roleScope = getRoleScope(session)
  const division = getUserDivision(session)
  if (role === 'pending') return 'Menunggu Persetujuan'
  if (role === 'admin') return roleScope === 'main_admin' ? 'Main Admin' : 'Owner / Admin'
  if (role === 'executive') return 'Executive (RO)'
  if (role === 'supervisor') {
    return division ? `Division Admin · ${division}` : 'Supervisor'
  }
  const scopes = getEffectiveScopes(session)
  if (scopes.length === 0) return division ? `Staff · ${division}` : 'Staff (Tanpa Scope)'
  if (scopes.length === 1) return `Staff · ${SCOPE_LABELS[scopes[0]]}`
  return `Staff (${scopes.length} Scope)`
}

export function getRolePillClass(session) {
  const role = getEffectiveRole(session)
  if (role === 'admin') return 'role-pill-operator'
  if (role === 'supervisor') return 'role-pill-supervisor'
  if (role === 'executive') return 'role-pill-supervisor'
  if (role === 'staff') return 'role-pill-user'
  return 'role-pill-pending'
}

export const SUBLEDGER_TAB_SCOPES = {
  documents: ['sales', 'procurement'],
  payments: ['treasury'],
  parties: ['sales', 'procurement'],
  assets: ['assets'],
}

/**
 * Mengembalikan daftar sub-tab Sub-Ledger yang boleh diakses beserta izin tulisnya.
 * - Admin / Owner: seluruh 4 tab, canWrite = true.
 * - Supervisor: seluruh 4 tab (sesuai kontrak approval & koreksi), canWrite = !expired && !viewer.
 * - Staff: hanya tab sesuai scope operasional (sales, procurement, treasury, assets).
 *   Tab Pihak (Parties) tetap terlihat RO bagi Staff treasury/assets untuk kebutuhan lookup.
 */
/**
 * Menentukan apakah `role_scope: "viewer"` merupakan delegasi RBAC ketat eksplisit
 * (memiliki `role_id` atau `permissions`), bukan default legacy pada akun Staff
 * dengan `scopes` operasional seperti `["sales"]`.
 */
export function isStrictViewerDelegation(session) {
  if (getRoleScope(session) !== 'viewer') return false
  const member = session?.member
  const hasRoleId = Boolean(String(member?.role_id || '').trim())
  const hasPerms = Array.isArray(member?.permissions) && member.permissions.length > 0
  return hasRoleId || hasPerms
}

export function needsMakerUpgrade(session) {
  return isStrictViewerDelegation(session)
}

export function getAccessibleSubledgerTabs(session) {
  const role = getEffectiveRole(session)
  if (role === 'pending' || role === 'executive') return []

  if (role === 'admin') {
    return [
      { id: 'documents', label: 'Dokumen AR/AP', canWrite: true, canCreate: true },
      { id: 'payments', label: 'Pembayaran', canWrite: true, canCreate: true },
      { id: 'parties', label: 'Pihak (Parties)', canWrite: true, canCreate: true },
      { id: 'assets', label: 'Aset Tetap', canWrite: true, canCreate: true },
    ]
  }

  if (role === 'supervisor') {
    const expired = isDelegationExpired(session)
    const isViewer = isStrictViewerDelegation(session)
    const isInactive = getMemberStatus(session) !== 'active'
    const canSupervisorWrite = !expired && !isViewer && !isInactive
    return [
      { id: 'documents', label: 'Dokumen AR/AP', canWrite: canSupervisorWrite, canCreate: canSupervisorWrite },
      { id: 'payments', label: 'Pembayaran', canWrite: canSupervisorWrite, canCreate: canSupervisorWrite },
      { id: 'parties', label: 'Pihak (Parties)', canWrite: canSupervisorWrite, canCreate: canSupervisorWrite },
      { id: 'assets', label: 'Aset Tetap', canWrite: canSupervisorWrite, canCreate: canSupervisorWrite },
    ]
  }

  // Staff: disesuaikan dengan scopes operasional awal atau division/permissions v2.0
  // (baik mode lean, growth, maupun enterprise).
  const scopes = getEffectiveScopes(session)
  const division = getUserDivision(session)
  const perms = getActivePermissions(session)
  const tabs = []
  const canSales =
    scopes.includes('sales') ||
    division === 'ar_billing' ||
    perms.some((p) => p.startsWith('ar_billing:'))
  const canProc =
    scopes.includes('procurement') ||
    division === 'ap_procurement' ||
    perms.some((p) => p.startsWith('ap_procurement:'))
  const canTreasury =
    scopes.includes('treasury') ||
    division === 'treasury' ||
    perms.some((p) => p.startsWith('treasury:'))
  const canAssets =
    scopes.includes('assets') ||
    division === 'operations_assets' ||
    perms.some((p) => p.startsWith('operations_assets:'))
  const expired = isDelegationExpired(session)
  const isViewer = isStrictViewerDelegation(session)
  const isInactive = getMemberStatus(session) !== 'active'
  const canStaffWrite = !expired && !isViewer && !isInactive
  const hasAnyOperationalScope = canSales || canProc || canTreasury || canAssets

  if (canSales || canProc) {
    tabs.push({ id: 'documents', label: 'Dokumen AR/AP', canWrite: canStaffWrite, canCreate: canStaffWrite })
  }
  if (canTreasury) {
    tabs.push({ id: 'payments', label: 'Pembayaran', canWrite: canStaffWrite, canCreate: canStaffWrite })
  }
  if (hasAnyOperationalScope) {
    const canWriteParties = canStaffWrite && (canSales || canProc)
    tabs.push({ id: 'parties', label: 'Pihak (Parties)', canWrite: canWriteParties, canCreate: canWriteParties })
  }
  if (canAssets) {
    tabs.push({ id: 'assets', label: 'Aset Tetap', canWrite: canStaffWrite, canCreate: canStaffWrite })
  }
  return tabs
}

export function canWriteSubledgerTab(session, tabId) {
  const tab = getAccessibleSubledgerTabs(session).find((t) => t.id === tabId)
  return Boolean(tab?.canWrite)
}

export function getAllowedDocTypes(session) {
  const role = getEffectiveRole(session)
  if (role === 'admin' || role === 'supervisor') {
    return [
      { value: 'sales_invoice', label: 'Sales Invoice (AR)' },
      { value: 'purchase_bill', label: 'Purchase Bill (AP)' },
      { value: 'credit_note', label: 'Credit Note (AR)' },
      { value: 'debit_note', label: 'Debit Note (AP)' },
    ]
  }
  if (role !== 'staff') return []
  const scopes = getEffectiveScopes(session)
  const division = getUserDivision(session)
  const options = []
  if (scopes.includes('sales') || division === 'ar_billing') {
    options.push(
      { value: 'sales_invoice', label: 'Sales Invoice (AR)' },
      { value: 'credit_note', label: 'Credit Note (AR)' },
    )
  }
  if (scopes.includes('procurement') || division === 'ap_procurement') {
    options.push(
      { value: 'purchase_bill', label: 'Purchase Bill (AP)' },
      { value: 'debit_note', label: 'Debit Note (AP)' },
    )
  }
  return options
}

export function getJournalPermissions(session) {
  const role = getEffectiveRole(session)
  const roleScope = getRoleScope(session)
  const expired = isDelegationExpired(session)
  const isInactive = getMemberStatus(session) !== 'active'
  const isViewer = !expired && isStrictViewerDelegation(session)
  const isChecker = !expired && roleScope === 'checker'
  const activeStaff = role === 'staff' && !isInactive && !expired && !isViewer && !isChecker
  const activeSupervisor = role === 'supervisor' && !isInactive && !expired && !isViewer
  return {
    canView: role === 'admin' || role === 'supervisor' || role === 'staff',
    canCreate: role === 'admin' || activeSupervisor || activeStaff,
    canSubmit: role === 'admin' || activeSupervisor || activeStaff,
    canApprove: role === 'admin' || role === 'supervisor' || isChecker,
    canProposeChange: activeSupervisor,
    canReviewChangeRequests: role === 'admin',
    canDeleteDirect: role === 'admin',
    canDeleteDraft: role === 'admin' || activeSupervisor || activeStaff,
    canReverse: role === 'admin',
  }
}

export function isPendingAdminApprovalStatus(status) {
  return String(status || '').trim().toUpperCase() === 'PENDING_ADMIN_APPROVAL'
}

export const WORKFLOW_STATUS_LABELS = {
  draft: 'Draft',
  pending_supervisor_review: 'Menunggu ACC Supervisor',
  pending_supervisor_approval: 'Menunggu ACC Supervisor',
  needs_revision: 'Perlu Revisi',
  pending_admin_approval: 'Menunggu ACC Admin',
  approved_posted: 'Disetujui & Posted',
  rejected: 'Ditolak',
}

export const WORKFLOW_STATUS_BADGE_CLASS = {
  draft: 'badge-info',
  pending_supervisor_review: 'badge-warning',
  pending_supervisor_approval: 'badge-warning',
  needs_revision: 'badge-error',
  pending_admin_approval: 'badge-warning',
  approved_posted: 'badge-success',
  rejected: 'badge-error',
}

/**
 * Hanya record berstatus approved_posted (atau legacy posted) yang boleh masuk
 * ke dashboard utama, KPI, saldo, dan laporan resmi.
 */
export function filterApprovedPosted(items) {
  if (!Array.isArray(items)) return []
  return items.filter((item) => {
    const wf = String(item?.workflow_status || item?.status || '').trim().toLowerCase()
    return wf === 'approved_posted' || wf === 'posted'
  })
}

export function isPendingSupervisorWorkflow(status) {
  const s = String(status || '').trim().toLowerCase()
  return s === 'pending_supervisor_review' || s === 'pending_supervisor_approval' || s === 'pending_review'
}

export function normalizeWorkflowStatus(row) {
  const raw = String(row?.workflow_status || '').trim().toLowerCase()
  if (Object.prototype.hasOwnProperty.call(WORKFLOW_STATUS_LABELS, raw)) {
    return raw
  }
  return 'draft'
}

/**
 * Menentukan aksi workflow yang diizinkan pada sebuah baris Sub-Ledger (4 tab)
 * berdasarkan peran efektif, status workflow, dan kepemilikan (SoD).
 */
export function getSubledgerWorkflowActions(session, row, { tabCanWrite = true } = {}) {
  const role = getEffectiveRole(session)
  const userCode = String(session?.member?.user_code || session?.userCode || '').trim()
  const status = normalizeWorkflowStatus(row)
  const createdBy = String(row?.created_by_code || '').trim()
  const isOwner = !createdBy || !userCode || createdBy === userCode
  const isSelfMaker = Boolean(createdBy && userCode && createdBy === userCode)

  if (!tabCanWrite) {
    return {
      status,
      canEdit: false,
      canSubmitToSupervisor: false,
      canRequestRevision: false,
      canSubmitToAdmin: false,
      canApprovePost: false,
      canReject: false,
      canDeleteDraft: false,
      canViewRevisions: role === 'admin' || role === 'supervisor' || role === 'staff',
      isSelfMaker,
    }
  }

  const pendingSup = isPendingSupervisorWorkflow(status)
  const canEdit =
    (role === 'staff' && isOwner && (status === 'draft' || status === 'needs_revision')) ||
    (role === 'supervisor' &&
      (status === 'draft' || pendingSup || status === 'needs_revision')) ||
    (role === 'admin' && status !== 'approved_posted' && status !== 'rejected')

  const canSubmitToSupervisor =
    (role === 'staff' && isOwner && (status === 'draft' || status === 'needs_revision')) ||
    ((role === 'supervisor' || role === 'admin') &&
      (status === 'draft' || status === 'needs_revision'))

  const canRequestRevision =
    (role === 'supervisor' && pendingSup) ||
    (role === 'admin' && status === 'pending_admin_approval')

  const canSubmitToAdmin =
    role === 'supervisor' && pendingSup && !isSelfMaker

  const canApprovePost =
    role === 'admin' && status === 'pending_admin_approval' && !isSelfMaker

  const canReject = role === 'admin' && status === 'pending_admin_approval'

  const canDeleteDraft =
    (role === 'staff' && isOwner && (status === 'draft' || status === 'needs_revision')) ||
    (role === 'admin' && status !== 'approved_posted')

  return {
    status,
    canEdit,
    canSubmitToSupervisor,
    canRequestRevision,
    canSubmitToAdmin,
    canApprovePost,
    canReject,
    canDeleteDraft,
    canViewRevisions: role === 'admin' || role === 'supervisor' || role === 'staff',
    isSelfMaker,
  }
}

export function canAccessNavItem(session, itemId, overrideMode = '') {
  const role = getEffectiveRole(session)
  const roleScope = getRoleScope(session)
  const mode = getOperatingMode(session, overrideMode)
  const item = NAV_ITEMS.find((n) => n.id === itemId)
  if (!item) return false
  if (Array.isArray(item.modes) && !item.modes.includes(mode)) return false

  switch (itemId) {
    case 'profile':
      return role !== 'pending'
    case 'tasks':
      return role === 'admin' || role === 'supervisor' || role === 'staff'
    case 'opening_balance':
      return role === 'admin' || role === 'supervisor'
    case 'journals':
      return role === 'admin' || role === 'supervisor' || role === 'staff'
    case 'coa_periods':
      return role === 'admin' || role === 'supervisor' || role === 'staff'
    case 'subledger':
      return getAccessibleSubledgerTabs(session).length > 0
    case 'cashflow':
    case 'audit':
      return role === 'admin' || role === 'supervisor'
    case 'ai_tracer':
      return role === 'admin' || role === 'supervisor' || hasPermission(session, 'internal_audit:view')
    case 'executive':
      return (
        role === 'admin' ||
        role === 'supervisor' ||
        role === 'executive' ||
        hasPermission(session, 'executive:view')
      )
    case 'rbac_requests':
      return (
        role === 'admin' ||
        role === 'supervisor' ||
        roleScope === 'division_admin'
      )
    case 'members':
    case 'operating_mode':
    case 'mode_approvals':
    case 'settings':
      return role === 'admin'
    default:
      return false
  }
}

export function canAccessTab(session, tabId, overrideMode = '') {
  const role = getEffectiveRole(session)
  if (role === 'pending') return false
  if (tabId === 'enterprise') {
    return (
      canAccessNavItem(session, 'opening_balance', overrideMode) ||
      canAccessNavItem(session, 'ai_tracer', overrideMode) ||
      canAccessNavItem(session, 'executive', overrideMode) ||
      canAccessNavItem(session, 'rbac_requests', overrideMode) ||
      canAccessNavItem(session, 'operating_mode', overrideMode)
    )
  }
  return canAccessNavItem(session, tabId, overrideMode)
}

export function getVisibleNavGroups(session, overrideMode = '') {
  return OPERATIONAL_GROUPS.map((group) => ({
    ...group,
    items: NAV_ITEMS.filter(
      (item) => item.group === group.id && canAccessNavItem(session, item.id, overrideMode),
    ),
  })).filter((g) => g.items.length > 0)
}
