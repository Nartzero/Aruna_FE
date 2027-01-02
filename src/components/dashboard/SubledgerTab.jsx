import AppSelect from '../common/AppSelect'
import { displayLabel } from '../../utils/displayLabel'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  approveSubledgerRecord,
  createChangeRequest,
  createDocument,
  createFixedAsset,
  createParty,
  createPayment,
  deleteSubledgerRecord,
  editSubledgerRecord,
  getSubledgerRevisions,
  listChangeRequests,
  listDocuments,
  listFixedAssets,
  listParties,
  listPayments,
  rejectSubledgerRecord,
  requestSubledgerRevision,
  reviewChangeRequest,
  submitSubledgerToAdmin,
  submitSubledgerToSupervisor,
  updateDocumentStatus,
} from '../../services/apiService'
import {
  formatAccountOptions,
  formatPartyOptions,
  formatPeriodOptions,
  useLookupOptions,
} from '../../hooks/useLookupOptions'
import { formatDateID, formatMinorUnit, parseDecimalToMinor } from '../../utils/money'
import {
  WORKFLOW_STATUS_BADGE_CLASS,
  WORKFLOW_STATUS_LABELS,
  getAccessibleSubledgerTabs,
  getAllowedDocTypes,
  getEffectiveRole,
  getSubledgerWorkflowActions,
  needsMakerUpgrade,
  normalizeWorkflowStatus,
} from '../../utils/rbac'
import { isValidUuid, pickMatchingOpenPeriod } from '../../utils/uuid'
import QuickMasterModal from '../common/QuickMasterModal'
import SearchableSelect from '../common/SearchableSelect'

const DRAFT_PREFIX = 'aruna_subledger_draft:'

function getDraftKey(companyId, tabId) {
  return `${DRAFT_PREFIX}${companyId || 'default'}:${tabId}`
}

function readDraft(key, fallback) {
  try {
    const raw = window.sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return { ...fallback, ...parsed }
  } catch {
    return null
  }
}

function writeDraft(key, data) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(data))
  } catch {
    // Abaikan error jika sessionStorage penuh atau diblokir.
  }
}

function removeDraft(key) {
  try {
    window.sessionStorage.removeItem(key)
  } catch {
    // Abaikan error jika sessionStorage diblokir.
  }
}

function getDefaultPartyForm() {
  return {
    party_type: 'customer',
    code: '',
    name: '',
    email: '',
    tax_id: '',
  }
}

function getDefaultDocForm(allowedDocTypes = []) {
  const today = new Date().toISOString().slice(0, 10)
  return {
    period_id: '',
    party_id: '',
    doc_type: allowedDocTypes[0]?.value || 'sales_invoice',
    doc_number: '',
    issue_date: today,
    due_date: today,
    currency: 'IDR',
    tax_amount: '0.00',
    account_id: '',
    description: '',
    unit_price: '',
  }
}

function getDefaultPayForm() {
  return {
    party_id: '',
    direction: 'inbound',
    payment_number: '',
    payment_date: new Date().toISOString().slice(0, 10),
    method: 'bank_transfer',
    amount: '',
    currency: 'IDR',
    reference: '',
  }
}

function getDefaultAssetForm() {
  return {
    asset_account_id: '',
    expense_account_id: '',
    accum_depr_account_id: '',
    asset_code: '',
    name: '',
    acquisition_date: new Date().toISOString().slice(0, 10),
    acquisition_cost: '',
    salvage_value: '0.00',
    useful_life_months: '24',
  }
}

function hasDraftData(tabId, form) {
  if (!form || typeof form !== 'object') return false
  if (tabId === 'parties') {
    return Boolean(
      form.code?.trim() || form.name?.trim() || form.email?.trim() || form.tax_id?.trim(),
    )
  }
  if (tabId === 'documents') {
    const tax = String(form.tax_amount ?? '').trim()
    return Boolean(
      form.doc_number?.trim() ||
        form.description?.trim() ||
        form.unit_price?.trim() ||
        (tax && tax !== '0.00' && tax !== '0'),
    )
  }
  if (tabId === 'payments') {
    return Boolean(
      form.payment_number?.trim() || form.amount?.trim() || form.reference?.trim(),
    )
  }
  if (tabId === 'assets') {
    const salv = String(form.salvage_value ?? '').trim()
    return Boolean(
      form.asset_code?.trim() ||
        form.name?.trim() ||
        form.acquisition_cost?.trim() ||
        (salv && salv !== '0.00' && salv !== '0'),
    )
  }
  return false
}

function entityTypeForSubtab(tabId) {
  if (tabId === 'documents') return 'document'
  if (tabId === 'payments') return 'payment'
  if (tabId === 'parties') return 'party'
  return 'fixed_asset'
}

function labelForSubledgerRow(tabId, row) {
  if (!row) return '-'
  if (tabId === 'documents') return row.doc_number || row.id
  if (tabId === 'payments') return row.payment_number || row.id
  if (tabId === 'parties') return `${row.code || ''} - ${row.name || ''}`.trim()
  return `${row.asset_code || ''} - ${row.name || ''}`.trim()
}

export default function SubledgerTab({ idToken, session }) {
  const effectiveRole = getEffectiveRole(session)
  const isAdmin = effectiveRole === 'admin'
  const isSupervisor = effectiveRole === 'supervisor'
  const companyId = session?.companyId || session?.member?.company_id || ''
  const hasToken = Boolean(idToken)
  const idTokenRef = useRef(idToken)
  useEffect(() => {
    idTokenRef.current = idToken
  }, [idToken])
  const [busyKey, setBusyKey] = useState('')
  const allowedTabs = useMemo(() => getAccessibleSubledgerTabs(session), [session])
  const allowedDocTypes = useMemo(() => getAllowedDocTypes(session), [session])
  const defaultSubtab = allowedTabs[0]?.id || 'parties'

  const [subtab, setSubtab] = useState(defaultSubtab)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showForm, setShowForm] = useState(() =>
    Boolean(readDraft(getDraftKey(companyId, defaultSubtab), {})),
  )
  const [fieldErrors, setFieldErrors] = useState({})
  const [quickModal, setQuickModal] = useState('')
  const [periodManualOverride, setPeriodManualOverride] = useState(() => {
    const savedDoc = readDraft(getDraftKey(companyId, 'documents'), {})
    return Boolean(savedDoc?.period_id)
  })
  const [draftRestored, setDraftRestored] = useState(() =>
    Boolean(readDraft(getDraftKey(companyId, defaultSubtab), {})),
  )
  const [changeRequests, setChangeRequests] = useState([])
  const [proposalModal, setProposalModal] = useState(null) // { row, action: 'UPDATE'|'DELETE' }
  const [proposalReason, setProposalReason] = useState('')
  const [proposalLabel, setProposalLabel] = useState('')
  const [proposalError, setProposalError] = useState('')
  const [crRejectModal, setCrRejectModal] = useState(null)
  const [crRejectReason, setCrRejectReason] = useState('')
  const [crRejectError, setCrRejectError] = useState('')
  const [wfNoteModal, setWfNoteModal] = useState(null) // { mode: 'revision'|'reject'|'submit_admin', row }
  const [wfNoteText, setWfNoteText] = useState('')
  const [wfNoteError, setWfNoteError] = useState('')
  const [editModal, setEditModal] = useState(null) // { row, values, note }
  const [editError, setEditError] = useState('')
  const [revModal, setRevModal] = useState(null) // { row, loading, items, error }

  const {
    periods,
    accounts,
    parties,
    periodsError,
    loadingLookups,
    reloadLookups,
  } = useLookupOptions(idToken, {
    needPeriods: true,
    periodStatus: 'open',
    needAccounts: true,
    needParties: true,
  })

  const activeTabMeta = allowedTabs.find((t) => t.id === subtab) ?? allowedTabs[0] ?? null
  const activeSubtab = activeTabMeta?.id ?? defaultSubtab
  const canWrite = Boolean(activeTabMeta?.canWrite)
  const canCreate = Boolean(activeTabMeta?.canCreate ?? activeTabMeta?.canWrite)
  const isReadOnlyTab = !canWrite

  const [partyForm, setPartyForm] = useState(() => {
    const fallback = getDefaultPartyForm()
    return readDraft(getDraftKey(companyId, 'parties'), fallback) || fallback
  })
  const [docForm, setDocForm] = useState(() => {
    const fallback = getDefaultDocForm(allowedDocTypes)
    return readDraft(getDraftKey(companyId, 'documents'), fallback) || fallback
  })
  const [payForm, setPayForm] = useState(() => {
    const fallback = getDefaultPayForm()
    return readDraft(getDraftKey(companyId, 'payments'), fallback) || fallback
  })
  const [assetForm, setAssetForm] = useState(() => {
    const fallback = getDefaultAssetForm()
    return readDraft(getDraftKey(companyId, 'assets'), fallback) || fallback
  })

  // Simpan draft otomatis ke sessionStorage per companyId + tab (hanya bila ada input user)
  useEffect(() => {
    const key = getDraftKey(companyId, 'parties')
    if (hasDraftData('parties', partyForm)) writeDraft(key, partyForm)
    else removeDraft(key)
  }, [companyId, partyForm])

  useEffect(() => {
    const key = getDraftKey(companyId, 'documents')
    if (hasDraftData('documents', docForm)) writeDraft(key, docForm)
    else removeDraft(key)
  }, [companyId, docForm])

  useEffect(() => {
    const key = getDraftKey(companyId, 'payments')
    if (hasDraftData('payments', payForm)) writeDraft(key, payForm)
    else removeDraft(key)
  }, [companyId, payForm])

  useEffect(() => {
    const key = getDraftKey(companyId, 'assets')
    if (hasDraftData('assets', assetForm)) writeDraft(key, assetForm)
    else removeDraft(key)
  }, [companyId, assetForm])

  const activeHasDraft = useMemo(() => {
    if (activeSubtab === 'parties') return hasDraftData('parties', partyForm)
    if (activeSubtab === 'documents') return hasDraftData('documents', docForm)
    if (activeSubtab === 'payments') return hasDraftData('payments', payForm)
    if (activeSubtab === 'assets') return hasDraftData('assets', assetForm)
    return false
  }, [activeSubtab, partyForm, docForm, payForm, assetForm])

  function handleClearActiveDraft() {
    removeDraft(getDraftKey(companyId, activeSubtab))
    if (activeSubtab === 'parties') setPartyForm(getDefaultPartyForm())
    else if (activeSubtab === 'documents') {
      setDocForm(getDefaultDocForm(allowedDocTypes))
      setPeriodManualOverride(false)
    } else if (activeSubtab === 'payments') setPayForm(getDefaultPayForm())
    else if (activeSubtab === 'assets') setAssetForm(getDefaultAssetForm())
    setDraftRestored(false)
    setFieldErrors({})
  }

  const periodOptions = useMemo(() => formatPeriodOptions(periods), [periods])
  const docAccountOptions = useMemo(
    () =>
      formatAccountOptions(
        accounts,
        docForm.doc_type === 'sales_invoice' || docForm.doc_type === 'credit_note'
          ? ['revenue', 'asset']
          : ['expense', 'asset'],
      ),
    [accounts, docForm.doc_type],
  )
  const assetAccountOptions = useMemo(
    () => formatAccountOptions(accounts, ['asset']),
    [accounts],
  )
  const expenseAccountOptions = useMemo(
    () => formatAccountOptions(accounts, ['expense']),
    [accounts],
  )
  const accumDeprAccountOptions = useMemo(
    () => formatAccountOptions(accounts, ['asset', 'liability']),
    [accounts],
  )
  const docPartyOptions = useMemo(() => {
    const preferred =
      docForm.doc_type === 'sales_invoice' || docForm.doc_type === 'credit_note'
        ? ['customer', 'both']
        : ['vendor', 'both']
    return formatPartyOptions(parties, preferred)
  }, [parties, docForm.doc_type])
  const payPartyOptions = useMemo(() => {
    const preferred =
      payForm.direction === 'inbound' ? ['customer', 'both'] : ['vendor', 'both']
    return formatPartyOptions(parties, preferred)
  }, [parties, payForm.direction])

  // Smart auto-select open fiscal period matching issue_date (never from Parties)
  useEffect(() => {
    if (periodManualOverride || periods.length === 0) return
    const matchedId = pickMatchingOpenPeriod(periods, docForm.issue_date)
    if (matchedId && matchedId !== docForm.period_id) {
      const timer = window.setTimeout(() => {
        setDocForm((prev) => ({ ...prev, period_id: matchedId }))
      }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [periods, docForm.issue_date, docForm.period_id, periodManualOverride])

  const loadSubtab = useCallback(async () => {
    const token = idTokenRef.current
    if (!hasToken || !token) return
    setLoading(true)
    setError('')
    let res
    if (activeSubtab === 'documents') res = await listDocuments({ idToken: token })
    else if (activeSubtab === 'payments') res = await listPayments(token)
    else if (activeSubtab === 'parties') res = await listParties({ idToken: token })
    else res = await listFixedAssets(token)

    setLoading(false)
    if (!res.ok) {
      setRows([])
      setError(res.error)
      return
    }
    setRows(Array.isArray(res.data) ? res.data : [])
    if (isAdmin || isSupervisor) {
      const crRes = await listChangeRequests({
        idToken: token,
        entityType: entityTypeForSubtab(activeSubtab),
      })
      if (crRes.ok && Array.isArray(crRes.data)) {
        setChangeRequests(crRes.data)
      }
    }
  }, [hasToken, activeSubtab, isAdmin, isSupervisor])

  const pendingCRByEntity = useMemo(() => {
    const map = {}
    for (const cr of changeRequests) {
      if (cr.status === 'PENDING_ADMIN_APPROVAL' && cr.entity_id) {
        map[cr.entity_id] = cr
      }
    }
    return map
  }, [changeRequests])

  const latestRejectedCRByEntity = useMemo(() => {
    const map = {}
    for (const cr of changeRequests) {
      if (cr.status === 'REJECTED' && cr.entity_id && !map[cr.entity_id]) {
        map[cr.entity_id] = cr
      }
    }
    return map
  }, [changeRequests])

  const pendingChangeRequests = useMemo(
    () => changeRequests.filter((cr) => cr.status === 'PENDING_ADMIN_APPROVAL'),
    [changeRequests],
  )

  const pendingAdminQueueCount = useMemo(
    () => rows.filter((r) => normalizeWorkflowStatus(r) === 'pending_admin_approval').length,
    [rows],
  )

  const pendingSupervisorQueueCount = useMemo(
    () =>
      rows.filter((r) => {
        const s = normalizeWorkflowStatus(r)
        return s === 'pending_supervisor_review' || s === 'pending_supervisor_approval'
      }).length,
    [rows],
  )

  async function handleOpenRevisions(row) {
    const entityType = entityTypeForSubtab(activeSubtab)
    setRevModal({ row, loading: true, items: [], error: '' })
    const res = await getSubledgerRevisions({
      idToken: idTokenRef.current,
      entityType,
      id: row.id,
    })
    if (!res.ok) {
      setRevModal({ row, loading: false, items: [], error: res.error })
      return
    }
    setRevModal({
      row,
      loading: false,
      items: Array.isArray(res.data) ? res.data : [],
      error: '',
    })
  }

  function openEditModal(row) {
    setEditError('')
    let values = {}
    if (activeSubtab === 'documents') {
      values = {
        doc_number: row.doc_number || '',
        issue_date: row.issue_date || '',
        due_date: row.due_date || '',
        subtotal: row.subtotal !== undefined ? String(row.subtotal) : '',
        tax_amount: row.tax_amount !== undefined ? String(row.tax_amount) : '',
        total_amount: row.total_amount !== undefined ? String(row.total_amount) : '',
      }
    } else if (activeSubtab === 'payments') {
      values = {
        payment_number: row.payment_number || '',
        payment_date: row.payment_date || '',
        method: row.method || 'bank_transfer',
        amount: row.amount !== undefined ? String(row.amount) : '',
        reference: row.reference || '',
      }
    } else if (activeSubtab === 'parties') {
      values = {
        name: row.name || '',
        party_type: row.party_type || 'customer',
        email: row.email || '',
        tax_id: row.tax_id || '',
      }
    } else {
      values = {
        asset_code: row.asset_code || '',
        name: row.name || '',
        acquisition_cost: row.acquisition_cost !== undefined ? String(row.acquisition_cost) : '',
        salvage_value: row.salvage_value !== undefined ? String(row.salvage_value) : '',
        useful_life_months: String(row.useful_life_months || 24),
      }
    }
    setEditModal({ row, values, note: '' })
  }

  async function handleSaveEditModal(e) {
    e.preventDefault()
    if (!editModal) return
    const { row, values, note } = editModal
    const entityType = entityTypeForSubtab(activeSubtab)
    const payload = {
      ...values,
      ...(row.version ? { version: Number(row.version) } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    }
    if (activeSubtab === 'assets' && payload.useful_life_months) {
      payload.useful_life_months = Number(payload.useful_life_months)
    }
    setBusyKey(`edit-${row.id}`)
    setEditError('')
    setError('')
    setNotice('')
    const res = await editSubledgerRecord({
      idToken: idTokenRef.current,
      entityType,
      id: row.id,
      payload,
    })
    setBusyKey('')
    if (!res.ok) {
      setEditError(res.error)
      return
    }
    setEditModal(null)
    setNotice(
      `Perubahan pada ${labelForSubledgerRow(activeSubtab, row)} disimpan ke riwayat revisi (v${res.data?.version || '-'}).`,
    )
    await loadSubtab()
  }

  async function handleWorkflowSubmitToSupervisor(row) {
    if (busyKey) return
    setBusyKey(`wf-sup-${row.id}`)
    setError('')
    setNotice('')
    const res = await submitSubledgerToSupervisor({
      idToken: idTokenRef.current,
      entityType: entityTypeForSubtab(activeSubtab),
      id: row.id,
      version: Number(row.version || 0),
    })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    setNotice(`${labelForSubledgerRow(activeSubtab, row)} diajukan ke Supervisor.`)
    await loadSubtab()
  }

  async function handleWorkflowApprovePost(row) {
    if (busyKey) return
    setBusyKey(`wf-acc-${row.id}`)
    setError('')
    setNotice('')
    const res = await approveSubledgerRecord({
      idToken: idTokenRef.current,
      entityType: entityTypeForSubtab(activeSubtab),
      id: row.id,
      version: Number(row.version || 0),
    })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    setNotice(`${labelForSubledgerRow(activeSubtab, row)} disetujui (ACC) & Posted.`)
    await loadSubtab()
  }

  async function handleWorkflowDeleteDraft(row) {
    if (busyKey) return
    setBusyKey(`wf-del-${row.id}`)
    setError('')
    setNotice('')
    const res = await deleteSubledgerRecord({
      idToken: idTokenRef.current,
      entityType: entityTypeForSubtab(activeSubtab),
      id: row.id,
      version: Number(row.version || 0),
    })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    setNotice(`Draft ${labelForSubledgerRow(activeSubtab, row)} berhasil dihapus.`)
    await loadSubtab()
  }

  async function handleConfirmWfNoteModal(e) {
    e.preventDefault()
    if (!wfNoteModal) return
    const { mode, row } = wfNoteModal
    const text = wfNoteText.trim()
    if ((mode === 'revision' || mode === 'reject') && !text) {
      setWfNoteError(mode === 'reject' ? 'Alasan penolakan wajib diisi.' : 'Catatan revisi wajib diisi.')
      return
    }
    const entityType = entityTypeForSubtab(activeSubtab)
    setBusyKey(`wf-note-${row.id}`)
    setWfNoteError('')
    setError('')
    setNotice('')
    let res
    if (mode === 'revision') {
      res = await requestSubledgerRevision({
        idToken: idTokenRef.current,
        entityType,
        id: row.id,
        version: Number(row.version || 0),
        note: text,
      })
    } else if (mode === 'reject') {
      res = await rejectSubledgerRecord({
        idToken: idTokenRef.current,
        entityType,
        id: row.id,
        version: Number(row.version || 0),
        reason: text,
      })
    } else {
      res = await submitSubledgerToAdmin({
        idToken: idTokenRef.current,
        entityType,
        id: row.id,
        version: Number(row.version || 0),
        note: text,
      })
    }
    setBusyKey('')
    if (!res.ok) {
      setWfNoteError(res.error)
      return
    }
    setWfNoteModal(null)
    setWfNoteText('')
    if (mode === 'revision') {
      setNotice(`Permintaan revisi untuk ${labelForSubledgerRow(activeSubtab, row)} dikirim ke Staff.`)
    } else if (mode === 'reject') {
      setNotice(`${labelForSubledgerRow(activeSubtab, row)} ditolak (rejected).`)
    } else {
      setNotice(`${labelForSubledgerRow(activeSubtab, row)} diajukan ke Admin untuk ACC akhir.`)
    }
    await loadSubtab()
  }

  function renderWorkflowCell(row) {
    const wf = normalizeWorkflowStatus(row)
    const label = WORKFLOW_STATUS_LABELS[wf] || wf
    const badgeClass = WORKFLOW_STATUS_BADGE_CLASS[wf] || 'badge-info'
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className={`status-badge ${badgeClass}`} style={{ marginTop: 0, fontSize: 10 }}>
            {label}
          </span>
          {row.version ? (
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>v{row.version}</span>
          ) : null}
        </div>
        {row.review_note && (
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
            Catatan: {row.review_note}
          </div>
        )}
      </div>
    )
  }

  function renderWorkflowActions(row) {
    const act = getSubledgerWorkflowActions(session, row, { tabCanWrite: canWrite })
    return (
      <div className="table-actions" style={{ flexWrap: 'wrap' }}>
        {act.canEdit && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={Boolean(busyKey)}
            onClick={() => openEditModal(row)}
          >
            {isSupervisor || isAdmin ? 'Koreksi Data' : 'Edit'}
          </button>
        )}
        {act.canSubmitToSupervisor && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busyKey === `wf-sup-${row.id}`}
            onClick={() => void handleWorkflowSubmitToSupervisor(row)}
          >
            {busyKey === `wf-sup-${row.id}` ? 'Mengirim...' : 'Ajukan ke Supervisor'}
          </button>
        )}
        {act.canSubmitToAdmin && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={Boolean(busyKey)}
            onClick={() => {
              setWfNoteModal({ mode: 'submit_admin', row })
              setWfNoteText('')
              setWfNoteError('')
            }}
          >
            Ajukan ke Admin
          </button>
        )}
        {act.canRequestRevision && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={Boolean(busyKey)}
            onClick={() => {
              setWfNoteModal({ mode: 'revision', row })
              setWfNoteText('')
              setWfNoteError('')
            }}
          >
            Minta Revisi
          </button>
        )}
        {act.canApprovePost && (
          <button
            type="button"
            className="btn btn-success btn-sm"
            disabled={busyKey === `wf-acc-${row.id}`}
            onClick={() => void handleWorkflowApprovePost(row)}
          >
            {busyKey === `wf-acc-${row.id}` ? 'Memproses...' : 'ACC / Approve'}
          </button>
        )}
        {act.canReject && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={Boolean(busyKey)}
            onClick={() => {
              setWfNoteModal({ mode: 'reject', row })
              setWfNoteText('')
              setWfNoteError('')
            }}
          >
            Reject
          </button>
        )}
        {act.canDeleteDraft && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={busyKey === `wf-del-${row.id}`}
            onClick={() => void handleWorkflowDeleteDraft(row)}
          >
            Hapus Draft
          </button>
        )}
        {act.canViewRevisions && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void handleOpenRevisions(row)}
          >
            Riwayat
          </button>
        )}
      </div>
    )
  }

  async function handleSubmitProposal(event) {
    event.preventDefault()
    if (!proposalModal) return
    const reason = proposalReason.trim()
    if (!reason) {
      setProposalError('Alasan pengajuan wajib diisi.')
      return
    }
    const { row, action } = proposalModal
    const entityType = entityTypeForSubtab(activeSubtab)
    let proposedPayload
    if (action === 'UPDATE') {
      if (activeSubtab === 'documents') {
        proposedPayload = { doc_number: proposalLabel.trim() }
      } else if (activeSubtab === 'payments') {
        proposedPayload = { reference: proposalLabel.trim() }
      } else if (activeSubtab === 'parties') {
        proposedPayload = { name: proposalLabel.trim() }
      } else {
        proposedPayload = { name: proposalLabel.trim() }
      }
    }
    setBusyKey(`cr-${row.id}`)
    setProposalError('')
    setError('')
    setNotice('')
    const res = await createChangeRequest({
      idToken: idTokenRef.current,
      payload: {
        entity_type: entityType,
        entity_id: row.id,
        action,
        reason,
        ...(proposedPayload ? { proposed_payload: proposedPayload } : {}),
      },
    })
    setBusyKey('')
    if (!res.ok) {
      setProposalError(res.error)
      return
    }
    setProposalModal(null)
    setNotice(
      `Pengajuan ${action === 'DELETE' ? 'hapus' : 'edit'} pada ${labelForSubledgerRow(activeSubtab, row)} dikirim ke Admin (PENDING_ADMIN_APPROVAL).`,
    )
    await loadSubtab()
  }

  async function handleReviewCR(cr, decision, reason = '') {
    if (decision === 'reject' && !reason.trim()) {
      setCrRejectError('Alasan penolakan wajib diisi.')
      return false
    }
    setBusyKey(`cr-rev-${cr.id}`)
    setError('')
    setNotice('')
    const res = await reviewChangeRequest({
      idToken: idTokenRef.current,
      id: cr.id,
      decision,
      reason,
    })
    setBusyKey('')
    if (!res.ok) {
      setError(res.error)
      return false
    }
    setNotice(
      decision === 'approve'
        ? `Pengajuan ${cr.action} pada ${cr.entity_label || cr.entity_id} disetujui (ACC) dan diterapkan.`
        : `Pengajuan ${cr.action} pada ${cr.entity_label || cr.entity_id} ditolak. Data tetap pada state sebelumnya.`,
    )
    await loadSubtab()
    return true
  }

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadSubtab()
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadSubtab])

  function switchSubtab(next) {
    setSubtab(next)
    const saved = readDraft(getDraftKey(companyId, next), {})
    setShowForm(Boolean(saved))
    setDraftRestored(Boolean(saved))
    setError('')
    setNotice('')
    setFieldErrors({})
  }

  async function handleCreateParty(e) {
    e.preventDefault()
    if (busyKey) return
    setError('')
    setNotice('')
    setBusyKey('party')
    const res = await createParty({ idToken: idTokenRef.current, payload: partyForm })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    removeDraft(getDraftKey(companyId, 'parties'))
    setDraftRestored(false)
    setNotice(`Pihak ${partyForm.name} berhasil ditambahkan.`)
    setPartyForm(getDefaultPartyForm())
    setShowForm(false)
    await Promise.all([loadSubtab(), reloadLookups()])
  }

  async function handleCreateDocument(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    const nextErrors = {}
    if (!isValidUuid(docForm.period_id)) {
      nextErrors.doc_period_id = 'Pilih periode fiskal yang valid.'
    }
    if (!isValidUuid(docForm.party_id)) {
      nextErrors.doc_party_id = 'Pilih pihak (customer/vendor) yang valid.'
    }
    if (!isValidUuid(docForm.account_id)) {
      nextErrors.doc_account_id = 'Pilih akun COA baris yang valid.'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return setError('Lengkapi pilihan referensi (Periode, Pihak, dan Akun) sebelum menyimpan dokumen.')
    }
    setFieldErrors({})

    const taxMinor = parseDecimalToMinor(docForm.tax_amount)
    const priceMinor = parseDecimalToMinor(docForm.unit_price)
    if (taxMinor === null || priceMinor === null || priceMinor <= 0) {
      return setError('Nominal harga dan pajak harus berupa angka desimal valid.')
    }
    const effectiveDocType = allowedDocTypes.some((opt) => opt.value === docForm.doc_type)
      ? docForm.doc_type
      : allowedDocTypes[0]?.value || ''
    if (!effectiveDocType) {
      return setError('Anda tidak memiliki scope untuk membuat dokumen ini.')
    }
    if (busyKey) return
    setBusyKey('document')
    const res = await createDocument({
      idToken: idTokenRef.current,
      payload: {
        period_id: docForm.period_id.trim(),
        party_id: docForm.party_id.trim(),
        doc_type: effectiveDocType,
        doc_number: docForm.doc_number.trim(),
        issue_date: docForm.issue_date,
        due_date: docForm.due_date,
        currency: docForm.currency,
        tax_amount: taxMinor,
        lines: [
          {
            account_id: docForm.account_id.trim(),
            description: docForm.description.trim() || docForm.doc_number.trim(),
            quantity: '1',
            unit_price: priceMinor,
            line_total: priceMinor,
          },
        ],
      },
    })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    removeDraft(getDraftKey(companyId, 'documents'))
    setDraftRestored(false)
    setNotice(`Dokumen ${docForm.doc_number} berhasil dibuat.`)
    setDocForm(getDefaultDocForm(allowedDocTypes))
    setPeriodManualOverride(false)
    setShowForm(false)
    await loadSubtab()
  }

  async function handleIssueDocument(documentId) {
    if (busyKey) return
    setError('')
    setNotice('')
    setBusyKey(`issue-${documentId}`)
    const res = await updateDocumentStatus({ idToken: idTokenRef.current, documentId, status: 'issued' })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    setNotice('Status dokumen diubah menjadi issued.')
    await loadSubtab()
  }

  async function handleCreatePayment(e) {
    e.preventDefault()
    if (busyKey) return
    setError('')
    setNotice('')
    if (!isValidUuid(payForm.party_id)) {
      setFieldErrors({ pay_party_id: 'Pilih pihak (customer/vendor) yang valid.' })
      return setError('Pilih pihak yang valid sebelum mencatat pembayaran.')
    }
    setFieldErrors({})
    const amountMinor = parseDecimalToMinor(payForm.amount)
    if (amountMinor === null || amountMinor <= 0) {
      return setError('Nominal pembayaran harus berupa angka desimal valid > 0.')
    }
    setBusyKey('payment')
    const res = await createPayment({
      idToken: idTokenRef.current,
      payload: {
        party_id: payForm.party_id.trim(),
        direction: payForm.direction,
        payment_number: payForm.payment_number.trim(),
        payment_date: payForm.payment_date,
        method: payForm.method,
        amount: amountMinor,
        currency: payForm.currency,
        reference: payForm.reference.trim(),
      },
    })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    removeDraft(getDraftKey(companyId, 'payments'))
    setDraftRestored(false)
    setNotice(`Pembayaran ${payForm.payment_number} berhasil dicatat.`)
    setPayForm(getDefaultPayForm())
    setShowForm(false)
    await loadSubtab()
  }

  async function handleCreateAsset(e) {
    e.preventDefault()
    if (busyKey) return
    setError('')
    setNotice('')
    const nextErrors = {}
    if (!isValidUuid(assetForm.asset_account_id)) {
      nextErrors.asset_account_id = 'Pilih Akun Aset yang valid.'
    }
    if (!isValidUuid(assetForm.expense_account_id)) {
      nextErrors.expense_account_id = 'Pilih Akun Beban Penyusutan yang valid.'
    }
    if (!isValidUuid(assetForm.accum_depr_account_id)) {
      nextErrors.accum_depr_account_id = 'Pilih Akun Akumulasi Penyusutan yang valid.'
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return setError('Semua akun COA aset tetap wajib dipilih.')
    }
    setFieldErrors({})
    const costMinor = parseDecimalToMinor(assetForm.acquisition_cost)
    const salvageMinor = parseDecimalToMinor(assetForm.salvage_value)
    if (costMinor === null || salvageMinor === null || costMinor <= 0) {
      return setError('Biaya perolehan & nilai sisa harus angka desimal valid.')
    }
    setBusyKey('asset')
    const res = await createFixedAsset({
      idToken: idTokenRef.current,
      payload: {
        asset_account_id: assetForm.asset_account_id.trim(),
        expense_account_id: assetForm.expense_account_id.trim(),
        accum_depr_account_id: assetForm.accum_depr_account_id.trim(),
        asset_code: assetForm.asset_code.trim(),
        name: assetForm.name.trim(),
        acquisition_date: assetForm.acquisition_date,
        acquisition_cost: costMinor,
        salvage_value: salvageMinor,
        useful_life_months: Number(assetForm.useful_life_months) || 24,
      },
    })
    setBusyKey('')
    if (!res.ok) return setError(res.error)
    removeDraft(getDraftKey(companyId, 'assets'))
    setDraftRestored(false)
    setNotice(`Aset tetap ${assetForm.asset_code} berhasil ditambahkan.`)
    setAssetForm(getDefaultAssetForm())
    setShowForm(false)
    await loadSubtab()
  }

  return (
    <section className="dash-card">
      <div className="dash-card-head">
        <div>
          <h2 className="dash-card-title">Sub-Ledger AR/AP & Aset</h2>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {isAdmin && pendingAdminQueueCount > 0 && (
              <span className="status-badge badge-warning" style={{ marginTop: 0 }}>
                {pendingAdminQueueCount} Antrean Menunggu ACC Admin
              </span>
            )}
            {(isSupervisor || isAdmin) && pendingSupervisorQueueCount > 0 && (
              <span className="status-badge badge-info" style={{ marginTop: 0 }}>
                {pendingSupervisorQueueCount} Menunggu Review Supervisor
              </span>
            )}
          </div>
        </div>
        <div className="table-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={loadSubtab}
            disabled={loading}
          >
            {loading ? 'Memuat...' : 'Muat Ulang'}
          </button>
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowForm((prev) => !prev)}
            >
              {showForm ? 'Tutup Form' : '+ Tambah Baru'}
            </button>
          )}
          {isReadOnlyTab && (
            <span className="status-badge badge-info" style={{ marginTop: 0 }}>
              Mode Read-Only
            </span>
          )}
        </div>
      </div>

      {isReadOnlyTab && needsMakerUpgrade(session) && (
        <div className="alert alert-warning" role="status" style={{ marginBottom: 8 }}>
          Akses Anda saat ini hanya untuk melihat data. Hubungi Pemilik Perusahaan atau Admin
          untuk memperbarui wewenang menjadi <strong>Pembuat Data</strong> atau{' '}
          <strong>Penyunting Data</strong> di menu Delegasi Akses agar dapat membuat atau mengubah data.
        </div>
      )}

      <div className="subtabs" role="tablist">
        {allowedTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeSubtab === t.id}
            className={`subtab ${activeSubtab === t.id ? 'active' : ''}`}
            onClick={() => switchSubtab(t.id)}
          >
            {t.label}
            {!t.canWrite && (
              <span className="subtab-ro-tag">RO</span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 0 }}>
          {notice}
        </div>
      )}

      {isAdmin && pendingChangeRequests.length > 0 && (
        <div className="dash-form" style={{ borderColor: '#f59e0b', background: 'rgba(245, 158, 11, 0.06)' }}>
          <div className="dash-card-head" style={{ marginBottom: 8 }}>
            <h3 className="dash-card-title" style={{ fontSize: 14 }}>
              Antrean Pengajuan Edit/Hapus Supervisor ({pendingChangeRequests.length})
            </h3>
            <span className="status-badge badge-warning" style={{ marginTop: 0 }}>
              PENDING_ADMIN_APPROVAL
            </span>
          </div>
          <div className="table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Data &amp; Pemohon</th>
                  <th>Aksi</th>
                  <th>Alasan &amp; Usulan</th>
                  <th>Keputusan</th>
                </tr>
              </thead>
              <tbody>
                {pendingChangeRequests.map((cr) => (
                  <tr key={cr.id}>
                    <td>
                      <code className="mono-chip">{cr.entity_label || cr.entity_id}</code>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                        Oleh: {cr.requested_by_code || cr.requested_by_email || '-'}
                      </div>
                    </td>
                    <td>
                      <span className={`status-badge ${cr.action === 'DELETE' ? 'badge-error' : 'badge-warning'}`} style={{ marginTop: 0 }}>
                        {cr.action}
                      </span>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div><strong>Alasan:</strong> {cr.reason}</div>
                      {cr.action === 'UPDATE' && cr.proposed_payload && (
                        <div style={{ color: 'var(--text-muted)', marginTop: 3 }}>
                          Usulan: {JSON.stringify(cr.proposed_payload)}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={busyKey === `cr-rev-${cr.id}`}
                          onClick={() => void handleReviewCR(cr, 'approve')}
                        >
                          Setujui (ACC)
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={busyKey === `cr-rev-${cr.id}`}
                          onClick={() => {
                            setCrRejectModal(cr)
                            setCrRejectReason('')
                            setCrRejectError('')
                          }}
                        >
                          Tolak
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showForm && canWrite && activeHasDraft && (
        <div
          className="alert alert-info"
          role="status"
          style={{
            marginBottom: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>
            {draftRestored
              ? 'Draft sementara dipulihkan dari sesi sebelumnya agar input Anda tidak hilang.'
              : 'Draft form otomatis tersimpan sementara sampai Anda berhasil menyimpan.'}
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleClearActiveDraft}
            disabled={Boolean(busyKey)}
          >
            Hapus Draft
          </button>
        </div>
      )}

      {showForm && canWrite && activeSubtab === 'parties' && (
        <form className="dash-form" onSubmit={handleCreateParty}>
          <div className="dash-form-row-3">
            <AppSelect
              className="dash-select"
              value={partyForm.party_type}
              onChange={(e) => setPartyForm((p) => ({ ...p, party_type: e.target.value }))}
            >
              <option value="customer">Customer</option>
              <option value="vendor">Vendor</option>
              <option value="both">Both</option>
              <option value="employee">Employee</option>
            </AppSelect>
            <input
              className="dash-input field-mono"
              placeholder="Kode (CUST-001)"
              value={partyForm.code}
              onChange={(e) => setPartyForm((p) => ({ ...p, code: e.target.value }))}
              required
            />
            <input
              className="dash-input"
              placeholder="Nama pihak"
              value={partyForm.name}
              onChange={(e) => setPartyForm((p) => ({ ...p, name: e.target.value }))}
              required
            />
          </div>
          <div className="dash-form-row">
            <input
              className="dash-input"
              placeholder="Email"
              value={partyForm.email}
              onChange={(e) => setPartyForm((p) => ({ ...p, email: e.target.value }))}
            />
            <input
              className="dash-input"
              placeholder="NPWP / Tax ID"
              value={partyForm.tax_id}
              onChange={(e) => setPartyForm((p) => ({ ...p, tax_id: e.target.value }))}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busyKey === 'party'}>
              {busyKey === 'party' ? 'Menyimpan...' : 'Simpan Pihak'}
            </button>
          </div>
        </form>
      )}

      {showForm && canWrite && activeSubtab === 'documents' && (
        <form className="dash-form" onSubmit={handleCreateDocument}>
          <div className="dash-form-row-4">
            <AppSelect
              className="dash-select"
              value={
                allowedDocTypes.some((opt) => opt.value === docForm.doc_type)
                  ? docForm.doc_type
                  : allowedDocTypes[0]?.value || ''
              }
              onChange={(e) => setDocForm((p) => ({ ...p, doc_type: e.target.value }))}
            >
              {allowedDocTypes.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
            <input
              className="dash-input field-mono"
              placeholder="Nomor (INV-001)"
              value={docForm.doc_number}
              onChange={(e) => setDocForm((p) => ({ ...p, doc_number: e.target.value }))}
              required
            />
            <SearchableSelect
              id="doc-period-id"
              value={docForm.period_id}
              onChange={(val) => {
                setPeriodManualOverride(true)
                setDocForm((p) => ({ ...p, period_id: val }))
                setFieldErrors((prev) => ({ ...prev, doc_period_id: '' }))
              }}
              options={periodOptions}
              loading={loadingLookups}
              required
              placeholder="Pilih Periode Fiskal (Open)..."
              error={fieldErrors.doc_period_id || periodsError}
              onRetry={reloadLookups}
              emptyText="Belum ada periode fiskal open."
              emptyActionLabel={isAdmin ? '+ Buat Periode' : ''}
              onEmptyAction={isAdmin ? () => setQuickModal('period') : undefined}
              showCopyUuid={isAdmin}
              ariaLabel="Periode Fiskal Dokumen"
            />
            <SearchableSelect
              id="doc-party-id"
              value={docForm.party_id}
              onChange={(val) => {
                setDocForm((p) => ({ ...p, party_id: val }))
                setFieldErrors((prev) => ({ ...prev, doc_party_id: '' }))
              }}
              options={docPartyOptions}
              loading={loadingLookups}
              required
              placeholder="Pilih Pihak (Customer/Vendor)..."
              error={fieldErrors.doc_party_id}
              emptyText="Belum ada data pihak."
              emptyActionLabel="Buka Tab Parties"
              onEmptyAction={() => switchSubtab('parties')}
              showCopyUuid={isAdmin}
              ariaLabel="Pihak Dokumen"
            />
          </div>
          <div className="dash-form-row-4">
            <SearchableSelect
              id="doc-account-id"
              value={docForm.account_id}
              onChange={(val) => {
                setDocForm((p) => ({ ...p, account_id: val }))
                setFieldErrors((prev) => ({ ...prev, doc_account_id: '' }))
              }}
              options={docAccountOptions}
              loading={loadingLookups}
              required
              placeholder="Pilih Akun COA (Line)..."
              error={fieldErrors.doc_account_id}
              emptyText="Belum ada akun COA."
              emptyActionLabel={isAdmin ? '+ Buat Akun COA' : ''}
              onEmptyAction={isAdmin ? () => setQuickModal('account') : undefined}
              showCopyUuid={isAdmin}
              ariaLabel="Akun COA Dokumen"
            />
            <input
              className="dash-input"
              placeholder="Deskripsi item"
              value={docForm.description}
              onChange={(e) => setDocForm((p) => ({ ...p, description: e.target.value }))}
            />
            <input
              className="dash-input field-mono"
              placeholder="Harga (mis. 1000.00)"
              value={docForm.unit_price}
              onChange={(e) => setDocForm((p) => ({ ...p, unit_price: e.target.value }))}
              required
            />
            <input
              className="dash-input field-mono"
              placeholder="Pajak (mis. 110.00)"
              value={docForm.tax_amount}
              onChange={(e) => setDocForm((p) => ({ ...p, tax_amount: e.target.value }))}
            />
          </div>
          <div className="dash-form-row">
            <div className="field">
              <label className="field-label" htmlFor="doc-issue-date">Tanggal Terbit</label>
              <input
                id="doc-issue-date"
                type="date"
                className="dash-input"
                value={docForm.issue_date}
                onChange={(e) => setDocForm((p) => ({ ...p, issue_date: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="doc-due-date">Jatuh Tempo</label>
              <input
                id="doc-due-date"
                type="date"
                className="dash-input"
                value={docForm.due_date}
                onChange={(e) => setDocForm((p) => ({ ...p, due_date: e.target.value }))}
                required
              />
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busyKey === 'document'}>
              {busyKey === 'document' ? 'Menyimpan...' : 'Simpan Dokumen'}
            </button>
          </div>
        </form>
      )}

      {showForm && canWrite && activeSubtab === 'payments' && (
        <form className="dash-form" onSubmit={handleCreatePayment}>
          <div className="dash-form-row-4">
            <AppSelect
              className="dash-select"
              value={payForm.direction}
              onChange={(e) => setPayForm((p) => ({ ...p, direction: e.target.value }))}
            >
              <option value="inbound">Inbound (Masuk)</option>
              <option value="outbound">Outbound (Keluar)</option>
            </AppSelect>
            <input
              className="dash-input field-mono"
              placeholder="Nomor (PAY-001)"
              value={payForm.payment_number}
              onChange={(e) => setPayForm((p) => ({ ...p, payment_number: e.target.value }))}
              required
            />
            <SearchableSelect
              id="pay-party-id"
              value={payForm.party_id}
              onChange={(val) => {
                setPayForm((p) => ({ ...p, party_id: val }))
                setFieldErrors((prev) => ({ ...prev, pay_party_id: '' }))
              }}
              options={payPartyOptions}
              loading={loadingLookups}
              required
              placeholder="Pilih Pihak..."
              error={fieldErrors.pay_party_id}
              emptyText="Belum ada data pihak."
              emptyActionLabel="Buka Tab Parties"
              onEmptyAction={() => switchSubtab('parties')}
              showCopyUuid={isAdmin}
              ariaLabel="Pihak Pembayaran"
            />
            <input
              className="dash-input field-mono"
              placeholder="Nominal (mis. 1110.00)"
              value={payForm.amount}
              onChange={(e) => setPayForm((p) => ({ ...p, amount: e.target.value }))}
              required
            />
          </div>
          <div className="dash-form-row-3">
            <input
              type="date"
              className="dash-input"
              value={payForm.payment_date}
              onChange={(e) => setPayForm((p) => ({ ...p, payment_date: e.target.value }))}
            />
            <AppSelect
              className="dash-select"
              value={payForm.method}
              onChange={(e) => setPayForm((p) => ({ ...p, method: e.target.value }))}
            >
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="other">Other</option>
            </AppSelect>
            <input
              className="dash-input"
              placeholder="Referensi transfer"
              value={payForm.reference}
              onChange={(e) => setPayForm((p) => ({ ...p, reference: e.target.value }))}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busyKey === 'payment'}>
              {busyKey === 'payment' ? 'Menyimpan...' : 'Simpan Pembayaran'}
            </button>
          </div>
        </form>
      )}

      {showForm && canWrite && activeSubtab === 'assets' && (
        <form className="dash-form" onSubmit={handleCreateAsset}>
          <div className="dash-form-row-3">
            <input
              className="dash-input field-mono"
              placeholder="Kode aset (FA-001)"
              value={assetForm.asset_code}
              onChange={(e) => setAssetForm((p) => ({ ...p, asset_code: e.target.value }))}
              required
            />
            <input
              className="dash-input"
              placeholder="Nama aset"
              value={assetForm.name}
              onChange={(e) => setAssetForm((p) => ({ ...p, name: e.target.value }))}
              required
            />
            <input
              type="date"
              className="dash-input"
              value={assetForm.acquisition_date}
              onChange={(e) => setAssetForm((p) => ({ ...p, acquisition_date: e.target.value }))}
            />
          </div>
          <div className="dash-form-row-3">
            <SearchableSelect
              id="asset-acct-id"
              label="Akun Aset Tetap"
              value={assetForm.asset_account_id}
              onChange={(val) => {
                setAssetForm((p) => ({ ...p, asset_account_id: val }))
                setFieldErrors((prev) => ({ ...prev, asset_account_id: '' }))
              }}
              options={assetAccountOptions}
              loading={loadingLookups}
              required
              placeholder="Pilih Akun Aset..."
              error={fieldErrors.asset_account_id}
              emptyText="Belum ada akun COA."
              emptyActionLabel={isAdmin ? '+ Buat Akun COA' : ''}
              onEmptyAction={isAdmin ? () => setQuickModal('account') : undefined}
              showCopyUuid={isAdmin}
            />
            <SearchableSelect
              id="asset-exp-id"
              label="Akun Beban Penyusutan"
              value={assetForm.expense_account_id}
              onChange={(val) => {
                setAssetForm((p) => ({ ...p, expense_account_id: val }))
                setFieldErrors((prev) => ({ ...prev, expense_account_id: '' }))
              }}
              options={expenseAccountOptions}
              loading={loadingLookups}
              required
              placeholder="Pilih Akun Beban..."
              error={fieldErrors.expense_account_id}
              emptyText="Belum ada akun COA."
              emptyActionLabel={isAdmin ? '+ Buat Akun COA' : ''}
              onEmptyAction={isAdmin ? () => setQuickModal('account') : undefined}
              showCopyUuid={isAdmin}
            />
            <SearchableSelect
              id="asset-accum-id"
              label="Akun Akumulasi Penyusutan"
              value={assetForm.accum_depr_account_id}
              onChange={(val) => {
                setAssetForm((p) => ({ ...p, accum_depr_account_id: val }))
                setFieldErrors((prev) => ({ ...prev, accum_depr_account_id: '' }))
              }}
              options={accumDeprAccountOptions}
              loading={loadingLookups}
              required
              placeholder="Pilih Akun Akumulasi..."
              error={fieldErrors.accum_depr_account_id}
              emptyText="Belum ada akun COA."
              emptyActionLabel={isAdmin ? '+ Buat Akun COA' : ''}
              onEmptyAction={isAdmin ? () => setQuickModal('account') : undefined}
              showCopyUuid={isAdmin}
            />
          </div>
          <div className="dash-form-row-3">
            <input
              className="dash-input field-mono"
              placeholder="Biaya perolehan (mis. 240000.00)"
              value={assetForm.acquisition_cost}
              onChange={(e) => setAssetForm((p) => ({ ...p, acquisition_cost: e.target.value }))}
              required
            />
            <input
              className="dash-input field-mono"
              placeholder="Nilai sisa (0.00)"
              value={assetForm.salvage_value}
              onChange={(e) => setAssetForm((p) => ({ ...p, salvage_value: e.target.value }))}
            />
            <input
              type="number"
              min="1"
              className="dash-input"
              placeholder="Masa manfaat (bulan)"
              value={assetForm.useful_life_months}
              onChange={(e) => setAssetForm((p) => ({ ...p, useful_life_months: e.target.value }))}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busyKey === 'asset'}>
              {busyKey === 'asset' ? 'Menyimpan...' : 'Simpan Aset Tetap'}
            </button>
          </div>
        </form>
      )}

      {rows.length === 0 ? (
        <div className="empty-state">
          {loading ? 'Memuat data sub-ledger...' : 'Belum ada data pada tab ini.'}
        </div>
      ) : (
        <div className="table-wrap">
          {activeSubtab === 'documents' && (
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Nomor</th>
                  <th>Tipe</th>
                  <th>Jatuh Tempo</th>
                  <th>Status Workflow</th>
                  <th className="num">Total</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const pendingCR = pendingCRByEntity[d.id] || null
                  const rejectedCR = latestRejectedCRByEntity[d.id] || null
                  return (
                    <tr key={d.id}>
                      <td>
                        <code className="mono-chip">{d.doc_number}</code>
                        {pendingCR && (
                          <div style={{ fontSize: 11, color: '#b45309', marginTop: 3 }}>
                            Pengajuan {pendingCR.action} menunggu ACC Admin
                          </div>
                        )}
                        {!pendingCR && rejectedCR && (
                          <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 3 }}>
                            Ditolak Admin: {rejectedCR.rejection_reason || '-'}
                          </div>
                        )}
                      </td>
                      <td>{d.doc_type}</td>
                      <td>{formatDateID(d.due_date)}</td>
                      <td>
                        <span className="status-badge badge-info" style={{ marginTop: 0, marginBottom: 4 }}>
                          {displayLabel(d.status)}
                        </span>
                        {renderWorkflowCell(d)}
                        {pendingCR && (
                          <div style={{ marginTop: 4 }}>
                            <span className="status-badge badge-warning" style={{ marginTop: 0, fontSize: 10 }}>
                              PENDING_ADMIN_APPROVAL
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="num">{formatMinorUnit(d.total_amount, d.currency)}</td>
                      <td>
                        {renderWorkflowActions(d)}
                        {canWrite && d.status === 'draft' && normalizeWorkflowStatus(d) === 'approved_posted' && !pendingCR && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ marginTop: 4 }}
                            disabled={busyKey === `issue-${d.id}`}
                            onClick={() => handleIssueDocument(d.id)}
                          >
                            {busyKey === `issue-${d.id}` ? 'Memproses...' : 'Terbitkan'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {activeSubtab === 'payments' && (
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Nomor</th>
                  <th>Arah</th>
                  <th>Tanggal</th>
                  <th>Metode</th>
                  <th>Status Workflow</th>
                  <th className="num">Nominal</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const pendingCR = pendingCRByEntity[p.id] || null
                  const rejectedCR = latestRejectedCRByEntity[p.id] || null
                  return (
                    <tr key={p.id}>
                      <td>
                        <code className="mono-chip">{p.payment_number}</code>
                        {pendingCR && (
                          <div style={{ fontSize: 11, color: '#b45309', marginTop: 3 }}>
                            PENDING_ADMIN_APPROVAL ({pendingCR.action})
                          </div>
                        )}
                        {!pendingCR && rejectedCR && (
                          <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 3 }}>
                            Ditolak Admin: {rejectedCR.rejection_reason || '-'}
                          </div>
                        )}
                      </td>
                      <td>{p.direction}</td>
                      <td>{formatDateID(p.payment_date)}</td>
                      <td>{p.method}</td>
                      <td>{renderWorkflowCell(p)}</td>
                      <td className="num">{formatMinorUnit(p.amount, p.currency)}</td>
                      <td>{renderWorkflowActions(p)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {activeSubtab === 'parties' && (
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama</th>
                  <th>Tipe</th>
                  <th>Email</th>
                  <th>Status Workflow</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const pendingCR = pendingCRByEntity[p.id] || null
                  const rejectedCR = latestRejectedCRByEntity[p.id] || null
                  return (
                    <tr key={p.id}>
                      <td>
                        <code className="mono-chip">{p.code}</code>
                      </td>
                      <td>
                        {p.name}
                        {pendingCR && (
                          <div style={{ fontSize: 11, color: '#b45309', marginTop: 3 }}>
                            PENDING_ADMIN_APPROVAL ({pendingCR.action})
                          </div>
                        )}
                        {!pendingCR && rejectedCR && (
                          <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 3 }}>
                            Ditolak Admin: {rejectedCR.rejection_reason || '-'}
                          </div>
                        )}
                      </td>
                      <td>{p.party_type}</td>
                      <td>{p.email || '-'}</td>
                      <td>
                        <span
                          className={`status-badge ${p.is_active ? 'badge-success' : 'badge-error'}`}
                          style={{ marginTop: 0, marginBottom: 4 }}
                        >
                          {p.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                        {renderWorkflowCell(p)}
                      </td>
                      <td>{renderWorkflowActions(p)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {activeSubtab === 'assets' && (
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama Aset</th>
                  <th>Tanggal Perolehan</th>
                  <th>Umur (Bulan)</th>
                  <th className="num">Nilai Perolehan</th>
                  <th>Status Workflow</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const pendingCR = pendingCRByEntity[a.id] || null
                  const rejectedCR = latestRejectedCRByEntity[a.id] || null
                  return (
                    <tr key={a.id}>
                      <td>
                        <code className="mono-chip">{a.asset_code}</code>
                      </td>
                      <td>
                        {a.name}
                        {pendingCR && (
                          <div style={{ fontSize: 11, color: '#b45309', marginTop: 3 }}>
                            PENDING_ADMIN_APPROVAL ({pendingCR.action})
                          </div>
                        )}
                        {!pendingCR && rejectedCR && (
                          <div style={{ fontSize: 11, color: '#b91c1c', marginTop: 3 }}>
                            Ditolak Admin: {rejectedCR.rejection_reason || '-'}
                          </div>
                        )}
                      </td>
                      <td>{formatDateID(a.acquisition_date)}</td>
                      <td>{a.useful_life_months}</td>
                      <td className="num">{formatMinorUnit(a.acquisition_cost)}</td>
                      <td>
                        <span className="status-badge badge-success" style={{ marginTop: 0, marginBottom: 4 }}>
                          {displayLabel(a.status)}
                        </span>
                        {renderWorkflowCell(a)}
                      </td>
                      <td>{renderWorkflowActions(a)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {proposalModal && (
        <div
          className="quick-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Pengajuan Perubahan Sub-Ledger"
        >
          <div className="quick-modal-card">
            <div className="dash-card-head" style={{ marginBottom: 12 }}>
              <h3 className="dash-card-title" style={{ fontSize: 16 }}>
                Ajukan {proposalModal.action === 'DELETE' ? 'Hapus' : 'Edit'} —{' '}
                <code className="mono-chip">{labelForSubledgerRow(activeSubtab, proposalModal.row)}</code>
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setProposalModal(null)}
              >
                Tutup
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
              Perubahan tidak langsung menimpa/menghapus data aktif. Pengajuan dikirim ke Admin
              dengan status <strong>PENDING_ADMIN_APPROVAL</strong>.
            </p>
            {proposalError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
                {proposalError}
              </div>
            )}
            <form className="dash-form" onSubmit={handleSubmitProposal}>
              {proposalModal.action === 'UPDATE' && (
                <div className="field">
                  <label className="field-label" htmlFor="sl-cr-label">
                    {activeSubtab === 'documents'
                      ? 'Nomor Dokumen Usulan'
                      : activeSubtab === 'payments'
                        ? 'Referensi Pembayaran Usulan'
                        : 'Nama Usulan'}
                  </label>
                  <input
                    id="sl-cr-label"
                    className="dash-input"
                    value={proposalLabel}
                    onChange={(e) => setProposalLabel(e.target.value)}
                    required
                  />
                </div>
              )}
              <div className="field">
                <label className="field-label" htmlFor="sl-cr-reason">Alasan Pengajuan (Wajib)</label>
                <textarea
                  id="sl-cr-reason"
                  className="dash-input"
                  rows={3}
                  placeholder="Jelaskan alasan edit/hapus untuk persetujuan Admin."
                  value={proposalReason}
                  onChange={(e) => {
                    setProposalReason(e.target.value)
                    if (proposalError) setProposalError('')
                  }}
                  required
                  autoFocus
                />
              </div>
              <div className="table-actions">
                <button
                  type="submit"
                  className={proposalModal.action === 'DELETE' ? 'btn btn-danger' : 'btn btn-primary'}
                  disabled={busyKey === `cr-${proposalModal.row.id}`}
                >
                  {busyKey === `cr-${proposalModal.row.id}` ? 'Mengirim...' : 'Kirim ke Admin (ACC)'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setProposalModal(null)}
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {crRejectModal && (
        <div
          className="quick-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tolak Pengajuan Supervisor"
        >
          <div className="quick-modal-card">
            <div className="dash-card-head" style={{ marginBottom: 12 }}>
              <h3 className="dash-card-title" style={{ fontSize: 16 }}>
                Tolak Pengajuan {crRejectModal.action} —{' '}
                <code className="mono-chip">{crRejectModal.entity_label || crRejectModal.entity_id}</code>
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setCrRejectModal(null)}
              >
                Tutup
              </button>
            </div>
            {crRejectError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
                {crRejectError}
              </div>
            )}
            <form
              className="dash-form"
              onSubmit={async (e) => {
                e.preventDefault()
                const ok = await handleReviewCR(crRejectModal, 'reject', crRejectReason)
                if (ok) {
                  setCrRejectModal(null)
                  setCrRejectReason('')
                }
              }}
            >
              <div className="field">
                <label className="field-label" htmlFor="sl-cr-reject-reason">
                  Alasan Penolakan (Wajib)
                </label>
                <textarea
                  id="sl-cr-reject-reason"
                  className="dash-input"
                  rows={3}
                  placeholder="Alasan ini akan terlihat oleh Supervisor yang mengajukan."
                  value={crRejectReason}
                  onChange={(e) => {
                    setCrRejectReason(e.target.value)
                    if (crRejectError) setCrRejectError('')
                  }}
                  required
                  autoFocus
                />
              </div>
              <div className="table-actions">
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={busyKey === `cr-rev-${crRejectModal.id}`}
                >
                  Konfirmasi Tolak
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setCrRejectModal(null)}
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {wfNoteModal && (
        <div
          className="quick-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Aksi Workflow Sub-Ledger"
        >
          <div className="quick-modal-card">
            <div className="dash-card-head" style={{ marginBottom: 12 }}>
              <h3 className="dash-card-title" style={{ fontSize: 16 }}>
                {wfNoteModal.mode === 'revision'
                  ? 'Minta Revisi ke Staff'
                  : wfNoteModal.mode === 'reject'
                    ? 'Reject Pengajuan'
                    : 'Ajukan ke Admin'}{' '}
                — <code className="mono-chip">{labelForSubledgerRow(activeSubtab, wfNoteModal.row)}</code>
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setWfNoteModal(null)}
              >
                Tutup
              </button>
            </div>
            {wfNoteError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
                {wfNoteError}
              </div>
            )}
            <form className="dash-form" onSubmit={handleConfirmWfNoteModal}>
              <div className="field">
                <label className="field-label" htmlFor="sl-wf-note">
                  {wfNoteModal.mode === 'revision'
                    ? 'Catatan Revisi (Wajib)'
                    : wfNoteModal.mode === 'reject'
                      ? 'Alasan Penolakan (Wajib)'
                      : 'Ringkasan / Catatan untuk Admin (Opsional)'}
                </label>
                <textarea
                  id="sl-wf-note"
                  className="dash-input"
                  rows={3}
                  value={wfNoteText}
                  onChange={(e) => {
                    setWfNoteText(e.target.value)
                    if (wfNoteError) setWfNoteError('')
                  }}
                  required={wfNoteModal.mode !== 'submit_admin'}
                  autoFocus
                />
              </div>
              <div className="table-actions">
                <button
                  type="submit"
                  className={wfNoteModal.mode === 'reject' ? 'btn btn-danger' : 'btn btn-primary'}
                  disabled={busyKey === `wf-note-${wfNoteModal.row.id}`}
                >
                  {wfNoteModal.mode === 'revision'
                    ? 'Kirim Permintaan Revisi'
                    : wfNoteModal.mode === 'reject'
                      ? 'Konfirmasi Reject'
                      : 'Ajukan ke Admin'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setWfNoteModal(null)}
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editModal && (
        <div
          className="quick-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Koreksi Data Sub-Ledger"
        >
          <div className="quick-modal-card">
            <div className="dash-card-head" style={{ marginBottom: 12 }}>
              <h3 className="dash-card-title" style={{ fontSize: 16 }}>
                {isSupervisor || isAdmin ? 'Koreksi Data' : 'Edit Draft'} —{' '}
                <code className="mono-chip">{labelForSubledgerRow(activeSubtab, editModal.row)}</code>{' '}
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  (v{editModal.row.version || 1})
                </span>
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setEditModal(null)}
              >
                Tutup
              </button>
            </div>
            {editError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
                {editError}
              </div>
            )}
            <form className="dash-form" onSubmit={handleSaveEditModal}>
              {Object.entries(editModal.values).map(([k, val]) => (
                <div className="field" key={k}>
                  <label className="field-label" htmlFor={`sl-edit-${k}`}>
                    {displayLabel(k)}
                  </label>
                  <input
                    id={`sl-edit-${k}`}
                    className="dash-input"
                    value={val}
                    onChange={(e) =>
                      setEditModal((prev) => ({
                        ...prev,
                        values: { ...prev.values, [k]: e.target.value },
                      }))
                    }
                  />
                </div>
              ))}
              <div className="field">
                <label className="field-label" htmlFor="sl-edit-note">
                  Ringkasan Koreksi (Audit Trail)
                </label>
                <input
                  id="sl-edit-note"
                  className="dash-input"
                  placeholder="Contoh: Koreksi nominal pajak sesuai faktur"
                  value={editModal.note}
                  onChange={(e) => setEditModal((prev) => ({ ...prev, note: e.target.value }))}
                />
              </div>
              <div className="table-actions">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busyKey === `edit-${editModal.row.id}`}
                >
                  {busyKey === `edit-${editModal.row.id}` ? 'Menyimpan...' : 'Simpan Koreksi'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setEditModal(null)}
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {revModal && (
        <div
          className="quick-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Riwayat Revisi Sub-Ledger"
        >
          <div className="quick-modal-card" style={{ maxWidth: 680 }}>
            <div className="dash-card-head" style={{ marginBottom: 12 }}>
              <h3 className="dash-card-title" style={{ fontSize: 16 }}>
                Riwayat Revisi —{' '}
                <code className="mono-chip">{labelForSubledgerRow(activeSubtab, revModal.row)}</code>
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setRevModal(null)}
              >
                Tutup
              </button>
            </div>
            {revModal.loading && <div className="empty-state">Memuat riwayat revisi...</div>}
            {revModal.error && (
              <div className="alert alert-error" role="alert">
                {revModal.error}
              </div>
            )}
            {!revModal.loading && !revModal.error && revModal.items.length === 0 && (
              <div className="empty-state">Belum ada riwayat revisi atau koreksi.</div>
            )}
            {!revModal.loading && revModal.items.length > 0 && (
              <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Versi / Aksi</th>
                      <th>Aktor</th>
                      <th>Status</th>
                      <th>Perubahan / Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revModal.items.map((rev) => (
                      <tr key={rev.id}>
                        <td>
                          <strong>v{rev.version}</strong> · {displayLabel(rev.action)}
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {rev.created_at ? new Date(rev.created_at).toLocaleString('id-ID') : '-'}
                          </div>
                        </td>
                        <td>
                          <code className="mono-chip">{rev.actor_code}</code>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {displayLabel(rev.actor_role)}
                          </div>
                        </td>
                        <td style={{ fontSize: 11 }}>
                          {rev.from_status ? displayLabel(rev.from_status) : '-'} →{' '}
                          <strong>{rev.to_status ? displayLabel(rev.to_status) : '-'}</strong>
                        </td>
                        <td style={{ fontSize: 11 }}>
                          {rev.note && <div><strong>Catatan:</strong> {rev.note}</div>}
                          {rev.changes && Object.keys(rev.changes).length > 0 && (
                            <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                              {Object.entries(rev.changes).map(([field, diff]) => (
                                <li key={field}>
                                  <strong>{field}:</strong> {String(diff?.before ?? '-')} →{' '}
                                  {String(diff?.after ?? '-')}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <QuickMasterModal
        mode={quickModal}
        idToken={idToken}
        onClose={() => setQuickModal('')}
        onCreated={async (type, created) => {
          await reloadLookups()
          if (type === 'period' && created?.id) {
            setPeriodManualOverride(true)
            setDocForm((prev) => ({ ...prev, period_id: created.id }))
          } else if (type === 'account' && created?.id) {
            if (activeSubtab === 'documents') {
              setDocForm((prev) => ({ ...prev, account_id: created.id }))
            }
          }
        }}
      />
    </section>
  )
}
