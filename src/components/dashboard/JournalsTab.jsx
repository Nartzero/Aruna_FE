import { displayLabel } from '../../utils/displayLabel'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  approveJournal,
  createJournalDraft,
  deleteJournal,
  getJournal,
  listJournals,
  reverseJournal,
  submitJournal,
  updateJournalDraft,
} from '../../services/apiService'
import {
  formatAccountOptions,
  formatPeriodOptions,
  useLookupOptions,
} from '../../hooks/useLookupOptions'
import {
  formatDateID,
  formatMinorUnit,
  parseDecimalToMinor,
} from '../../utils/money'
import { getEffectiveRole, getJournalPermissions } from '../../utils/rbac'
import { isValidUuid, pickMatchingOpenPeriod } from '../../utils/uuid'
import QuickMasterModal from '../common/QuickMasterModal'
import SearchableSelect from '../common/SearchableSelect'

const STATUS_BADGE = {
  draft: 'badge-info',
  pending_review: 'badge-warning',
  posted: 'badge-success',
  rejected: 'badge-warning',
  needs_revision: 'badge-warning',
  reversed: 'badge-info',
}

const EMPTY_LINE = { account_id: '', description: '', debit: '', credit: '' }
const JOURNAL_DRAFT_PREFIX = 'aruna_journal_draft:'

function getJournalDraftKey(companyId, editId) {
  return `${JOURNAL_DRAFT_PREFIX}${companyId || 'default'}:${editId || 'new'}`
}

function minorToDecimalInput(value) {
  const num = Number(value || 0)
  if (!Number.isFinite(num) || num <= 0) return ''
  return (num / 100).toFixed(2)
}

function isNeedsRevisionStatus(status) {
  const s = String(status || '').trim().toLowerCase()
  return s === 'rejected' || s === 'needs_revision'
}

function getReviewNote(journal) {
  return String(journal?.review_note || journal?.rejection_reason || '').trim()
}

function getStatusLabel(status) {
  if (isNeedsRevisionStatus(status)) return 'Perlu Revisi'
  return displayLabel(status)
}

function readJournalDraft(key) {
  try {
    const raw = window.sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed
  } catch {
    return null
  }
}

function writeJournalDraft(key, data) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(data))
  } catch {
    // Abaikan error jika sessionStorage tidak tersedia atau penuh.
  }
}

function removeJournalDraft(key) {
  try {
    window.sessionStorage.removeItem(key)
  } catch {
    // Abaikan error jika sessionStorage diblokir.
  }
}

function getDefaultHeader(periodId = '') {
  return {
    period_id: periodId,
    journal_number: '',
    entry_date: new Date().toISOString().slice(0, 10),
    description: '',
  }
}

export default function JournalsTab({ idToken, session }) {
  const isAdmin = getEffectiveRole(session) === 'admin'
  const companyId = session?.companyId || session?.member?.company_id || ''
  const userCode = String(
    session?.member?.user_code || session?.profile?.user_code || '',
  ).trim()
  const hasToken = Boolean(idToken)
  const idTokenRef = useRef(idToken)
  useEffect(() => {
    idTokenRef.current = idToken
  }, [idToken])

  const perms = getJournalPermissions(session)
  const [journals, setJournals] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showCreate, setShowCreate] = useState(() =>
    Boolean(readJournalDraft(getJournalDraftKey(companyId, 'new'))),
  )
  const [editingJournal, setEditingJournal] = useState(null)
  const [loadingEditId, setLoadingEditId] = useState('')
  const [busyId, setBusyId] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [quickModal, setQuickModal] = useState('')
  const [periodManualOverride, setPeriodManualOverride] = useState(false)
  const [reviewFilter, setReviewFilter] = useState('all')
  const [revisionModal, setRevisionModal] = useState(null)
  const [revisionNote, setRevisionNote] = useState('')
  const [revisionError, setRevisionError] = useState('')

  const {
    periods,
    accounts,
    loadingLookups,
    reloadLookups,
  } = useLookupOptions(idToken, {
    needPeriods: true,
    periodStatus: 'open',
    needAccounts: true,
  })
  const periodOptions = useMemo(() => formatPeriodOptions(periods), [periods])
  const accountOptions = useMemo(() => formatAccountOptions(accounts), [accounts])

  const [header, setHeader] = useState(() => {
    const saved = readJournalDraft(getJournalDraftKey(companyId, 'new'))
    return saved?.header ? { ...getDefaultHeader(), ...saved.header } : getDefaultHeader()
  })
  const [lines, setLines] = useState(() => {
    const saved = readJournalDraft(getJournalDraftKey(companyId, 'new'))
    return Array.isArray(saved?.lines) && saved.lines.length >= 2
      ? saved.lines
      : [{ ...EMPTY_LINE }, { ...EMPTY_LINE }]
  })

  // Persist draft sementara ke sessionStorage (aman saat refresh / gangguan sesi)
  useEffect(() => {
    const key = getJournalDraftKey(companyId, editingJournal?.id || 'new')
    const hasContent =
      Boolean(header.journal_number?.trim() || header.description?.trim()) ||
      lines.some((l) => l.account_id || l.description || l.debit || l.credit)
    if (hasContent && showCreate) {
      writeJournalDraft(key, { header, lines })
    } else if (!hasContent && !editingJournal) {
      removeJournalDraft(key)
    }
  }, [companyId, editingJournal, header, lines, showCreate])

  const myRevisionItems = useMemo(() => {
    if (!userCode) return []
    return journals.filter(
      (j) =>
        isNeedsRevisionStatus(j.status) &&
        j.created_by_code &&
        String(j.created_by_code).toUpperCase() === userCode.toUpperCase(),
    )
  }, [journals, userCode])

  const pendingReviewItems = useMemo(
    () => journals.filter((j) => String(j.status || '').toLowerCase() === 'pending_review'),
    [journals],
  )

  const displayedJournals = useMemo(() => {
    if (reviewFilter === 'pending_review') return pendingReviewItems
    return journals
  }, [journals, pendingReviewItems, reviewFilter])

  const loadJournals = useCallback(async () => {
    const token = idTokenRef.current
    if (!hasToken || !token) return
    setLoading(true)
    setError('')
    const res = await listJournals(token)
    setLoading(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setJournals(Array.isArray(res.data) ? res.data : [])
  }, [hasToken])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadJournals()
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadJournals])

  useEffect(() => {
    if (periodManualOverride || periods.length === 0) return
    const matchedId = pickMatchingOpenPeriod(periods, header.entry_date)
    if (matchedId && matchedId !== header.period_id) {
      const timer = window.setTimeout(() => {
        setHeader((prev) => ({ ...prev, period_id: matchedId }))
      }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [periods, header.entry_date, header.period_id, periodManualOverride])

  function updateLine(index, field, value) {
    setLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, [field]: value } : line)),
    )
  }

  function addLine() {
    setLines((prev) => [...prev, { ...EMPTY_LINE }])
  }

  function removeLine(index) {
    if (lines.length <= 2) return
    setLines((prev) => prev.filter((_, i) => i !== index))
  }

  const lineTotals = lines.reduce(
    (acc, line) => {
      const d = parseDecimalToMinor(line.debit)
      const c = parseDecimalToMinor(line.credit)
      if (d === null || c === null) return { ...acc, invalid: true }
      return { debit: acc.debit + d, credit: acc.credit + c, invalid: acc.invalid }
    },
    { debit: 0, credit: 0, invalid: false },
  )
  const isBalanced =
    !lineTotals.invalid && lineTotals.debit > 0 && lineTotals.debit === lineTotals.credit

  async function handleStartEdit(journal) {
    setError('')
    setNotice('')
    setFieldErrors({})
    setLoadingEditId(journal.id)
    const detailRes = await getJournal({ idToken: idTokenRef.current, journalId: journal.id })
    setLoadingEditId('')

    const source = detailRes.ok && detailRes.data ? detailRes.data : journal
    const draftKey = getJournalDraftKey(companyId, source.id)
    const savedDraft = readJournalDraft(draftKey)
    const sourceLines = Array.isArray(source.lines) && source.lines.length >= 2
      ? source.lines.map((l) => ({
          account_id: l.account_id || '',
          description: l.description || '',
          debit: minorToDecimalInput(l.debit),
          credit: minorToDecimalInput(l.credit),
        }))
      : [{ ...EMPTY_LINE }, { ...EMPTY_LINE }]

    setEditingJournal(source)
    setPeriodManualOverride(Boolean(source.period_id))
    setHeader(
      savedDraft?.header
        ? { ...getDefaultHeader(source.period_id), ...savedDraft.header }
        : {
            period_id: source.period_id || '',
            journal_number: source.journal_number || '',
            entry_date: String(source.entry_date || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
            description: source.description || '',
          },
    )
    setLines(
      Array.isArray(savedDraft?.lines) && savedDraft.lines.length >= 2
        ? savedDraft.lines
        : sourceLines,
    )
    setShowCreate(true)
  }

  function handleResetToNew() {
    setEditingJournal(null)
    setFieldErrors({})
    setPeriodManualOverride(false)
    const saved = readJournalDraft(getJournalDraftKey(companyId, 'new'))
    if (saved?.header) {
      setHeader({ ...getDefaultHeader(), ...saved.header })
      setLines(
        Array.isArray(saved.lines) && saved.lines.length >= 2
          ? saved.lines
          : [{ ...EMPTY_LINE }, { ...EMPTY_LINE }],
      )
    } else {
      setHeader(getDefaultHeader(header.period_id))
      setLines([{ ...EMPTY_LINE }, { ...EMPTY_LINE }])
    }
  }

  async function handleSaveJournal(event, { resubmit = false } = {}) {
    event?.preventDefault()
    setError('')
    setNotice('')

    if (!isValidUuid(header.period_id) || !header.journal_number.trim()) {
      setFieldErrors(
        !isValidUuid(header.period_id) ? { period_id: 'Pilih periode fiskal open yang valid.' } : {},
      )
      setError('Periode Fiskal dan Nomor Jurnal wajib diisi.')
      return
    }
    if (!isBalanced) {
      setError('Baris jurnal wajib valid, lebih dari 0, dan total Debit harus sama dengan Kredit.')
      return
    }

    const mappedLines = lines.map((line) => ({
      account_id: line.account_id.trim(),
      description: line.description.trim(),
      debit: parseDecimalToMinor(line.debit) ?? 0,
      credit: parseDecimalToMinor(line.credit) ?? 0,
    }))
    const invalidLineIdx = mappedLines.findIndex((l) => !isValidUuid(l.account_id))
    if (invalidLineIdx !== -1) {
      setFieldErrors({ [`line_${invalidLineIdx}`]: 'Pilih akun COA yang valid.' })
      setError(`Setiap baris jurnal wajib memiliki Akun COA yang valid (baris ${invalidLineIdx + 1}).`)
      return
    }
    setFieldErrors({})

    const payload = {
      period_id: header.period_id.trim(),
      journal_number: header.journal_number.trim(),
      entry_date: `${header.entry_date}T00:00:00Z`,
      description: header.description.trim(),
      lines: mappedLines,
    }

    const token = idTokenRef.current
    setBusyId(editingJournal ? (resubmit ? 'update-submit' : 'update') : 'create')
    const res = editingJournal
      ? await updateJournalDraft({
          idToken: token,
          journalId: editingJournal.id,
          payload,
        })
      : await createJournalDraft({
          idToken: token,
          payload,
        })

    if (!res.ok) {
      setBusyId('')
      setError(res.error)
      return
    }

    const savedId = res.data?.id || editingJournal?.id || ''
    removeJournalDraft(getJournalDraftKey(companyId, editingJournal?.id || 'new'))

    if (editingJournal && resubmit && savedId) {
      const submitRes = await submitJournal({ idToken: token, journalId: savedId })
      setBusyId('')
      if (!submitRes.ok) {
        setError(`Perubahan tersimpan, namun gagal mengajukan ulang: ${submitRes.error}`)
        await loadJournals()
        return
      }
      setNotice(`Revisi jurnal ${res.data?.journal_number || header.journal_number} disimpan & diajukan ulang (pending_review).`)
    } else {
      setBusyId('')
      setNotice(
        editingJournal
          ? `Perubahan jurnal ${res.data?.journal_number || header.journal_number} berhasil disimpan.`
          : `Draft jurnal ${res.data?.journal_number || header.journal_number} berhasil dibuat.`,
      )
    }

    setEditingJournal(null)
    setShowCreate(false)
    setHeader(getDefaultHeader(header.period_id))
    setLines([{ ...EMPTY_LINE }, { ...EMPTY_LINE }])
    await loadJournals()
  }

  async function handleSubmit(journalId) {
    setError('')
    setNotice('')
    setBusyId(journalId)
    const res = await submitJournal({ idToken: idTokenRef.current, journalId })
    setBusyId('')
    if (!res.ok) {
      setError(res.error)
      return
    }
    setNotice('Jurnal diajukan ke status pending_review.')
    await loadJournals()
  }

  async function handleApprove(journalId, decision, noteOverride = '') {
    const cleanNote = String(noteOverride || '').trim()
    if (decision === 'rejected' && !cleanNote) {
      setRevisionError('Catatan koreksi wajib diisi sebelum meminta revisi.')
      return false
    }
    setError('')
    setNotice('')
    setBusyId(journalId)
    const res = await approveJournal({
      idToken: idTokenRef.current,
      journalId,
      decision,
      reason: cleanNote,
      reviewNote: cleanNote,
    })
    setBusyId('')
    if (!res.ok) {
      setError(res.error)
      return false
    }
    setNotice(
      decision === 'rejected'
        ? 'Jurnal dikembalikan dengan status Perlu Revisi dan catatan koreksi tersimpan.'
        : `ACC / persetujuan tercatat. Status terbaru: ${getStatusLabel(res.data?.status || '-')}.`,
    )
    await loadJournals()
    return true
  }

  function openRevisionModal(journal) {
    setRevisionModal(journal)
    setRevisionNote('')
    setRevisionError('')
  }

  async function handleConfirmRevision(event) {
    event.preventDefault()
    if (!revisionModal) return
    if (!revisionNote.trim()) {
      setRevisionError('Catatan koreksi wajib diisi agar pembuat jurnal mengetahui bagian yang harus diperbaiki.')
      return
    }
    setRevisionError('')
    const ok = await handleApprove(revisionModal.id, 'rejected', revisionNote)
    if (ok) {
      setRevisionModal(null)
      setRevisionNote('')
    }
  }

  async function handleDelete(journal) {
    const label = String(journal.status || '').toLowerCase() === 'draft' ? 'draft' : 'jurnal non-posted'
    if (!window.confirm(`Hapus ${label} ${journal.journal_number}? Tindakan ini tidak dapat dibatalkan.`)) {
      return
    }
    setError('')
    setNotice('')
    setBusyId(journal.id)
    const res = await deleteJournal({ idToken: idTokenRef.current, journalId: journal.id })
    setBusyId('')
    if (!res.ok) {
      setError(res.error)
      return
    }
    removeJournalDraft(getJournalDraftKey(companyId, journal.id))
    setNotice(`Jurnal ${journal.journal_number} berhasil dihapus.`)
    if (editingJournal?.id === journal.id) {
      setEditingJournal(null)
      setShowCreate(false)
    }
    await loadJournals()
  }

  async function handleReverse(journal) {
    const reversalNumber = window.prompt(
      `Nomor jurnal pembalik untuk ${journal.journal_number}:`,
      `REV-${journal.journal_number}`,
    )
    if (!reversalNumber?.trim()) return
    setError('')
    setNotice('')
    setBusyId(journal.id)
    const res = await reverseJournal({
      idToken: idTokenRef.current,
      journalId: journal.id,
      reversalNumber,
    })
    setBusyId('')
    if (!res.ok) {
      setError(res.error)
      return
    }
    setNotice(`Jurnal pembalik ${reversalNumber.trim()} berhasil dibuat.`)
    await loadJournals()
  }

  return (
    <>
      <section className="dash-card">
        <div className="dash-card-head">
          <div>
            <h2 className="dash-card-title">Buku Besar & Dual-Approval</h2>
          </div>
          <div className="table-actions">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={loadJournals}
              disabled={loading}
            >
              {loading ? 'Memuat...' : 'Muat Ulang'}
            </button>
            {perms.canCreate && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  if (showCreate) {
                    setShowCreate(false)
                    setEditingJournal(null)
                  } else {
                    handleResetToNew()
                    setShowCreate(true)
                  }
                }}
              >
                {showCreate ? 'Tutup Form' : '+ Draft Jurnal'}
              </button>
            )}
          </div>
        </div>

        {myRevisionItems.length > 0 && (
          <div className="alert alert-warning" role="status" style={{ marginBottom: 0 }}>
            <strong>Perlu Revisi ({myRevisionItems.length}):</strong> Terdapat jurnal milik Anda yang
            dikembalikan oleh reviewer. Klik <strong>Ubah Data</strong> pada baris terkait untuk
            memperbaiki catatan koreksi lalu ajukan ulang.
          </div>
        )}

        {perms.canApprove && (
          <div className="table-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div className="subtabs" role="tablist" aria-label="Filter antrean jurnal" style={{ margin: 0 }}>
              <button
                type="button"
                role="tab"
                aria-selected={reviewFilter === 'all'}
                className={`subtab ${reviewFilter === 'all' ? 'active' : ''}`}
                onClick={() => setReviewFilter('all')}
              >
                Semua ({journals.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={reviewFilter === 'pending_review'}
                className={`subtab ${reviewFilter === 'pending_review' ? 'active' : ''}`}
                onClick={() => setReviewFilter('pending_review')}
              >
                Antrean Review ({pendingReviewItems.length})
              </button>
            </div>
            {getEffectiveRole(session) === 'supervisor' && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Mode Supervisor: Anda dapat membuat/mengedit draft milik sendiri; koreksi isi data Staff dilakukan melalui <strong>Minta Revisi</strong>.
              </span>
            )}
            {!perms.canCreate && getEffectiveRole(session) !== 'supervisor' && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Mode Checker: perubahan nominal/akun dilakukan melalui <strong>Minta Revisi</strong>.
              </span>
            )}
          </div>
        )}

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

        {showCreate && perms.canCreate && (
          <form className="dash-form" onSubmit={(e) => handleSaveJournal(e, { resubmit: false })}>
            {editingJournal && (
              <div className="alert alert-warning" role="status" style={{ marginBottom: 8 }}>
                <div>
                  <strong>Mode Revisi:</strong> Mengubah jurnal{' '}
                  <code className="mono-chip">{editingJournal.journal_number}</code>
                </div>
                {getReviewNote(editingJournal) && (
                  <div style={{ marginTop: 4, fontSize: 12.5 }}>
                    Catatan koreksi admin: {getReviewNote(editingJournal)}
                  </div>
                )}
              </div>
            )}
            <div className="dash-form-row-4">
              <SearchableSelect
                id="jv-period"
                label="Periode Fiskal"
                value={header.period_id}
                onChange={(val) => {
                  setPeriodManualOverride(true)
                  setHeader((prev) => ({ ...prev, period_id: val }))
                  setFieldErrors((prev) => ({ ...prev, period_id: '' }))
                }}
                options={periodOptions}
                loading={loadingLookups}
                required
                placeholder="Pilih Periode (Open)..."
                error={fieldErrors.period_id}
                emptyText="Belum ada periode fiskal open."
                emptyActionLabel={isAdmin ? '+ Buat Periode' : ''}
                onEmptyAction={isAdmin ? () => setQuickModal('period') : undefined}
                showCopyUuid={isAdmin}
              />
              <div className="field">
                <label className="field-label" htmlFor="jv-num">
                  Nomor Jurnal
                </label>
                <input
                  id="jv-num"
                  className="dash-input field-mono"
                  placeholder="JV-2026-001"
                  value={header.journal_number}
                  onChange={(e) =>
                    setHeader((prev) => ({ ...prev, journal_number: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="jv-date">
                  Tanggal
                </label>
                <input
                  id="jv-date"
                  type="date"
                  className="dash-input"
                  value={header.entry_date}
                  onChange={(e) =>
                    setHeader((prev) => ({ ...prev, entry_date: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="jv-desc">
                  Deskripsi
                </label>
                <input
                  id="jv-desc"
                  className="dash-input"
                  placeholder="Penjualan tunai"
                  value={header.description}
                  onChange={(e) =>
                    setHeader((prev) => ({ ...prev, description: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="journal-lines-box">
              {lines.map((line, idx) => (
                <div key={idx} className="journal-line-row">
                  <SearchableSelect
                    id={`jv-line-acct-${idx}`}
                    value={line.account_id}
                    onChange={(val) => {
                      updateLine(idx, 'account_id', val)
                      setFieldErrors((prev) => ({ ...prev, [`line_${idx}`]: '' }))
                    }}
                    options={accountOptions}
                    loading={loadingLookups}
                    required
                    placeholder="Pilih Akun COA..."
                    error={fieldErrors[`line_${idx}`]}
                    emptyText="Belum ada akun COA."
                    emptyActionLabel={isAdmin ? '+ Buat Akun COA' : ''}
                    onEmptyAction={isAdmin ? () => setQuickModal('account') : undefined}
                    showCopyUuid={isAdmin}
                    ariaLabel={`Akun COA baris ${idx + 1}`}
                  />
                  <input
                    className="dash-input"
                    placeholder="Keterangan baris"
                    value={line.description}
                    onChange={(e) => updateLine(idx, 'description', e.target.value)}
                    aria-label={`Deskripsi baris ${idx + 1}`}
                  />
                  <input
                    className="dash-input field-mono"
                    placeholder="Debit (mis. 1000.00)"
                    value={line.debit}
                    onChange={(e) => updateLine(idx, 'debit', e.target.value)}
                    aria-label={`Debit baris ${idx + 1}`}
                  />
                  <input
                    className="dash-input field-mono"
                    placeholder="Kredit (mis. 1000.00)"
                    value={line.credit}
                    onChange={(e) => updateLine(idx, 'credit', e.target.value)}
                    aria-label={`Kredit baris ${idx + 1}`}
                  />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => removeLine(idx)}
                    disabled={lines.length <= 2}
                  >
                    Hapus
                  </button>
                </div>
              ))}

              <div className="table-actions">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={addLine}
                >
                  + Tambah Baris
                </button>
              </div>
            </div>

            <div
              className={`balance-bar ${isBalanced ? 'balance-ok' : 'balance-err'}`}
            >
              <span>
                Debit: {formatMinorUnit(lineTotals.debit)} · Kredit:{' '}
                {formatMinorUnit(lineTotals.credit)}
              </span>
              <span>
                {lineTotals.invalid
                  ? 'Format nominal tidak valid (maks. 2 desimal)'
                  : isBalanced
                    ? 'Seimbang — siap disimpan'
                    : 'Belum seimbang'}
              </span>
            </div>

            <div className="table-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={Boolean(busyId) || !isBalanced}
              >
                {busyId === 'create' || busyId === 'update'
                  ? 'Menyimpan...'
                  : editingJournal
                    ? 'Simpan Perubahan'
                    : 'Simpan Draft Jurnal'}
              </button>
              {editingJournal && perms.canSubmit && (
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={Boolean(busyId) || !isBalanced}
                  onClick={() => void handleSaveJournal(null, { resubmit: true })}
                >
                  {busyId === 'update-submit' ? 'Mengajukan...' : 'Simpan & Ajukan Ulang'}
                </button>
              )}
              {editingJournal && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={Boolean(busyId)}
                  onClick={() => {
                    setEditingJournal(null)
                    setShowCreate(false)
                  }}
                >
                  Batal Edit
                </button>
              )}
            </div>
          </form>
        )}

        {displayedJournals.length === 0 ? (
          <div className="empty-state">
            {loading
              ? 'Memuat daftar jurnal dari backend...'
              : reviewFilter === 'pending_review'
                ? 'Tidak ada jurnal yang menunggu review saat ini.'
                : 'Belum ada jurnal ditampilkan. Pastikan membership berstatus aktif di backend atau buat draft jurnal baru.'}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Nomor &amp; Audit</th>
                  <th>Tanggal</th>
                  <th>Deskripsi</th>
                  <th>Status</th>
                  <th className="num">Total Debit</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {displayedJournals.map((j) => {
                  const totalDebit = (j.lines || []).reduce(
                    (sum, line) => sum + Number(line.debit || 0),
                    0,
                  )
                  const statusKey = String(j.status || '').toLowerCase()
                  const needsRevision = isNeedsRevisionStatus(j.status)
                  const reviewNote = getReviewNote(j)
                  const reviewedBy = j.reviewed_by || j.approver_code || ''
                  const reviewedAt = j.reviewed_at || (statusKey !== 'draft' ? j.updated_at : '')
                  const isOwnEntry = Boolean(
                    userCode &&
                      j.created_by_code &&
                      String(j.created_by_code).toUpperCase() === userCode.toUpperCase(),
                  )
                  const isSupervisor = getEffectiveRole(session) === 'supervisor'
                  const canEditEntry =
                    perms.canCreate &&
                    (statusKey === 'draft' || needsRevision) &&
                    (isAdmin || isOwnEntry)
                  const canDeleteEntry =
                    perms.canDeleteDraft &&
                    statusKey !== 'posted' &&
                    statusKey !== 'reversed' &&
                    (isAdmin || isSupervisor || (statusKey === 'draft' && isOwnEntry))
                  const badge = STATUS_BADGE[statusKey] ?? 'badge-info'
                  const busy = busyId === j.id || loadingEditId === j.id
                  return (
                    <tr key={j.id}>
                      <td>
                        <code className="mono-chip">{j.journal_number}</code>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                          Dibuat: {j.created_by_code || '-'}
                          {isOwnEntry && (
                            <span style={{ marginLeft: 4, fontWeight: 600 }}>(Anda)</span>
                          )}
                        </div>
                        {(reviewedBy || reviewedAt) && (
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {reviewedBy ? `Review: ${reviewedBy}` : 'Update'}:{' '}
                            {reviewedAt ? formatDateID(reviewedAt, { withTime: true }) : '-'}
                          </div>
                        )}
                      </td>
                      <td>{formatDateID(j.entry_date)}</td>
                      <td>
                        {j.description || '-'}
                        {reviewNote && (
                          <div style={{ fontSize: 11.5, color: '#92400e', marginTop: 3 }}>
                            Catatan koreksi: {reviewNote}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`status-badge ${badge}`} style={{ marginTop: 0 }}>
                          {getStatusLabel(j.status)}
                        </span>
                      </td>
                      <td className="num">{formatMinorUnit(totalDebit)}</td>
                      <td>
                        <div className="table-actions">
                          {canEditEntry && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => void handleStartEdit(j)}
                              disabled={busy}
                            >
                              {loadingEditId === j.id ? 'Memuat...' : 'Ubah Data'}
                            </button>
                          )}
                          {perms.canSubmit && (statusKey === 'draft' || needsRevision) && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleSubmit(j.id)}
                              disabled={busy}
                            >
                              {needsRevision ? 'Ajukan Ulang' : 'Ajukan'}
                            </button>
                          )}
                          {perms.canApprove && statusKey === 'pending_review' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => void handleApprove(j.id, 'approved')}
                                disabled={busy}
                              >
                                ACC / Setujui
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => openRevisionModal(j)}
                                disabled={busy}
                              >
                                Minta Revisi
                              </button>
                            </>
                          )}
                          {perms.canReverse && j.status === 'posted' && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleReverse(j)}
                              disabled={busy}
                            >
                              Reversal
                            </button>
                          )}
                          {canDeleteEntry && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => void handleDelete(j)}
                              disabled={busy}
                            >
                              {statusKey === 'draft' ? 'Hapus Draft' : 'Hapus'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {revisionModal && (
        <div
          className="quick-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Minta Revisi Jurnal"
        >
          <div className="quick-modal-card">
            <div className="dash-card-head" style={{ marginBottom: 12 }}>
              <h3 className="dash-card-title" style={{ fontSize: 16 }}>
                Minta Revisi — <code className="mono-chip">{revisionModal.journal_number}</code>
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setRevisionModal(null)}
                disabled={busyId === revisionModal.id}
              >
                Tutup
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
              Jurnal akan dikembalikan ke status <strong>Perlu Revisi</strong>. Catatan koreksi
              wajib diisi dan akan tampil pada pembuat data ({revisionModal.created_by_code || 'Staff'}).
            </p>
            {revisionError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>
                {revisionError}
              </div>
            )}
            <form className="dash-form" onSubmit={handleConfirmRevision}>
              <div className="field">
                <label className="field-label" htmlFor="jv-revision-note">
                  Catatan Koreksi (Wajib)
                </label>
                <textarea
                  id="jv-revision-note"
                  className="dash-input"
                  rows={3}
                  placeholder="Contoh: Kode akun beban salah, mohon ubah ke 5101 dan lampirkan bukti invoice."
                  value={revisionNote}
                  onChange={(e) => {
                    setRevisionNote(e.target.value)
                    if (revisionError) setRevisionError('')
                  }}
                  required
                  autoFocus
                />
              </div>
              <div className="table-actions">
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={busyId === revisionModal.id}
                >
                  {busyId === revisionModal.id ? 'Mengirim...' : 'Kirim Permintaan Revisi'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busyId === revisionModal.id}
                  onClick={() => setRevisionModal(null)}
                >
                  Batal
                </button>
              </div>
            </form>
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
            setHeader((prev) => ({ ...prev, period_id: created.id }))
          }
        }}
      />
    </>
  )
}
