import { displayLabel } from '../../utils/displayLabel'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  approveRBACRequest,
  getAITraceRules,
  getExecutiveDashboard,
  listAIFindings,
  listMembers,
  listPeriodChecklists,
  listRBACRequests,
  rejectRBACRequest,
  reviewAIFinding,
  rollForwardPeriod,
  runAITrace,
  submitRBACRequest,
  switchOperatingMode,
  updateAITraceRules,
  updatePeriodChecklist,
} from '../../services/apiService'
import { formatPeriodOptions, useLookupOptions } from '../../hooks/useLookupOptions'
import {
  formatDateID,
  formatDecimalString,
  shortHash,
} from '../../utils/money'
import {
  ENTERPRISE_DIVISIONS,
  OPERATING_MODES,
  getEffectiveRole,
} from '../../utils/rbac'
import SearchableSelect from '../common/SearchableSelect'

const CHECKLIST_STATUSES = ['PENDING', 'IN_PROGRESS', 'READY', 'VERIFIED', 'BLOCKED']

const DIVISION_MODULES = {
  corpsec_legal: [
    { key: 'legal_compliance', label: 'Kepatuhan & Legal' },
    { key: 'corporate_secretarial', label: 'Kesekretariatan Perusahaan' },
  ],
  fpa_strategy: [
    { key: 'budget_variance', label: 'Anggaran & Varians (FP&A)' },
    { key: 'financial_forecast', label: 'Proyeksi Keuangan' },
  ],
  treasury: [
    { key: 'cash_bank', label: 'Kas & Bank' },
    { key: 'bank_reconciliation', label: 'Rekonsiliasi Bank' },
    { key: 'cash_forecast', label: 'Proyeksi Arus Kas' },
  ],
  ar_billing: [
    { key: 'accounts_receivable', label: 'Piutang Usaha (AR)' },
    { key: 'sales_billing', label: 'Penagihan & Faktur Penjualan' },
    { key: 'ar_aging', label: 'Umur Piutang (AR Aging)' },
  ],
  ap_procurement: [
    { key: 'accounts_payable', label: 'Utang Usaha (AP)' },
    { key: 'purchase_bills', label: 'Tagihan Pemasok & Pembelian' },
    { key: 'three_way_match', label: 'Pencocokan 3 Arah (PO-GRN-Invoice)' },
  ],
  warehouse_inventory: [
    { key: 'inventory_valuation', label: 'Persediaan & Valuasi Stok' },
    { key: 'stock_opname', label: 'Stock Opname & Gudang' },
  ],
  operations_assets: [
    { key: 'fixed_assets', label: 'Aset Tetap' },
    { key: 'depreciation_schedule', label: 'Jadwal Penyusutan Aset' },
  ],
  hr_payroll: [
    { key: 'payroll_posting', label: 'Penggajian (Payroll)' },
    { key: 'employee_accrual', label: 'Akrual Karyawan & Tunjangan' },
  ],
  tax: [
    { key: 'tax_reconciliation', label: 'Rekonsiliasi Pajak' },
    { key: 'vat_withholding', label: 'PPN & PPh' },
  ],
  accounting_gl: [
    { key: 'general_ledger', label: 'Buku Besar (GL)' },
    { key: 'trial_balance', label: 'Neraca Saldo (Trial Balance)' },
    { key: 'journal_adjustments', label: 'Jurnal Penyesuaian' },
  ],
  internal_control: [
    { key: 'sod_review', label: 'Tinjauan Segregation of Duties (SoD)' },
    { key: 'control_testing', label: 'Pengujian Kontrol Internal' },
  ],
  internal_audit: [
    { key: 'audit_trail', label: 'Jejak Audit (Audit Trail)' },
    { key: 'ai_findings_review', label: 'Tinjauan Temuan AI' },
  ],
}

function getModulesForDivision(division) {
  const mods = DIVISION_MODULES[division]
  if (Array.isArray(mods) && mods.length > 0) return mods
  return [{ key: 'general_ledger', label: 'Buku Besar (GL)' }]
}

function getDefaultModuleKey(division) {
  return getModulesForDivision(division)[0].key
}

function getModuleFriendlyLabel(moduleKey, division = '') {
  const key = String(moduleKey || '').trim()
  if (!key) return '—'
  if (division && Array.isArray(DIVISION_MODULES[division])) {
    const found = DIVISION_MODULES[division].find((m) => m.key === key)
    if (found) return found.label
  }
  for (const mods of Object.values(DIVISION_MODULES)) {
    const found = mods.find((m) => m.key === key)
    if (found) return found.label
  }
  return displayLabel(key)
}

const PERMISSION_ACTION_LABELS = {
  view: 'Lihat',
  create: 'Buat Draf',
  update: 'Ubah Draf',
  approve: 'Setujui',
  export: 'Ekspor',
}

const PERMISSION_ACTIONS = [
  { id: 'view', label: 'Lihat', desc: 'Akses baca data divisi' },
  { id: 'create', label: 'Buat Draf', desc: 'Input draft / transaksi baru' },
  { id: 'update', label: 'Ubah Draf', desc: 'Perbarui draft yang belum terkunci' },
  { id: 'approve', label: 'Setujui', desc: 'Review & approval (khusus checker)' },
  { id: 'export', label: 'Ekspor', desc: 'Ekspor laporan divisi' },
]

function getDivisionLabel(division) {
  const match = ENTERPRISE_DIVISIONS.find((d) => d.value === division)
  return match ? match.label : displayLabel(division)
}

function formatPermissionLabel(permission, { showTechnical = false, includeDivision = false } = {}) {
  const raw = String(permission || '').trim()
  if (!raw) return '—'
  if (showTechnical) return raw
  const colonIdx = raw.indexOf(':')
  if (colonIdx === -1) {
    return PERMISSION_ACTION_LABELS[raw.toLowerCase()] || displayLabel(raw)
  }
  const divPart = raw.slice(0, colonIdx).trim()
  const actionPart = raw.slice(colonIdx + 1).trim().toLowerCase()
  const actionLabel = PERMISSION_ACTION_LABELS[actionPart] || displayLabel(actionPart)
  if (includeDivision && divPart) {
    return `${getDivisionLabel(divPart)} · ${actionLabel}`
  }
  return actionLabel
}

function createRuleQuestionnaireDraft(rule, fallbackDivision = 'ar_billing') {
  const rj = rule?.rules_json && typeof rule.rules_json === 'object' ? rule.rules_json : {}
  return {
    division: rule?.division || fallbackDivision,
    cutoff_day_threshold:
      rj.cutoff_day_threshold !== undefined && rj.cutoff_day_threshold !== null
        ? String(rj.cutoff_day_threshold)
        : '2',
    anomaly_variance_bps_threshold:
      rj.anomaly_variance_bps_threshold !== undefined && rj.anomaly_variance_bps_threshold !== null
        ? String(rj.anomaly_variance_bps_threshold)
        : '1500',
    duplicate_invoice_checking:
      rj.duplicate_invoice_checking !== undefined && rj.duplicate_invoice_checking !== null
        ? Boolean(rj.duplicate_invoice_checking)
        : true,
    reconciliation_tolerance:
      rj.reconciliation_tolerance !== undefined && rj.reconciliation_tolerance !== null
        ? String(rj.reconciliation_tolerance)
        : '0.00',
    sod_risk_weight:
      rj.sod_risk_weight !== undefined && rj.sod_risk_weight !== null
        ? String(rj.sod_risk_weight)
        : '100',
    change_reason: '',
    prepared_at: new Date().toISOString(),
  }
}

function buildRuleJsonFromQuestionnaire(existingRulesJson, draft, actorLabel = '') {
  const base =
    existingRulesJson && typeof existingRulesJson === 'object' ? { ...existingRulesJson } : {}
  const cutoffNum = Number(draft.cutoff_day_threshold)
  const varianceNum = Number(draft.anomaly_variance_bps_threshold)
  const sodNum = Number(draft.sod_risk_weight)
  const reconRaw = String(draft.reconciliation_tolerance ?? '').trim()

  return {
    ...base,
    division: draft.division,
    cutoff_day_threshold: Number.isFinite(cutoffNum)
      ? Math.max(0, Math.min(30, Math.round(cutoffNum)))
      : 2,
    anomaly_variance_bps_threshold: Number.isFinite(varianceNum)
      ? Math.max(0, Math.min(10000, Math.round(varianceNum)))
      : 1500,
    duplicate_invoice_checking: Boolean(draft.duplicate_invoice_checking),
    reconciliation_tolerance: reconRaw || '0.00',
    sod_risk_weight: Number.isFinite(sodNum) ? Math.max(0, Math.round(sodNum)) : 100,
    audit_questionnaire: {
      reason: String(draft.change_reason || '').trim(),
      source: 'kuesioner_aturan_ai',
      confirmed_at: draft.prepared_at || new Date().toISOString(),
      confirmed_by: actorLabel || 'admin',
    },
  }
}

function getPresetPermissions(division, roleScope) {
  const div = String(division || '').trim()
  if (!div) return []
  if (roleScope === 'maker') return [`${div}:view`, `${div}:create`, `${div}:update`]
  if (roleScope === 'checker') return [`${div}:view`, `${div}:approve`]
  return [`${div}:view`]
}

function isActionAllowedForRole(actionId, roleScope) {
  if (roleScope === 'maker') return actionId !== 'approve'
  if (roleScope === 'checker') return actionId !== 'create' && actionId !== 'update'
  return actionId === 'view' || actionId === 'export'
}

function getRuleSummaryBadges(rulesJson = {}) {
  if (!rulesJson || typeof rulesJson !== 'object') return []
  const badges = []
  if (rulesJson.cutoff_day_threshold !== undefined && rulesJson.cutoff_day_threshold !== null) {
    badges.push({
      key: 'cutoff',
      label: `Cut-off: ${rulesJson.cutoff_day_threshold} hari`,
      tone: 'badge-info',
    })
  }
  if (
    rulesJson.anomaly_variance_bps_threshold !== undefined &&
    rulesJson.anomaly_variance_bps_threshold !== null
  ) {
    const bps = Number(rulesJson.anomaly_variance_bps_threshold)
    const pct = Number.isFinite(bps) ? `${(bps / 100).toFixed(2)}%` : String(rulesJson.anomaly_variance_bps_threshold)
    badges.push({
      key: 'variance',
      label: `Anomali: ${pct} (${bps} bps)`,
      tone: 'badge-warning',
    })
  }
  if (rulesJson.duplicate_invoice_checking !== undefined && rulesJson.duplicate_invoice_checking !== null) {
    const enabled = Boolean(rulesJson.duplicate_invoice_checking)
    badges.push({
      key: 'dup',
      label: `Cek Duplikat: ${enabled ? 'Aktif' : 'Nonaktif'}`,
      tone: enabled ? 'badge-success' : 'badge-error',
    })
  }
  if (rulesJson.reconciliation_tolerance !== undefined && rulesJson.reconciliation_tolerance !== null) {
    badges.push({
      key: 'recon',
      label: `Toleransi Rekonsiliasi: ${rulesJson.reconciliation_tolerance}`,
      tone: 'badge-info',
    })
  }
  if (rulesJson.sod_risk_weight !== undefined && rulesJson.sod_risk_weight !== null) {
    badges.push({
      key: 'sod',
      label: `Bobot SoD: ${rulesJson.sod_risk_weight}`,
      tone: 'badge-warning',
    })
  }
  return badges
}

const RBAC_STATUS_BADGE = {
  PENDING_APPROVAL: 'badge-warning',
  APPROVED: 'badge-success',
  REJECTED: 'badge-error',
  EXPIRED: 'badge-info',
}

const FINDING_STATUS_BADGE = {
  AI_SUGGESTED: 'badge-info',
  APPROVED: 'badge-success',
  NEEDS_REVISION: 'badge-warning',
  REJECTED: 'badge-error',
  STALE: 'badge-warning',
}

const CHECKLIST_STATUS_BADGE = {
  PENDING: 'badge-info',
  IN_PROGRESS: 'badge-warning',
  READY: 'badge-success',
  VERIFIED: 'badge-success',
  BLOCKED: 'badge-error',
}

function bpsToPercent(bps) {
  if (bps === null || bps === undefined) return 'N/A'
  return `${(Number(bps) / 100).toFixed(2)}%`
}

function bpsToRatio(bps) {
  if (bps === null || bps === undefined) return 'N/A'
  return `${(Number(bps) / 10000).toFixed(2)}x`
}

function formatApiError(res) {
  if (res.code === 'MEMBERSHIP_UPDATED') {
    return 'Hak akses Anda baru saja diperbarui oleh Admin. Silakan muat ulang sesi.'
  }
  if (res.code === 'FEATURE_NOT_AVAILABLE_IN_MODE') {
    return 'Aturan AI kustom dinonaktifkan pada mode Lean (UMKM). Ubah ke Growth atau Enterprise terlebih dahulu.'
  }
  return res.error
}

export default function EnterpriseTab({
  idToken,
  session,
  initialSubTab = '',
  operatingMode = '',
  onModeChanged,
}) {
  const role = getEffectiveRole(session)
  const isAdmin = role === 'admin'
  const isExecutive = role === 'executive'
  const companyId = session?.companyId || session?.member?.company_id || ''
  const activeUid = String(session?.user?.uid || session?.member?.firebase_uid || '').trim()
  const activeEmail = String(session?.user?.email || session?.member?.email || '')
    .trim()
    .toLowerCase()

  function isSelfSodBlocked(req) {
    const reqUid = String(req?.requested_by_uid || '').trim()
    const reqEmail = String(req?.requested_by_email || '').trim().toLowerCase()
    const tgtUid = String(req?.target_uid || '').trim()
    const tgtEmail = String(req?.target_email || '').trim().toLowerCase()
    const sameReqId = Boolean(activeUid && reqUid && activeUid === reqUid)
    const sameReqEmail = Boolean(activeEmail && reqEmail && activeEmail === reqEmail)
    const sameTgtId = Boolean(activeUid && tgtUid && activeUid === tgtUid)
    const sameTgtEmail = Boolean(activeEmail && tgtEmail && activeEmail === tgtEmail)
    return sameReqId || sameReqEmail || sameTgtId || sameTgtEmail
  }

  const { periods, loadingLookups } = useLookupOptions(idToken, { needPeriods: true })
  const periodOptions = useMemo(() => formatPeriodOptions(periods), [periods])
  const openPeriodOptions = useMemo(
    () => formatPeriodOptions(periods.filter((p) => p.status === 'open')),
    [periods],
  )
  const lockedPeriodOptions = useMemo(() => {
    const locked = periods.filter((p) => p.status === 'locked')
    return formatPeriodOptions(locked.length > 0 ? locked : periods)
  }, [periods])

  const [subTab, setSubTab] = useState(
    initialSubTab || (isExecutive ? 'executive' : 'mode'),
  )
  const [notice, setNotice] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busyAction, setBusyAction] = useState('')

  useEffect(() => {
    if (initialSubTab) {
      const id = window.setTimeout(() => {
        setSubTab(initialSubTab)
      }, 0)
      return () => window.clearTimeout(id)
    }
    return undefined
  }, [initialSubTab])

  // Operating Mode state
  const [selectedMode, setSelectedMode] = useState(
    operatingMode || session?.member?.operating_mode || 'lean',
  )
  const [modeReason, setModeReason] = useState('')
  const [activeDivisions, setActiveDivisions] = useState([])
  const [savingMode, setSavingMode] = useState(false)

  // RBAC Requests state
  const [rbacRequests, setRbacRequests] = useState([])
  const [members, setMembers] = useState([])
  const [loadingMembers, setLoadingMembers] = useState(false)
  const [rbacFilterDiv, setRbacFilterDiv] = useState('')
  const [reqDivision, setReqDivision] = useState('ar_billing')
  const [reqTargetUid, setReqTargetUid] = useState('')
  const [reqOldRoleScope, setReqOldRoleScope] = useState('viewer')
  const [reqRoleScope, setReqRoleScope] = useState('maker')
  const [reqPermissions, setReqPermissions] = useState(() =>
    getPresetPermissions('ar_billing', 'maker'),
  )
  const [reqReason, setReqReason] = useState('')
  const [showTechnicalPermissions, setShowTechnicalPermissions] = useState(false)
  const [loadingRbac, setLoadingRbac] = useState(false)

  // AI Tracer, Rules & Findings state
  const traceStorageKey = companyId ? `aruna_recent_traces_${companyId}` : ''
  const ruleArchiveStorageKey = companyId ? `aruna_rule_audit_archive_${companyId}` : ''
  const [tracePeriodId, setTracePeriodId] = useState('')
  const [traceSummary, setTraceSummary] = useState('')
  const [traceItemsText, setTraceItemsText] = useState('')
  const [lastTrace, setLastTrace] = useState(null)
  const [recentTraces, setRecentTraces] = useState(() => {
    if (!traceStorageKey) return []
    try {
      const saved = JSON.parse(window.localStorage.getItem(traceStorageKey) || '[]')
      return Array.isArray(saved) ? saved : []
    } catch {
      return []
    }
  })
  const [findingsTraceId, setFindingsTraceId] = useState('')
  const [aiFindings, setAiFindings] = useState([])
  const [rulesMeta, setRulesMeta] = useState(null)
  const [ruleDivision, setRuleDivision] = useState('ar_billing')
  const [ruleThreshold, setRuleThreshold] = useState('2')
  const [detailRule, setDetailRule] = useState(null)
  const [editingRuleState, setEditingRuleState] = useState(null)
  const [ruleAuditArchive, setRuleAuditArchive] = useState(() => {
    if (!ruleArchiveStorageKey) return {}
    try {
      const saved = JSON.parse(window.localStorage.getItem(ruleArchiveStorageKey) || '{}')
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
    } catch {
      return {}
    }
  })
  const [runningTrace, setRunningTrace] = useState(false)

  // Checklists & Roll-Forward
  const [checklistPeriodId, setChecklistPeriodId] = useState('')
  const [targetPeriodId, setTargetPeriodId] = useState('')
  const [checklists, setChecklists] = useState([])
  const [chkDivision, setChkDivision] = useState('accounting_gl')
  const [chkModule, setChkModule] = useState(() => getDefaultModuleKey('accounting_gl'))
  const [chkStatus, setChkStatus] = useState('READY')
  const [chkNotes, setChkNotes] = useState('')
  const [showTechnicalModuleCodes, setShowTechnicalModuleCodes] = useState(false)

  // Executive Dashboard
  const [execPeriodId, setExecPeriodId] = useState('')
  const [execSnapshot, setExecSnapshot] = useState(null)
  const [loadingExec, setLoadingExec] = useState(false)

  const clearFeedback = () => {
    setNotice('')
    setErrorMsg('')
  }

  const loadRules = useCallback(async () => {
    if (!idToken || isExecutive) return
    const res = await getAITraceRules(idToken)
    if (res.ok && res.data) {
      setRulesMeta(res.data)
      if (res.data.operating_mode) {
        setSelectedMode(res.data.operating_mode)
      }
    }
  }, [idToken, isExecutive])

  const loadRbacRequests = useCallback(
    async (division = '') => {
      if (!idToken || isExecutive) return
      setLoadingRbac(true)
      const res = await listRBACRequests({ idToken, division })
      setLoadingRbac(false)
      if (res.ok) {
        setRbacRequests(Array.isArray(res.data) ? res.data : [])
      }
    },
    [idToken, isExecutive],
  )

  const loadMembers = useCallback(async () => {
    if (!idToken || !isAdmin) return
    setLoadingMembers(true)
    const res = await listMembers({ idToken, status: 'active' })
    setLoadingMembers(false)
    if (res.ok && Array.isArray(res.data)) {
      setMembers(res.data)
    }
  }, [idToken, isAdmin])

  const memberOptions = useMemo(() => {
    const items = members.map((m) => ({
      value: m.firebase_uid || m.uid || '',
      label: `${m.display_name || m.email || m.user_code || 'Anggota'} — ${m.email || m.user_code || ''}`.replace(/ — $/, ''),
      sublabel: `Peran: ${displayLabel(m.role || 'staff')}${m.user_code ? ` · Kode: ${m.user_code}` : ''}`,
      badge: displayLabel(m.role || 'staff'),
      keywords: `${m.display_name || ''} ${m.email || ''} ${m.user_code || ''} ${m.role || ''}`,
    })).filter((opt) => Boolean(opt.value))
    if (items.length === 0 && session?.user?.uid) {
      return [
        {
          value: session.user.uid,
          label: `${session.profile?.display_name || session.user.displayName || session.user.email || 'Akun Saya'}`,
          sublabel: session.user.email || '',
          badge: displayLabel(role),
        },
      ]
    }
    return items
  }, [members, role, session])

  const traceOptions = useMemo(
    () =>
      recentTraces.map((t) => ({
        value: t.id,
        label: t.summary || `AI Trace (${t.trace_depth || 'standar'})`,
        sublabel: t.created_at ? formatDateID(t.created_at) : 'Sesi saat ini',
        badge: displayLabel(t.status || 'completed'),
        keywords: `${t.summary || ''} ${t.status || ''} ${t.id || ''}`,
      })),
    [recentTraces],
  )

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadRules()
      void loadRbacRequests(rbacFilterDiv)
      void loadMembers()
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadRules, loadRbacRequests, loadMembers, rbacFilterDiv])

  async function handleSwitchMode(e) {
    e.preventDefault()
    clearFeedback()
    if (!companyId) {
      setErrorMsg('Data perusahaan belum tersedia pada sesi ini. Silakan masuk ulang.')
      return
    }
    setSavingMode(true)
    const res = await switchOperatingMode({
      idToken,
      companyId,
      operatingMode: selectedMode,
      reason: modeReason,
    })
    setSavingMode(false)
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    const nextMode = res.data?.operating_mode || selectedMode
    setActiveDivisions(res.data?.active_divisions || [])
    setNotice(
      `Mode diubah ke ${String(nextMode).toUpperCase()}. ${
        res.data?.rules_auto_seeded
          ? 'Aturan AI default otomatis dibuat.'
          : 'Periode LOCKED tetap tidak berubah.'
      }`,
    )
    setModeReason('')
    if (typeof onModeChanged === 'function') {
      onModeChanged(nextMode)
    }
    void loadRules()
  }

  function handleDivisionChange(nextDiv) {
    setReqDivision(nextDiv)
    setReqPermissions(getPresetPermissions(nextDiv, reqRoleScope))
  }

  function handleRoleScopeChange(nextScope) {
    setReqRoleScope(nextScope)
    setReqPermissions(getPresetPermissions(reqDivision, nextScope))
  }

  function togglePermissionAction(actionId) {
    if (!isActionAllowedForRole(actionId, reqRoleScope)) return
    const perm = `${reqDivision}:${actionId}`
    setReqPermissions((prev) => {
      const cleaned = prev.filter((p) => p.startsWith(`${reqDivision}:`))
      return cleaned.includes(perm)
        ? cleaned.filter((p) => p !== perm)
        : [...cleaned, perm]
    })
  }

  function handleSelectRuleForEdit(rule) {
    if (!rule?.division) return
    setRuleDivision(rule.division)
    const threshold = rule.rules_json?.cutoff_day_threshold
    setRuleThreshold(threshold !== undefined && threshold !== null ? String(threshold) : '2')
  }

  function handleOpenRuleQuestionnaire(rule) {
    if (!rule?.division) return
    handleSelectRuleForEdit(rule)
    const archivedJson = ruleAuditArchive[rule.division]?.rules_json
    const baseJson =
      rule.rules_json && typeof rule.rules_json === 'object'
        ? rule.rules_json
        : archivedJson && typeof archivedJson === 'object'
          ? archivedJson
          : {}
    setEditingRuleState({
      rule,
      existingJson: baseJson,
      draft: createRuleQuestionnaireDraft({ ...rule, rules_json: baseJson }, rule.division),
      error: '',
    })
  }

  function handleCloseRuleQuestionnaire() {
    if (busyAction === 'rule-questionnaire-save') return
    setEditingRuleState(null)
  }

  function updateQuestionnaireDraft(field, value) {
    setEditingRuleState((prev) =>
      prev
        ? {
            ...prev,
            draft: { ...prev.draft, [field]: value },
            error: '',
          }
        : prev,
    )
  }

  async function handleConfirmRuleQuestionnaire(e) {
    e.preventDefault()
    if (!editingRuleState || busyAction) return
    clearFeedback()

    const { draft, existingJson } = editingRuleState
    const reason = String(draft.change_reason || '').trim()
    if (!reason) {
      setEditingRuleState((prev) =>
        prev ? { ...prev, error: 'Alasan/justifikasi perubahan wajib diisi.' } : prev,
      )
      return
    }

    const cutoffVal = Number(draft.cutoff_day_threshold)
    if (!Number.isFinite(cutoffVal) || cutoffVal < 0 || cutoffVal > 30) {
      setEditingRuleState((prev) =>
        prev ? { ...prev, error: 'Target cut-off hari tutup buku harus antara 0 hingga 30 hari.' } : prev,
      )
      return
    }

    const varianceVal = Number(draft.anomaly_variance_bps_threshold)
    if (!Number.isFinite(varianceVal) || varianceVal < 0 || varianceVal > 10000) {
      setEditingRuleState((prev) =>
        prev
          ? { ...prev, error: 'Toleransi anomali/varians harus antara 0 hingga 10000 bps (0% - 100%).' }
          : prev,
      )
      return
    }

    const sodVal = Number(draft.sod_risk_weight)
    if (!Number.isFinite(sodVal) || sodVal < 0) {
      setEditingRuleState((prev) =>
        prev ? { ...prev, error: 'Bobot risiko SoD harus berupa angka non-negatif.' } : prev,
      )
      return
    }

    const actorLabel =
      session?.profile?.display_name || session?.user?.email || session?.user?.uid || 'admin'
    const finalRulesJson = buildRuleJsonFromQuestionnaire(existingJson, draft, actorLabel)

    setBusyAction('rule-questionnaire-save')
    const res = await updateAITraceRules({
      idToken,
      division: draft.division,
      rulesJson: finalRulesJson,
    })
    setBusyAction('')

    if (!res.ok) {
      setEditingRuleState((prev) =>
        prev ? { ...prev, error: formatApiError(res) } : prev,
      )
      return
    }

    const archivedEntry = {
      rules_json: finalRulesJson,
      updated_by: actorLabel,
      archived_at: new Date().toISOString(),
      reason,
    }
    setRuleAuditArchive((prev) => {
      const next = { ...prev, [draft.division]: archivedEntry }
      if (ruleArchiveStorageKey) {
        try {
          window.localStorage.setItem(ruleArchiveStorageKey, JSON.stringify(next))
        } catch {
          // Abaikan error localStorage.
        }
      }
      return next
    })

    // Sinkronkan form di atasnya & state daftar aturan lokal
    setRuleDivision(draft.division)
    setRuleThreshold(String(finalRulesJson.cutoff_day_threshold))
    setRulesMeta((prev) => {
      if (!prev || !Array.isArray(prev.rules)) return prev
      const nextRules = prev.rules.map((r) =>
        r.division === draft.division
          ? { ...r, rules_json: finalRulesJson, updated_by: actorLabel }
          : r,
      )
      return { ...prev, rules: nextRules }
    })

    setEditingRuleState(null)
    setNotice(
      `Aturan AI divisi ${getDivisionLabel(draft.division)} diterapkan melalui kuesioner audit & disinkronkan.`,
    )
    void loadRules()
  }

  async function handleSubmitRbac(e) {
    e.preventDefault()
    clearFeedback()
    if (!reqTargetUid.trim()) {
      setErrorMsg('Pilih anggota target terlebih dahulu.')
      return
    }
    const validPerms = reqPermissions.filter((p) => {
      if (!p.startsWith(`${reqDivision}:`)) return false
      const action = p.split(':')[1] || ''
      return isActionAllowedForRole(action, reqRoleScope)
    })
    if (validPerms.length === 0) {
      setErrorMsg('Pilih minimal 1 permission yang sesuai divisi dan role scope.')
      return
    }
    if (busyAction) return
    setBusyAction('rbac-submit')
    const targetUid = reqTargetUid.trim()
    const selectedMember = members.find(
      (m) => (m.firebase_uid || m.uid || '') === targetUid,
    )
    const targetEmail = String(
      selectedMember?.email ||
        (targetUid && targetUid === session?.user?.uid ? session?.user?.email : '') ||
        '',
    )
      .trim()
      .toLowerCase()
    const res = await submitRBACRequest({
      idToken,
      payload: {
        division: reqDivision,
        target_uid: targetUid,
        target_email: targetEmail,
        old_role_scope: reqOldRoleScope,
        new_role_scope: reqRoleScope,
        new_permissions: validPerms,
        reason: reqReason.trim(),
      },
    })
    setBusyAction('')
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setNotice(`Permintaan perubahan role dibuat (${res.data?.status}).`)
    setReqTargetUid('')
    setReqReason('')
    void loadRbacRequests(rbacFilterDiv)
  }

  async function handleReviewRbac(id, approve) {
    if (busyAction) return
    clearFeedback()
    const note =
      window.prompt(
        approve
          ? 'Catatan persetujuan (opsional):'
          : 'Alasan penolakan (opsional):',
        approve ? 'Disetujui Admin' : 'Ditolak Admin',
      ) ?? ''
    setBusyAction(`rbac-review-${id}`)
    const res = approve
      ? await approveRBACRequest({ idToken, id, note })
      : await rejectRBACRequest({ idToken, id, note })
    setBusyAction('')
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setNotice(
      approve
        ? `Disetujui. member_version baru: ${res.data?.member_version ?? '-'}`
        : 'Permintaan perubahan role ditolak.',
    )
    void loadRbacRequests(rbacFilterDiv)
  }

  async function handleLoadFindings(traceIdValue) {
    const tid = String(traceIdValue ?? findingsTraceId).trim()
    if (!tid) return
    const res = await listAIFindings({ idToken, traceId: tid })
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setAiFindings(Array.isArray(res.data) ? res.data : [])
  }

  async function handleRunTrace(e) {
    e.preventDefault()
    clearFeedback()
    if (!tracePeriodId.trim()) {
      setErrorMsg('Pilih periode fiskal terlebih dahulu.')
      return
    }
    const items = traceItemsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    setRunningTrace(true)
    const res = await runAITrace({
      idToken,
      periodId: tracePeriodId,
      items: items.length > 0 ? items : [`period:${tracePeriodId.trim()}`],
      summary: traceSummary || 'Manual AI trace run',
    })
    setRunningTrace(false)
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    const trace = res.data?.trace || null
    setLastTrace(trace)
    setAiFindings(Array.isArray(res.data?.findings) ? res.data.findings : [])
    if (trace?.id) {
      setFindingsTraceId(trace.id)
      setRecentTraces((prev) => {
        const entry = {
          id: trace.id,
          summary: traceSummary || 'Pemeriksaan AI Manual',
          trace_depth: trace.trace_depth || '',
          status: trace.status || 'completed',
          created_at: trace.created_at || new Date().toISOString(),
        }
        const next = [entry, ...prev.filter((item) => item.id !== trace.id)].slice(0, 20)
        if (traceStorageKey) {
          try {
            window.localStorage.setItem(traceStorageKey, JSON.stringify(next))
          } catch {
            // Abaikan error localStorage.
          }
        }
        return next
      })
    }
    setNotice(`AI Trace selesai (depth: ${trace?.trace_depth || '-'}).`)
  }

  async function handleReviewFinding(findingId, decision) {
    if (busyAction) return
    clearFeedback()
    const note =
      window.prompt(`Catatan review untuk keputusan ${decision}:`, '') ?? ''
    setBusyAction(`finding-${findingId}`)
    const res = await reviewAIFinding({
      idToken,
      findingId,
      decision,
      note,
    })
    setBusyAction('')
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setNotice(`Temuan AI diperbarui ke status ${decision}.`)
    await handleLoadFindings(findingsTraceId)
  }

  async function handleSaveRule(e) {
    e.preventDefault()
    if (busyAction) return
    clearFeedback()
    const existingRule = (rulesMeta?.rules || []).find((r) => r.division === ruleDivision)
    const mergedRules = {
      ...(existingRule?.rules_json && typeof existingRule.rules_json === 'object'
        ? existingRule.rules_json
        : {}),
      cutoff_day_threshold: Number(ruleThreshold) || 0,
    }
    setBusyAction('rule-save')
    const res = await updateAITraceRules({
      idToken,
      division: ruleDivision,
      rulesJson: mergedRules,
    })
    setBusyAction('')
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setNotice(`Aturan AI divisi ${ruleDivision} disimpan.`)
    void loadRules()
  }

  async function handleLoadChecklists() {
    clearFeedback()
    if (!checklistPeriodId.trim()) {
      setErrorMsg('Pilih periode fiskal terlebih dahulu untuk memuat checklist.')
      return
    }
    const res = await listPeriodChecklists({
      idToken,
      periodId: checklistPeriodId.trim(),
    })
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setChecklists(Array.isArray(res.data) ? res.data : [])
  }

  async function handleUpdateChecklist(e) {
    e.preventDefault()
    if (busyAction) return
    clearFeedback()
    if (!checklistPeriodId.trim()) {
      setErrorMsg('Pilih periode fiskal terlebih dahulu.')
      return
    }
    setBusyAction('chk-update')
    const res = await updatePeriodChecklist({
      idToken,
      periodId: checklistPeriodId.trim(),
      payload: {
        division: chkDivision,
        module_key: chkModule,
        status: chkStatus,
        notes: chkNotes.trim(),
      },
    })
    setBusyAction('')
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setNotice(`Checklist ${chkDivision}/${chkModule} → ${chkStatus}.`)
    setChkNotes('')
    void handleLoadChecklists()
  }

  async function handleRollForward() {
    if (busyAction) return
    clearFeedback()
    if (!checklistPeriodId.trim() || !targetPeriodId.trim()) {
      setErrorMsg('Pilih periode sumber dan periode tujuan terlebih dahulu.')
      return
    }
    setBusyAction('roll-forward')
    const res = await rollForwardPeriod({
      idToken,
      periodId: checklistPeriodId.trim(),
      targetPeriodId: targetPeriodId.trim(),
    })
    setBusyAction('')
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      return
    }
    setNotice(`Roll-forward berhasil ke periode ${targetPeriodId.trim()}.`)
  }

  async function handleLoadExecutive(e) {
    e.preventDefault()
    clearFeedback()
    if (!execPeriodId.trim()) {
      setErrorMsg('Pilih periode fiskal terlebih dahulu.')
      return
    }
    setLoadingExec(true)
    const res = await getExecutiveDashboard({
      idToken,
      periodId: execPeriodId.trim(),
    })
    setLoadingExec(false)
    if (!res.ok) {
      setErrorMsg(formatApiError(res))
      setExecSnapshot(null)
      return
    }
    setExecSnapshot(res.data)
    setNotice('Snapshot Executive LOCKED berhasil dimuat.')
  }

  const activeOperatingMode = operatingMode || rulesMeta?.operating_mode || selectedMode
  const isLeanMode = activeOperatingMode === 'lean'
  const isEnterpriseMode = activeOperatingMode === 'enterprise'
  const metrics = execSnapshot?.metrics_json || null
  const activeRules = Array.isArray(rulesMeta?.rules) ? rulesMeta.rules : []
  const questionnaireActorLabel =
    session?.profile?.display_name || session?.user?.email || session?.user?.uid || 'admin'
  const questionnairePreviewJson = editingRuleState
    ? buildRuleJsonFromQuestionnaire(
        editingRuleState.existingJson,
        editingRuleState.draft,
        questionnaireActorLabel,
      )
    : null
  const detailRuleJson = detailRule
    ? detailRule.rules_json && typeof detailRule.rules_json === 'object'
      ? detailRule.rules_json
      : ruleAuditArchive[detailRule.division]?.rules_json || {}
    : {}
  const detailRuleAuditMeta =
    detailRuleJson?.audit_questionnaire ||
    (detailRule ? ruleAuditArchive[detailRule.division] : null)

  return (
    <>
      <div className="subtabs" role="tablist" aria-label="Modul Enterprise">
        {!isExecutive && (
          <>
            {isAdmin && (
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'mode'}
                className={`subtab ${subTab === 'mode' ? 'active' : ''}`}
                onClick={() => setSubTab('mode')}
              >
                Mode Operasi
              </button>
            )}
            {!isLeanMode && (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'rbac'}
                  className={`subtab ${subTab === 'rbac' ? 'active' : ''}`}
                  onClick={() => setSubTab('rbac')}
                >
                  Delegasi RBAC
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'tracer'}
                  className={`subtab ${subTab === 'tracer' ? 'active' : ''}`}
                  onClick={() => setSubTab('tracer')}
                >
                  AI Tracer &amp; Rules
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'close'}
                  className={`subtab ${subTab === 'close' ? 'active' : ''}`}
                  onClick={() => setSubTab('close')}
                >
                  Checklist &amp; Roll-Forward
                </button>
              </>
            )}
          </>
        )}
        {(isEnterpriseMode || isExecutive) && (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'executive'}
            className={`subtab ${subTab === 'executive' ? 'active' : ''}`}
            onClick={() => setSubTab('executive')}
          >
            Executive Dashboard
            {isExecutive && <span className="subtab-ro-tag">RO</span>}
          </button>
        )}
      </div>

      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="alert alert-error" role="alert">
          {errorMsg}
        </div>
      )}

      {subTab === 'mode' && !isExecutive && (
        <section className="dash-card">
          <div className="dash-card-head">
            <div>
              <h2 className="dash-card-title">
                Mode Operasi Perusahaan ({selectedMode.toUpperCase()})
              </h2>
              <p className="dash-card-desc">
                Soft-switch hanya berlaku untuk periode OPEN. Periode LOCKED tetap immutable.
              </p>
            </div>
            <span className="status-badge badge-info" style={{ marginTop: 0 }}>
              {selectedMode.toUpperCase()}
            </span>
          </div>

          <form onSubmit={handleSwitchMode} className="dash-form">
            <div className="dash-form-row">
              <div className="field-group">
                <label htmlFor="ent-mode">Pilih Mode</label>
                <select
                  id="ent-mode"
                  className="dash-select"
                  value={selectedMode}
                  onChange={(e) => setSelectedMode(e.target.value)}
                  disabled={!isAdmin}
                >
                  {OPERATING_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label} — {m.desc}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="ent-mode-reason">Alasan Perubahan</label>
                <input
                  id="ent-mode-reason"
                  type="text"
                  className="dash-input"
                  value={modeReason}
                  onChange={(e) => setModeReason(e.target.value)}
                  placeholder="Contoh: Naik ke Enterprise untuk 12 divisi"
                  disabled={!isAdmin}
                />
              </div>
            </div>

            {isAdmin && (
              <div className="table-actions">
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingMode}
                >
                  {savingMode ? 'Menyimpan...' : 'Simpan Mode Operasi'}
                </button>
              </div>
            )}
          </form>

          {activeDivisions.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="kpi-label" style={{ marginBottom: 6 }}>
                Divisi Aktif ({activeDivisions.length})
              </div>
              <div className="scope-grid">
                {activeDivisions.map((d) => (
                  <span key={d} className="mono-chip">
                    {displayLabel(d)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {subTab === 'rbac' && !isExecutive && (
        <>
          <section className="dash-card">
            <div className="dash-card-head">
              <div>
                <h2 className="dash-card-title">Ajukan Perubahan Role Divisi</h2>
                <p className="dash-card-desc">
                  Antrean delegasi RBAC dengan TTL 7 hari dan invalidasi sesi (member_version) saat disetujui.
                </p>
              </div>
            </div>
            <form onSubmit={handleSubmitRbac} className="dash-form">
              <div className="dash-form-row-3">
                <div className="field-group">
                  <label htmlFor="rbac-div">Divisi</label>
                  <select
                    id="rbac-div"
                    className="dash-select"
                    value={reqDivision}
                    onChange={(e) => handleDivisionChange(e.target.value)}
                  >
                    {ENTERPRISE_DIVISIONS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <SearchableSelect
                  id="rbac-target"
                  label="Anggota Target"
                  value={reqTargetUid}
                  onChange={(val) => setReqTargetUid(val)}
                  options={memberOptions}
                  loading={loadingMembers}
                  required
                  placeholder="Pilih anggota berdasarkan nama/email..."
                  searchPlaceholder="Cari nama, email, atau kode anggota..."
                  emptyText="Belum ada anggota aktif yang dapat dipilih."
                />
                <div className="field-group">
                  <label htmlFor="rbac-old-scope">Scope Saat Ini</label>
                  <select
                    id="rbac-old-scope"
                    className="dash-select"
                    value={reqOldRoleScope}
                    onChange={(e) => setReqOldRoleScope(e.target.value)}
                  >
                    <option value="viewer">viewer</option>
                    <option value="maker">maker</option>
                    <option value="checker">checker</option>
                  </select>
                </div>
              </div>

              <div className="dash-form-row">
                <div className="field-group">
                  <label htmlFor="rbac-new-scope">Role Scope Baru</label>
                  <select
                    id="rbac-new-scope"
                    className="dash-select"
                    value={reqRoleScope}
                    onChange={(e) => handleRoleScopeChange(e.target.value)}
                  >
                    <option value="maker">maker</option>
                    <option value="checker">checker</option>
                    <option value="viewer">viewer</option>
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="rbac-reason">Alasan</label>
                  <input
                    id="rbac-reason"
                    type="text"
                    className="dash-input"
                    value={reqReason}
                    onChange={(e) => setReqReason(e.target.value)}
                    placeholder="Alasan perubahan akses"
                  />
                </div>
              </div>

              <div className="field-group">
                <div className="field-label-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <span className="field-label">
                    Preset Permissions ({getDivisionLabel(reqDivision)} · {displayLabel(reqRoleScope)})
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={showTechnicalPermissions}
                        onChange={(e) => setShowTechnicalPermissions(e.target.checked)}
                      />
                      <span>Tampilkan kode teknis</span>
                    </label>
                    <button
                      type="button"
                      className="text-link-button"
                      onClick={() =>
                        setReqPermissions(getPresetPermissions(reqDivision, reqRoleScope))
                      }
                    >
                      Reset ke Default
                    </button>
                  </div>
                </div>
                <div className="scope-grid" style={{ marginTop: 4 }}>
                  {PERMISSION_ACTIONS.map((act) => {
                    const perm = `${reqDivision}:${act.id}`
                    const allowed = isActionAllowedForRole(act.id, reqRoleScope)
                    const checked = reqPermissions.includes(perm) && allowed
                    return (
                      <label
                        key={act.id}
                        className="scope-chip"
                        title={
                          allowed
                            ? act.desc
                            : `Dinonaktifkan untuk mematuhi Segregation of Duties (SoD) pada role ${reqRoleScope}.`
                        }
                        style={
                          !allowed
                            ? { opacity: 0.45, cursor: 'not-allowed' }
                            : undefined
                        }
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!allowed}
                          onChange={() => togglePermissionAction(act.id)}
                        />
                        <span>
                          {formatPermissionLabel(perm, { showTechnical: false })}
                          {showTechnicalPermissions && (
                            <>
                              {' '}
                              <code style={{ fontSize: 11 }}>{perm}</code>
                            </>
                          )}
                        </span>
                      </label>
                    )
                  })}
                </div>
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 10,
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>Preview:</span>
                  {reqPermissions.length > 0 ? (
                    reqPermissions.map((p) =>
                      showTechnicalPermissions ? (
                        <code key={p} className="mono-chip" style={{ fontSize: 11.5 }}>
                          {p}
                        </code>
                      ) : (
                        <span
                          key={p}
                          className="status-badge badge-info"
                          style={{ marginTop: 0, fontSize: 11.5 }}
                          title={p}
                        >
                          {formatPermissionLabel(p, { showTechnical: false })}
                        </span>
                      ),
                    )
                  ) : (
                    <span style={{ color: '#b91c1c' }}>Belum ada permission dipilih.</span>
                  )}
                </div>
              </div>

              <div className="table-actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={busyAction === 'rbac-submit'}>
                  {busyAction === 'rbac-submit' ? 'Mengajukan...' : 'Ajukan Perubahan Role'}
                </button>
              </div>
            </form>
          </section>

          <section className="dash-card">
            <div className="dash-card-head">
              <div>
                <h2 className="dash-card-title">Daftar Permintaan Perubahan Role</h2>
              </div>
              <div className="table-actions" style={{ flexWrap: 'wrap' }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    userSelect: 'none',
                    marginRight: 4,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={showTechnicalPermissions}
                    onChange={(e) => setShowTechnicalPermissions(e.target.checked)}
                  />
                  <span>Tampilkan kode teknis</span>
                </label>
                <select
                  className="dash-select"
                  style={{ width: 'auto', minWidth: 160 }}
                  value={rbacFilterDiv}
                  onChange={(e) => setRbacFilterDiv(e.target.value)}
                  aria-label="Filter divisi RBAC"
                >
                  <option value="">Semua Divisi</option>
                  {ENTERPRISE_DIVISIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => void loadRbacRequests(rbacFilterDiv)}
                  disabled={loadingRbac}
                >
                  {loadingRbac ? 'Memuat...' : 'Segarkan'}
                </button>
              </div>
            </div>

            {rbacRequests.length === 0 ? (
              <div className="empty-state">
                Belum ada pengajuan perubahan role.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Divisi &amp; Target</th>
                      <th>Perubahan Scope</th>
                      <th>Permissions Baru</th>
                      <th>Status &amp; TTL</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rbacRequests.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong>{displayLabel(r.division)}</strong>
                          <div>
                            <code className="mono-chip">{shortHash(r.target_uid, 14)}</code>
                          </div>
                          {r.reason && (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {r.reason}
                            </div>
                          )}
                        </td>
                        <td>
                          {r.old_role_scope || '-'} &rarr; <strong>{r.new_role_scope}</strong>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {(r.new_permissions || []).length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                              {r.new_permissions.map((p) =>
                                showTechnicalPermissions ? (
                                  <code
                                    key={p}
                                    className="mono-chip"
                                    style={{ fontSize: 11 }}
                                  >
                                    {p}
                                  </code>
                                ) : (
                                  <span
                                    key={p}
                                    className="status-badge badge-info"
                                    style={{ marginTop: 0, fontSize: 11 }}
                                    title={p}
                                  >
                                    {formatPermissionLabel(p, { showTechnical: false })}
                                  </span>
                                ),
                              )}
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td>
                          <span
                            className={`status-badge ${RBAC_STATUS_BADGE[r.status] || 'badge-info'}`}
                            style={{ marginTop: 0 }}
                          >
                            {displayLabel(r.status)}
                          </span>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                            TTL: {formatDateID(r.expires_at)}
                          </div>
                          {r.review_note && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                              Catatan: {r.review_note}
                            </div>
                          )}
                        </td>
                        <td>
                          {isAdmin && r.status === 'PENDING_APPROVAL' ? (
                            isSelfSodBlocked(r) ? (
                              <span
                                className="status-badge badge-warning"
                                style={{ marginTop: 0, fontSize: 11 }}
                                title="Kebijakan Segregation of Duties (SoD) melarang Anda menyetujui pengajuan atau akun Anda sendiri."
                              >
                                Menunggu Admin Lain (SoD)
                              </span>
                            ) : (
                              <div className="table-actions">
                                <button
                                  type="button"
                                  className="btn btn-success btn-sm"
                                  disabled={busyAction === `rbac-review-${r.id}`}
                                  onClick={() => void handleReviewRbac(r.id, true)}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={busyAction === `rbac-review-${r.id}`}
                                  onClick={() => void handleReviewRbac(r.id, false)}
                                >
                                  Reject
                                </button>
                              </div>
                            )
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                              -
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {subTab === 'tracer' && !isExecutive && (
        <>
          <section className="dash-card">
            <div className="dash-card-head">
              <div>
                <h2 className="dash-card-title">AI Financial Tracer</h2>
                <p className="dash-card-desc">
                  Mode aktif: <strong>{rulesMeta?.operating_mode || selectedMode}</strong> ·
                  Aturan kustom:{' '}
                  <strong>
                    {rulesMeta?.custom_rules_enabled ? 'Aktif' : 'Nonaktif (Mode Lean)'}
                  </strong>
                </p>
              </div>
            </div>

            <form onSubmit={handleRunTrace} className="dash-form">
              <div className="dash-form-row-3">
                <SearchableSelect
                  id="trace-period"
                  label="Periode Fiskal"
                  value={tracePeriodId}
                  onChange={(val) => setTracePeriodId(val)}
                  options={periodOptions}
                  loading={loadingLookups}
                  required
                  placeholder="Pilih Periode Fiskal..."
                  emptyText="Belum ada periode fiskal."
                  showCopyUuid={isAdmin}
                />
                <div className="field-group">
                  <label htmlFor="trace-summary">Ringkasan Trace</label>
                  <input
                    id="trace-summary"
                    type="text"
                    className="dash-input"
                    value={traceSummary}
                    onChange={(e) => setTraceSummary(e.target.value)}
                    placeholder="Contoh: Trace Q4 sebelum close"
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="trace-items">Referensi Transaksi (opsional, koma)</label>
                  <input
                    id="trace-items"
                    type="text"
                    className="dash-input"
                    value={traceItemsText}
                    onChange={(e) => setTraceItemsText(e.target.value)}
                    placeholder="Contoh: JV-2026-001, INV-2026-002"
                  />
                </div>
              </div>
              <div className="table-actions">
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={runningTrace}
                >
                  {runningTrace ? 'Menjalankan...' : 'Jalankan AI Trace'}
                </button>
              </div>
            </form>

            {lastTrace && (
              <div className="session-info" style={{ marginTop: 14, marginBottom: 0 }}>
                <div className="session-row">
                  <span className="session-label">Trace ID</span>
                  <span className="session-value">
                    <code className="mono-chip">{lastTrace.id}</code>
                  </span>
                </div>
                <div className="session-row">
                  <span className="session-label">Depth / Status</span>
                  <span className="session-value">
                    <strong>{lastTrace.trace_depth}</strong> ·{' '}
                    <span className="status-badge badge-success" style={{ marginTop: 0 }}>
                      {displayLabel(lastTrace.status)}
                    </span>
                  </span>
                </div>
                <div className="session-row">
                  <span className="session-label">State Hash</span>
                  <span className="session-value">
                    <code className="mono-chip">{shortHash(lastTrace.state_hash, 18)}</code>
                  </span>
                </div>
              </div>
            )}
          </section>

          <section className="dash-card">
            <div className="dash-card-head">
              <div>
                <h2 className="dash-card-title">Temuan AI Tracer</h2>
                <p className="dash-card-desc">
                  Review hasil trace sesuai kebijakan Segregation of Duties (SoD).
                </p>
              </div>
              <div className="dash-inline-form">
                <div style={{ minWidth: 260 }}>
                  <SearchableSelect
                    id="trace-findings-select"
                    value={findingsTraceId}
                    onChange={(val) => {
                      setFindingsTraceId(val)
                      if (val) void handleLoadFindings(val)
                    }}
                    options={traceOptions}
                    placeholder="Pilih riwayat pemeriksaan AI..."
                    searchPlaceholder="Cari ringkasan atau tanggal..."
                    emptyText="Jalankan AI Trace terlebih dahulu."
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => void handleLoadFindings(findingsTraceId)}
                  disabled={!findingsTraceId}
                >
                  Muat Temuan
                </button>
              </div>
            </div>

            {aiFindings.length === 0 ? (
              <div className="empty-state">
                {findingsTraceId
                  ? 'Belum ada temuan AI untuk pemeriksaan ini.'
                  : 'Pilih riwayat pemeriksaan AI atau jalankan AI Trace baru di atas.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Divisi &amp; Kategori</th>
                      <th>Deskripsi</th>
                      <th>Severity</th>
                      <th>Status</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aiFindings.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <strong>{f.division}</strong>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {displayLabel(f.category)}
                          </div>
                        </td>
                        <td>
                          <div>{f.description}</div>
                          {f.review_note && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              Catatan: {f.review_note}
                            </div>
                          )}
                        </td>
                        <td>{f.severity}</td>
                        <td>
                          <span
                            className={`status-badge ${FINDING_STATUS_BADGE[f.status] || 'badge-info'}`}
                            style={{ marginTop: 0 }}
                          >
                            {displayLabel(f.status)}
                          </span>
                        </td>
                        <td>
                          {f.status === 'AI_SUGGESTED' || f.status === 'NEEDS_REVISION' ? (
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                disabled={busyAction === `finding-${f.id}`}
                                onClick={() => void handleReviewFinding(f.id, 'APPROVED')}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-warning btn-sm"
                                disabled={busyAction === `finding-${f.id}`}
                                onClick={() =>
                                  void handleReviewFinding(f.id, 'NEEDS_REVISION')
                                }
                              >
                                Revisi
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={busyAction === `finding-${f.id}`}
                                onClick={() => void handleReviewFinding(f.id, 'REJECTED')}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                              -
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="dash-card">
            <div className="dash-card-head">
              <div>
                <h2 className="dash-card-title">Aturan AI Trace per Divisi</h2>
                <p className="dash-card-desc">
                  Dapat diubah pada mode Growth dan Enterprise. Mode Lean bersifat read-only.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveRule} className="dash-form">
              <div className="dash-form-row">
                <div className="field-group">
                  <label htmlFor="rule-div">Divisi Aturan AI</label>
                  <select
                    id="rule-div"
                    className="dash-select"
                    value={ruleDivision}
                    onChange={(e) => setRuleDivision(e.target.value)}
                  >
                    {ENTERPRISE_DIVISIONS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="rule-threshold">Threshold Cut-Off (Hari)</label>
                  <input
                    id="rule-threshold"
                    type="number"
                    className="dash-input"
                    min="0"
                    max="30"
                    value={ruleThreshold}
                    onChange={(e) => setRuleThreshold(e.target.value)}
                  />
                </div>
              </div>
              <div className="table-actions">
                <button type="submit" className="btn btn-outline btn-sm" disabled={busyAction === 'rule-save'}>
                  {busyAction === 'rule-save' ? 'Menyimpan...' : 'Simpan Aturan AI'}
                </button>
              </div>
            </form>

            {activeRules.length > 0 && (
              <div className="table-wrap" style={{ marginTop: 14 }}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Divisi</th>
                      <th>Ringkasan Aturan</th>
                      <th>Diperbarui Oleh</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeRules.map((rule, idx) => {
                      const badges = getRuleSummaryBadges(rule.rules_json)
                      const isSelected = rule.division === ruleDivision
                      return (
                        <tr
                          key={rule.id || `${rule.division}-${idx}`}
                          onClick={() => handleSelectRuleForEdit(rule)}
                          style={{
                            cursor: 'pointer',
                            backgroundColor: isSelected ? '#f0f9ff' : undefined,
                          }}
                        >
                          <td>
                            <strong>{displayLabel(rule.division)}</strong>
                          </td>
                          <td>
                            {badges.length > 0 ? (
                              <div
                                style={{
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: 6,
                                  maxWidth: 480,
                                }}
                              >
                                {badges.map((b) => (
                                  <span
                                    key={b.key}
                                    className={`status-badge ${b.tone}`}
                                    style={{ marginTop: 0, whiteSpace: 'normal' }}
                                  >
                                    {b.label}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                                Default sistem
                              </span>
                            )}
                          </td>
                          <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {rule.updated_by || '-'}
                          </td>
                          <td>
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleOpenRuleQuestionnaire(rule)
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setDetailRule(rule)
                                }}
                              >
                                Detail JSON
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {editingRuleState && (
              <div
                className="modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-labelledby="rule-questionnaire-title"
                onClick={handleCloseRuleQuestionnaire}
                style={{
                  position: 'fixed',
                  inset: 0,
                  backgroundColor: 'rgba(15, 23, 42, 0.5)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 16,
                  zIndex: 70,
                }}
              >
                <div
                  className="dash-card"
                  style={{
                    width: '100%',
                    maxWidth: 880,
                    maxHeight: '90vh',
                    overflow: 'auto',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="dash-card-head">
                    <div>
                      <h3 id="rule-questionnaire-title" className="dash-card-title">
                        Kuesioner Aturan AI — {getDivisionLabel(editingRuleState.draft.division)}
                      </h3>
                      <p className="dash-card-desc">
                        Jawab parameter audit di bawah ini. Pratinjau JSON akan otomatis diperbarui
                        sebelum Anda mengonfirmasi perubahan.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleCloseRuleQuestionnaire}
                      disabled={busyAction === 'rule-questionnaire-save'}
                    >
                      Tutup
                    </button>
                  </div>

                  {editingRuleState.error && (
                    <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
                      {editingRuleState.error}
                    </div>
                  )}

                  <form onSubmit={handleConfirmRuleQuestionnaire} className="dash-form">
                    <div className="grid-2" style={{ gap: 16, alignItems: 'start' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div className="field-group">
                          <label htmlFor="q-cutoff">
                            1. Target cut-off hari tutup buku (hari)
                          </label>
                          <input
                            id="q-cutoff"
                            type="number"
                            className="dash-input"
                            min="0"
                            max="30"
                            step="1"
                            value={editingRuleState.draft.cutoff_day_threshold}
                            onChange={(e) =>
                              updateQuestionnaireDraft('cutoff_day_threshold', e.target.value)
                            }
                            required
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                            Batas hari setelah akhir periode untuk pelaporan/penutupan divisi (0–30 hari).
                          </small>
                        </div>

                        <div className="field-group">
                          <label htmlFor="q-variance">
                            2. Toleransi anomali/varians (bps)
                          </label>
                          <input
                            id="q-variance"
                            type="number"
                            className="dash-input"
                            min="0"
                            max="10000"
                            step="1"
                            value={editingRuleState.draft.anomaly_variance_bps_threshold}
                            onChange={(e) =>
                              updateQuestionnaireDraft(
                                'anomaly_variance_bps_threshold',
                                e.target.value,
                              )
                            }
                            required
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                            Setara dengan{' '}
                            <strong>
                              {bpsToPercent(editingRuleState.draft.anomaly_variance_bps_threshold)}
                            </strong>{' '}
                            (100 bps = 1.00%).
                          </small>
                        </div>

                        <div className="field-group">
                          <label htmlFor="q-duplicate">
                            3. Kebijakan pengecekan duplikat invoice
                          </label>
                          <select
                            id="q-duplicate"
                            className="dash-select"
                            value={
                              editingRuleState.draft.duplicate_invoice_checking ? 'true' : 'false'
                            }
                            onChange={(e) =>
                              updateQuestionnaireDraft(
                                'duplicate_invoice_checking',
                                e.target.value === 'true',
                              )
                            }
                          >
                            <option value="true">Aktif — Wajib cek duplikat invoice</option>
                            <option value="false">Nonaktif — Pengecekan duplikat dilewati</option>
                          </select>
                        </div>

                        <div className="field-group">
                          <label htmlFor="q-recon">4. Toleransi rekonsiliasi</label>
                          <input
                            id="q-recon"
                            type="text"
                            className="dash-input"
                            value={editingRuleState.draft.reconciliation_tolerance}
                            onChange={(e) =>
                              updateQuestionnaireDraft('reconciliation_tolerance', e.target.value)
                            }
                            placeholder="Contoh: 0.00"
                            required
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                            Batas selisih rekonsiliasi yang masih dapat diterima (mis. 0.00 atau 1000.00).
                          </small>
                        </div>

                        <div className="field-group">
                          <label htmlFor="q-sod">5. Bobot risiko SoD</label>
                          <input
                            id="q-sod"
                            type="number"
                            className="dash-input"
                            min="0"
                            step="1"
                            value={editingRuleState.draft.sod_risk_weight}
                            onChange={(e) =>
                              updateQuestionnaireDraft('sod_risk_weight', e.target.value)
                            }
                            required
                          />
                          <small style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                            Skor pembobotan untuk pelanggaran Segregation of Duties (SoD).
                          </small>
                        </div>

                        <div className="field-group">
                          <label htmlFor="q-reason">
                            6. Alasan / justifikasi perubahan <span style={{ color: '#dc2626' }}>*</span>
                          </label>
                          <textarea
                            id="q-reason"
                            className="dash-input"
                            rows={3}
                            value={editingRuleState.draft.change_reason}
                            onChange={(e) =>
                              updateQuestionnaireDraft('change_reason', e.target.value)
                            }
                            placeholder="Jelaskan alasan bisnis/audit atas perubahan parameter ini..."
                            required
                            style={{ resize: 'vertical', minHeight: 74 }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="field-label-row">
                          <span className="field-label">Pratinjau JSON Audit (Read-Only)</span>
                          <span className="status-badge badge-info" style={{ marginTop: 0 }}>
                            {getDivisionLabel(editingRuleState.draft.division)}
                          </span>
                        </div>
                        <pre
                          aria-label="Pratinjau JSON audit kuesioner"
                          style={{
                            margin: 0,
                            padding: 14,
                            borderRadius: 12,
                            backgroundColor: '#0f172a',
                            color: '#e2e8f0',
                            fontSize: 12,
                            lineHeight: 1.55,
                            overflowX: 'auto',
                            maxHeight: 430,
                          }}
                        >
                          {JSON.stringify(questionnairePreviewJson || {}, null, 2)}
                        </pre>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--text-secondary)',
                            padding: '8px 10px',
                            borderRadius: 10,
                            backgroundColor: '#f8fafc',
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          Setelah menekan <strong>ACC / Terapkan Perubahan</strong>, JSON ini akan
                          disimpan ke aturan AI divisi, diarsipkan di tombol{' '}
                          <strong>Detail JSON</strong>, dan disinkronkan ke form di atas tabel.
                        </div>
                      </div>
                    </div>

                    <div
                      className="table-actions"
                      style={{
                        marginTop: 12,
                        paddingTop: 12,
                        borderTop: '1px solid #e2e8f0',
                        justifyContent: 'flex-end',
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={handleCloseRuleQuestionnaire}
                        disabled={busyAction === 'rule-questionnaire-save'}
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={busyAction === 'rule-questionnaire-save'}
                      >
                        {busyAction === 'rule-questionnaire-save'
                          ? 'Menerapkan...'
                          : 'ACC / Terapkan Perubahan'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {detailRule && (
              <div
                className="modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-labelledby="rule-json-title"
                onClick={() => setDetailRule(null)}
                style={{
                  position: 'fixed',
                  inset: 0,
                  backgroundColor: 'rgba(15, 23, 42, 0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 16,
                  zIndex: 60,
                }}
              >
                <div
                  className="dash-card"
                  style={{ width: '100%', maxWidth: 560, maxHeight: '85vh', overflow: 'auto' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="dash-card-head">
                    <div>
                      <h3 id="rule-json-title" className="dash-card-title">
                        Detail JSON — {getDivisionLabel(detailRule.division)}
                      </h3>
                      <p className="dash-card-desc">
                        Diperbarui oleh {detailRule.updated_by || detailRuleAuditMeta?.confirmed_by || '-'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setDetailRule(null)}
                    >
                      Tutup
                    </button>
                  </div>
                  {detailRuleAuditMeta?.reason && (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: '10px 12px',
                        borderRadius: 10,
                        backgroundColor: '#f0f9ff',
                        border: '1px solid #bae6fd',
                        fontSize: 12.5,
                        color: '#0c4a6e',
                      }}
                    >
                      <div>
                        <strong>Justifikasi Terakhir:</strong> {detailRuleAuditMeta.reason}
                      </div>
                      {(detailRuleAuditMeta.confirmed_at || detailRuleAuditMeta.archived_at) && (
                        <div style={{ fontSize: 11.5, marginTop: 4, opacity: 0.85 }}>
                          Dicatat:{' '}
                          {formatDateID(
                            detailRuleAuditMeta.confirmed_at || detailRuleAuditMeta.archived_at,
                            { withTime: true },
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <pre
                    style={{
                      margin: 0,
                      padding: 14,
                      borderRadius: 12,
                      backgroundColor: '#0f172a',
                      color: '#e2e8f0',
                      fontSize: 12.5,
                      lineHeight: 1.5,
                      overflowX: 'auto',
                    }}
                  >
                    {JSON.stringify(detailRuleJson, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {subTab === 'close' && !isExecutive && (
        <section className="dash-card">
          <div className="dash-card-head">
            <div>
              <h2 className="dash-card-title">Close Checklist per Divisi &amp; Roll-Forward</h2>
              <p className="dash-card-desc">
                Pantau kesiapan tutup buku setiap divisi sebelum periode dikunci dan di-roll-forward.
              </p>
            </div>
            <div className="dash-inline-form">
              <div style={{ minWidth: 260 }}>
                <SearchableSelect
                  id="chk-source-period"
                  value={checklistPeriodId}
                  onChange={(val) => setChecklistPeriodId(val)}
                  options={periodOptions}
                  loading={loadingLookups}
                  placeholder="Pilih Periode Sumber..."
                  emptyText="Belum ada periode fiskal."
                  showCopyUuid={isAdmin}
                  ariaLabel="Periode Sumber Checklist"
                />
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void handleLoadChecklists()}
              >
                Muat Checklist
              </button>
            </div>
          </div>

          <form onSubmit={handleUpdateChecklist} className="dash-form">
            <div className="dash-form-row-3">
              <div className="field-group">
                <label htmlFor="chk-div">Divisi</label>
                <select
                  id="chk-div"
                  className="dash-select"
                  value={chkDivision}
                  onChange={(e) => {
                    const nextDiv = e.target.value
                    setChkDivision(nextDiv)
                    setChkModule(getDefaultModuleKey(nextDiv))
                  }}
                >
                  {ENTERPRISE_DIVISIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <div className="field-label-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <label htmlFor="chk-mod" style={{ marginBottom: 0 }}>
                    Modul / Area Kerja
                  </label>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11.5,
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      userSelect: 'none',
                      fontWeight: 500,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={showTechnicalModuleCodes}
                      onChange={(e) => setShowTechnicalModuleCodes(e.target.checked)}
                    />
                    <span>Tampilkan kode modul</span>
                  </label>
                </div>
                <select
                  id="chk-mod"
                  className="dash-select"
                  value={chkModule}
                  onChange={(e) => setChkModule(e.target.value)}
                >
                  {getModulesForDivision(chkDivision).map((m) => (
                    <option key={m.key} value={m.key}>
                      {showTechnicalModuleCodes ? `${m.label} (${m.key})` : m.label}
                    </option>
                  ))}
                </select>
                {showTechnicalModuleCodes && (
                  <small style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                    Kode teknis: <code className="mono-chip" style={{ fontSize: 11 }}>{chkModule}</code>
                  </small>
                )}
              </div>
              <div className="field-group">
                <label htmlFor="chk-status">Status</label>
                <select
                  id="chk-status"
                  className="dash-select"
                  value={chkStatus}
                  onChange={(e) => setChkStatus(e.target.value)}
                >
                  {CHECKLIST_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {displayLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="chk-notes">Catatan (opsional)</label>
              <input
                id="chk-notes"
                type="text"
                className="dash-input"
                value={chkNotes}
                onChange={(e) => setChkNotes(e.target.value)}
                placeholder="Keterangan verifikasi atau kendala"
              />
            </div>
            {!checklistPeriodId.trim() && (
              <div
                style={{
                  fontSize: 12,
                  color: '#92400e',
                  backgroundColor: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: 10,
                  padding: '8px 12px',
                }}
                role="status"
              >
                Pilih periode fiskal sumber terlebih dahulu di kanan atas untuk memperbarui checklist.
              </div>
            )}
            <div className="table-actions">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!checklistPeriodId.trim() || busyAction === 'chk-update'}
              >
                {busyAction === 'chk-update' ? 'Memperbarui...' : 'Update Checklist'}
              </button>
            </div>
          </form>

          {checklists.length > 0 ? (
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Divisi</th>
                    <th>Modul / Area Kerja</th>
                    <th>Status</th>
                    <th>Catatan</th>
                    <th>Diperbarui</th>
                  </tr>
                </thead>
                <tbody>
                  {checklists.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{getDivisionLabel(c.division)}</strong>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span title={c.module_key}>
                            {getModuleFriendlyLabel(c.module_key, c.division)}
                          </span>
                          {showTechnicalModuleCodes && (
                            <code className="mono-chip" style={{ fontSize: 11 }}>
                              {c.module_key}
                            </code>
                          )}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`status-badge ${CHECKLIST_STATUS_BADGE[c.status] || 'badge-info'}`}
                          style={{ marginTop: 0 }}
                        >
                          {displayLabel(c.status)}
                        </span>
                      </td>
                      <td style={{ fontSize: 12.5 }}>{c.notes || '-'}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {formatDateID(c.updated_at, { withTime: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state" style={{ marginTop: 14 }}>
              Belum ada checklist untuk periode ini.
            </div>
          )}

          {isAdmin && (
            <div
              className="dash-form-row action-field-row"
              style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #f1f5f9' }}
            >
              <SearchableSelect
                id="chk-target-period"
                label="Target Periode (Roll-Forward)"
                value={targetPeriodId}
                onChange={(val) => setTargetPeriodId(val)}
                options={openPeriodOptions}
                loading={loadingLookups}
                placeholder="Pilih Periode Target (Open)..."
                emptyText="Belum ada periode open."
                showCopyUuid={isAdmin}
              />
              <div className="table-actions" style={{ alignItems: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={busyAction === 'roll-forward'}
                  onClick={() => void handleRollForward()}
                >
                  {busyAction === 'roll-forward' ? 'Memproses...' : 'Jalankan Roll-Forward'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {subTab === 'executive' && (
        <>
          <section className="dash-card">
            <div className="dash-card-head">
              <div>
                <h2 className="dash-card-title">Executive Dashboard (LOCKED Snapshots Only)</h2>
                <p className="dash-card-desc">
                  Menampilkan 6 ringkasan grafik finansial deterministik dari snapshot periode terkunci.
                </p>
              </div>
              <form onSubmit={handleLoadExecutive} className="dash-inline-form">
                <div style={{ minWidth: 260 }}>
                  <SearchableSelect
                    id="exec-period"
                    value={execPeriodId}
                    onChange={(val) => setExecPeriodId(val)}
                    options={lockedPeriodOptions}
                    loading={loadingLookups}
                    required
                    placeholder="Pilih Periode Terkunci..."
                    emptyText="Belum ada periode fiskal."
                    showCopyUuid={isAdmin}
                    ariaLabel="Periode Executive Dashboard"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={loadingExec}
                >
                  {loadingExec ? 'Memuat...' : 'Muat Snapshot'}
                </button>
              </form>
            </div>

            {execSnapshot && (
              <div className="session-info" style={{ marginBottom: 0 }}>
                <div className="session-row">
                  <span className="session-label">Versi Snapshot</span>
                  <span className="session-value">v{execSnapshot.version}</span>
                </div>
                <div className="session-row">
                  <span className="session-label">State Hash</span>
                  <span className="session-value">
                    <code className="mono-chip">
                      {shortHash(execSnapshot.state_hash, 18)}
                    </code>
                  </span>
                </div>
                <div className="session-row">
                  <span className="session-label">Dikunci Pada</span>
                  <span className="session-value">
                    {formatDateID(execSnapshot.locked_at, { withTime: true })}
                  </span>
                </div>
              </div>
            )}
          </section>

          {metrics ? (
            <div className="grid-2">
              <section className="dash-card">
                <h3 className="dash-card-title" style={{ marginBottom: 10 }}>
                  1. Waterfall Cash Flow
                </h3>
                <div className="session-info" style={{ marginBottom: 0 }}>
                  <div className="session-row">
                    <span className="session-label">Net Income</span>
                    <span className="session-value">
                      {formatDecimalString(metrics.waterfall_cash_flow?.net_income)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Operating Cash Flow</span>
                    <span className="session-value">
                      {formatDecimalString(
                        metrics.waterfall_cash_flow?.operating_cash_flow,
                      )}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Ending Cash</span>
                    <span className="session-value">
                      <strong>
                        {formatDecimalString(metrics.waterfall_cash_flow?.ending_cash)}
                      </strong>
                    </span>
                  </div>
                </div>
              </section>

              <section className="dash-card">
                <h3 className="dash-card-title" style={{ marginBottom: 10 }}>
                  2. Margin Trend (QoQ / YoY)
                </h3>
                <div className="session-info" style={{ marginBottom: 0 }}>
                  <div className="session-row">
                    <span className="session-label">GPM / OPM / NPM</span>
                    <span className="session-value">
                      {bpsToPercent(metrics.margin_trend_qoq_yoy?.gpm_bps)} /{' '}
                      {bpsToPercent(metrics.margin_trend_qoq_yoy?.opm_bps)} /{' '}
                      {bpsToPercent(metrics.margin_trend_qoq_yoy?.npm_bps)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Revenue QoQ / YoY</span>
                    <span className="session-value">
                      {bpsToPercent(metrics.margin_trend_qoq_yoy?.revenue_qoq_bps)} /{' '}
                      {bpsToPercent(metrics.margin_trend_qoq_yoy?.revenue_yoy_bps)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Net Income QoQ / YoY</span>
                    <span className="session-value">
                      {bpsToPercent(metrics.margin_trend_qoq_yoy?.net_income_qoq_bps)} /{' '}
                      {bpsToPercent(metrics.margin_trend_qoq_yoy?.net_income_yoy_bps)}
                    </span>
                  </div>
                </div>
              </section>

              <section className="dash-card">
                <h3 className="dash-card-title" style={{ marginBottom: 10 }}>
                  3. Balance Sheet &amp; Leverage
                </h3>
                <div className="session-info" style={{ marginBottom: 0 }}>
                  <div className="session-row">
                    <span className="session-label">Total Assets</span>
                    <span className="session-value">
                      {formatDecimalString(metrics.balance_sheet_leverage?.total_assets)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Liabilities / Equity</span>
                    <span className="session-value">
                      {formatDecimalString(
                        metrics.balance_sheet_leverage?.total_liabilities,
                      )}{' '}
                      / {formatDecimalString(metrics.balance_sheet_leverage?.total_equity)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">DAR / DER</span>
                    <span className="session-value">
                      {bpsToPercent(metrics.balance_sheet_leverage?.dar_bps)} /{' '}
                      {bpsToPercent(metrics.balance_sheet_leverage?.der_bps)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Balance Check</span>
                    <span className="session-value">
                      <span
                        className={`status-badge ${
                          metrics.balance_sheet_leverage?.balanced
                            ? 'badge-success'
                            : 'badge-error'
                        }`}
                        style={{ marginTop: 0 }}
                      >
                        {metrics.balance_sheet_leverage?.balanced
                          ? 'SEIMBANG'
                          : 'TIDAK SEIMBANG'}
                      </span>
                    </span>
                  </div>
                </div>
              </section>

              <section className="dash-card">
                <h3 className="dash-card-title" style={{ marginBottom: 10 }}>
                  4. DuPont ROE Tree
                </h3>
                <div className="session-info" style={{ marginBottom: 0 }}>
                  <div className="session-row">
                    <span className="session-label">ROE / Check</span>
                    <span className="session-value">
                      <strong>{bpsToPercent(metrics.dupont_tree?.roe_bps)}</strong> /{' '}
                      {bpsToPercent(metrics.dupont_tree?.dupont_check_roe_bps)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Net Profit Margin (NPM)</span>
                    <span className="session-value">
                      {bpsToPercent(metrics.dupont_tree?.npm_bps)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Asset Turnover (TATO)</span>
                    <span className="session-value">
                      {bpsToRatio(metrics.dupont_tree?.tato_bps)}
                    </span>
                  </div>
                  <div className="session-row">
                    <span className="session-label">Equity Multiplier</span>
                    <span className="session-value">
                      {bpsToRatio(metrics.dupont_tree?.equity_multiplier_bps)}
                    </span>
                  </div>
                </div>
              </section>

              <section className="dash-card">
                <h3 className="dash-card-title" style={{ marginBottom: 10 }}>
                  5. AI Anomaly Heatmap
                </h3>
                {Object.keys(metrics.ai_anomaly_heatmap?.findings_by_division || {})
                  .length === 0 ? (
                  <div className="empty-state">Tidak ada temuan anomali per divisi.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="dash-table">
                      <thead>
                        <tr>
                          <th>Divisi</th>
                          <th className="num">Jumlah Temuan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(
                          metrics.ai_anomaly_heatmap.findings_by_division,
                        ).map(([div, count]) => (
                          <tr key={div}>
                            <td>{div}</td>
                            <td className="num">
                              <strong>{count}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="dash-card">
                <h3 className="dash-card-title" style={{ marginBottom: 10 }}>
                  6. Cash Runway Forecast 1Q
                </h3>
                <div className="grid-3">
                  <div className="scenario-card">
                    <div className="scenario-title">Low</div>
                    <div style={{ fontWeight: 700 }}>
                      {formatDecimalString(metrics.cash_runway_forecast_1q?.low)}
                    </div>
                  </div>
                  <div className="scenario-card">
                    <div className="scenario-title">Base</div>
                    <div style={{ fontWeight: 700 }}>
                      {formatDecimalString(metrics.cash_runway_forecast_1q?.base)}
                    </div>
                  </div>
                  <div className="scenario-card">
                    <div className="scenario-title">High</div>
                    <div style={{ fontWeight: 700 }}>
                      {formatDecimalString(metrics.cash_runway_forecast_1q?.high)}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <section className="dash-card">
              <div className="empty-state">
                Masukkan period_id berstatus LOCKED untuk menampilkan 6 chart eksekutif.
              </div>
            </section>
          )}
        </>
      )}
    </>
  )
}
