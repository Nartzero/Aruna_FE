import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canWriteSubledgerTab,
  filterApprovedPosted,
  getAccessibleSubledgerTabs,
  getJournalPermissions,
  getSubledgerWorkflowActions,
  isStrictViewerDelegation,
} from './rbac.js'

function makeSession({ role, scopes = [], role_scope, user_code = 'U-1', status = 'active' }) {
  return {
    companyId: 'comp-1',
    userCode: user_code,
    member: {
      company_id: 'comp-1',
      role,
      scopes,
      status,
      user_code,
      ...(role_scope ? { role_scope } : {}),
    },
  }
}

test('Staff with sales scope sees + Tambah Baru on documents & parties only', () => {
  const session = makeSession({ role: 'staff', scopes: ['sales'], user_code: 'SLS-1' })
  const tabs = getAccessibleSubledgerTabs(session)
  const docTab = tabs.find((t) => t.id === 'documents')
  const partyTab = tabs.find((t) => t.id === 'parties')

  assert.equal(docTab?.canWrite, true)
  assert.equal(docTab?.canCreate, true)
  assert.equal(partyTab?.canWrite, true)
  assert.equal(partyTab?.canCreate, true)
  assert.equal(tabs.some((t) => t.id === 'payments'), false)
  assert.equal(tabs.some((t) => t.id === 'assets'), false)
  assert.equal(canWriteSubledgerTab(session, 'documents'), true)
  assert.equal(canWriteSubledgerTab(session, 'payments'), false)
  assert.equal(canWriteSubledgerTab(session, 'assets'), false)
})

test('Staff with treasury scope can create on payments, while parties is read-only with no row write actions', () => {
  const session = makeSession({ role: 'staff', scopes: ['treasury'], user_code: 'TRS-1' })
  const tabs = getAccessibleSubledgerTabs(session)
  const payTab = tabs.find((t) => t.id === 'payments')
  const partyTab = tabs.find((t) => t.id === 'parties')

  assert.equal(payTab?.canWrite, true)
  assert.equal(payTab?.canCreate, true)
  assert.equal(partyTab?.canWrite, false)
  assert.equal(partyTab?.canCreate, false)

  // On read-only parties tab, row write actions MUST also be false
  const roActions = getSubledgerWorkflowActions(
    session,
    { id: 'p-1', workflow_status: 'draft', created_by_code: 'TRS-1' },
    { tabCanWrite: partyTab.canWrite },
  )
  assert.equal(roActions.canEdit, false)
  assert.equal(roActions.canSubmitToSupervisor, false)
  assert.equal(roActions.canDeleteDraft, false)
  assert.equal(roActions.canViewRevisions, true)

  // On writable payments tab, own draft shows Edit, Ajukan ke Supervisor, Hapus Draft
  const rwActions = getSubledgerWorkflowActions(
    session,
    { id: 'pay-1', workflow_status: 'draft', created_by_code: 'TRS-1' },
    { tabCanWrite: payTab.canWrite },
  )
  assert.equal(rwActions.canEdit, true)
  assert.equal(rwActions.canSubmitToSupervisor, true)
  assert.equal(rwActions.canDeleteDraft, true)
  assert.equal(rwActions.canApprovePost, false)
})

test('Staff with assets scope can create on assets only', () => {
  const session = makeSession({ role: 'staff', scopes: ['assets'], user_code: 'AST-1' })
  const tabs = getAccessibleSubledgerTabs(session)
  assert.equal(canWriteSubledgerTab(session, 'assets'), true)
  assert.equal(canWriteSubledgerTab(session, 'documents'), false)
  assert.equal(canWriteSubledgerTab(session, 'payments'), false)
  assert.equal(canWriteSubledgerTab(session, 'parties'), false)
  assert.equal(tabs.find((t) => t.id === 'assets')?.canCreate, true)
})

test('Supervisor sees all 4 tabs and can create/correct even with narrow scope', () => {
  const session = makeSession({ role: 'supervisor', scopes: ['treasury'], user_code: 'SUP-1' })
  const tabs = getAccessibleSubledgerTabs(session)
  assert.equal(tabs.length, 4)
  for (const tab of tabs) {
    assert.equal(tab.canWrite, true)
    assert.equal(tab.canCreate, true)
  }
})

test('Admin sees all 4 tabs with full write/create permission', () => {
  const session = makeSession({ role: 'admin', user_code: 'ADM-1' })
  const tabs = getAccessibleSubledgerTabs(session)
  assert.equal(tabs.length, 4)
  for (const tab of tabs) {
    assert.equal(tab.canWrite, true)
    assert.equal(tab.canCreate, true)
  }
})

test('Staff sales with legacy role_scope viewer (no delegation role_id) retains write access like maker', () => {
  const legacyViewerSession = {
    companyId: 'comp-1',
    userCode: 'SLS-LEGACY',
    member: {
      company_id: 'comp-1',
      role: 'staff',
      scopes: ['sales'],
      role_scope: 'viewer',
      status: 'active',
      user_code: 'SLS-LEGACY',
    },
  }
  const makerSession = makeSession({
    role: 'staff',
    scopes: ['sales'],
    role_scope: 'maker',
    user_code: 'SLS-MAKER',
  })

  for (const s of [legacyViewerSession, makerSession]) {
    const tabs = getAccessibleSubledgerTabs(s)
    assert.equal(isStrictViewerDelegation(s), false)
    assert.equal(tabs.find((t) => t.id === 'documents')?.canCreate, true)
    assert.equal(tabs.find((t) => t.id === 'documents')?.canWrite, true)
    assert.equal(tabs.find((t) => t.id === 'parties')?.canCreate, true)
    assert.equal(tabs.find((t) => t.id === 'parties')?.canWrite, true)
    assert.equal(getJournalPermissions(s).canCreate, true)
  }
})

test('Staff sales with explicit strict viewer delegation (role_id set) stays Read-Only', () => {
  const strictViewerSession = {
    companyId: 'comp-1',
    userCode: 'SLS-VIEW',
    member: {
      company_id: 'comp-1',
      role: 'staff',
      scopes: ['sales'],
      role_scope: 'viewer',
      role_id: 'preset-viewer',
      status: 'active',
      user_code: 'SLS-VIEW',
    },
  }
  const tabs = getAccessibleSubledgerTabs(strictViewerSession)
  assert.equal(isStrictViewerDelegation(strictViewerSession), true)
  assert.equal(tabs.find((t) => t.id === 'documents')?.canCreate, false)
  assert.equal(tabs.find((t) => t.id === 'documents')?.canWrite, false)
  assert.equal(tabs.find((t) => t.id === 'parties')?.canWrite, false)
  assert.equal(getJournalPermissions(strictViewerSession).canCreate, false)
})

test('Dashboard/KPI filterApprovedPosted includes only approved_posted or legacy posted records', () => {
  const records = [
    { id: '1', status: 'draft' },
    { id: '2', status: 'pending_supervisor_approval' },
    { id: '3', status: 'pending_admin_approval' },
    { id: '4', status: 'needs_revision' },
    { id: '5', status: 'rejected' },
    { id: '6', status: 'approved_posted' },
    { id: '7', status: 'posted' },
    { id: '8', workflow_status: 'pending_supervisor_review', status: 'draft' },
    { id: '9', workflow_status: 'approved_posted', status: 'issued' },
  ]
  const approved = filterApprovedPosted(records).map((r) => r.id)
  assert.deepEqual(approved, ['6', '7', '9'])
})
