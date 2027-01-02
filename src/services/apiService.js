import { auth } from '../lib/firebase'
import { getFriendlyErrorMessage } from '../utils/friendlyMessages'

const DEFAULT_API_BASE_URL = 'http://localhost:8080'

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, '')

let inFlightTokenRefreshPromise = null

/**
 * Mengambil Firebase ID token terbaru dari SDK (auto-refresh bila hampir/sudah expired).
 * Menggunakan mekanisme single-flight saat forceRefresh=true agar request paralel
 * berbagi satu promise refresh yang sama (tidak memicu OTP atau logout).
 */
async function resolveLatestIdToken({ fallbackToken = '', forceRefresh = false } = {}) {
  const user = auth?.currentUser
  if (!user) {
    return forceRefresh ? '' : String(fallbackToken || '').trim()
  }

  if (!forceRefresh) {
    try {
      const freshToken = await user.getIdToken(false)
      return freshToken || String(fallbackToken || '').trim()
    } catch {
      return String(fallbackToken || '').trim()
    }
  }

  if (!inFlightTokenRefreshPromise) {
    inFlightTokenRefreshPromise = Promise.resolve()
      .then(() => user.getIdToken(true))
      .catch(() => '')
      .finally(() => {
        inFlightTokenRefreshPromise = null
      })
  }
  return inFlightTokenRefreshPromise
}

export function normalizeAccessCode(value) {
  return String(value ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, '')
}

export function normalizeCompanyName(value) {
  return String(value ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildQuery(params = {}) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value).trim())
    }
  })
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

async function executeFetch(path, { method, body, memberVersion, token }) {
  const headers = {}
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  if (memberVersion !== null && memberVersion !== undefined && Number(memberVersion) > 0) {
    headers['X-Member-Version'] = String(memberVersion)
  }

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    return {
      ok: false,
      status: 0,
      networkError: true,
      data: null,
      error: getFriendlyErrorMessage('', { status: 0 }),
    }
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok || payload?.success === false) {
    const code = payload?.code || ''
    return {
      ok: false,
      status: response.status,
      code,
      networkError: false,
      data: payload?.data ?? null,
      error: getFriendlyErrorMessage(payload?.error || '', {
        status: response.status,
        code,
      }),
    }
  }

  return {
    ok: true,
    status: response.status,
    code: payload?.code || '',
    networkError: false,
    data: payload?.data ?? null,
    error: '',
  }
}

async function requestJson(
  path,
  {
    method = 'GET',
    idToken = '',
    memberVersion = null,
    body,
    skipAuthRetry = false,
  } = {},
) {
  const shouldAttachAuth = Boolean(idToken)
  let tokenToUse = shouldAttachAuth
    ? await resolveLatestIdToken({ fallbackToken: idToken, forceRefresh: false })
    : ''

  let result = await executeFetch(path, {
    method,
    body,
    memberVersion,
    token: tokenToUse,
  })

  // Single-flight 401 retry: refresh Firebase ID token sekali saja lalu retry maksimal 1x.
  // Tidak pernah memicu OTP, logout, redirect, atau reset state form/modal.
  if (
    result.status === 401 &&
    shouldAttachAuth &&
    !skipAuthRetry &&
    auth?.currentUser
  ) {
    const refreshedToken = await resolveLatestIdToken({
      fallbackToken: '',
      forceRefresh: true,
    })
    if (refreshedToken) {
      result = await executeFetch(path, {
        method,
        body,
        memberVersion,
        token: refreshedToken,
      })
    }
  }

  return result
}

/* =========================
 * Health & Status Publik
 * ========================= */

export function checkBackendHealth() {
  return requestJson('/health')
}

export function checkDbHealth() {
  return requestJson('/health/db')
}

export function getAIStatus() {
  return requestJson('/api/v1/ai/status')
}

/* =========================
 * Auth, Anggota & Rotasi Kode
 * ========================= */

export function checkAvailability({ email = '', companyName = '', fullName = '' }) {
  const body = {}
  const cleanCompanyName = normalizeCompanyName(companyName)
  if (email.trim()) body.email = email.trim()
  if (cleanCompanyName) body.company_name = cleanCompanyName
  if (fullName.trim()) body.full_name = fullName.trim()
  return requestJson('/api/v1/auth/check-availability', { method: 'POST', body })
}

export function bootstrapCompany({
  idToken,
  companyName,
  adminUserCode = '',
  fullName = '',
}) {
  const body = { company_name: normalizeCompanyName(companyName) }
  if (adminUserCode.trim()) body.admin_user_code = normalizeAccessCode(adminUserCode)
  if (fullName.trim()) body.full_name = fullName.trim()
  return requestJson('/api/v1/auth/bootstrap', { method: 'POST', idToken, body })
}

export function normalizeOtpCode(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, 5)
}

export function joinCompany({
  idToken,
  companyId = '',
  companyName = '',
  userCode = '',
  fullName = '',
}) {
  const body = {}
  if (companyId.trim()) body.company_id = companyId.trim()
  if (normalizeCompanyName(companyName)) body.company_name = normalizeCompanyName(companyName)
  if (userCode.trim()) body.user_code = normalizeAccessCode(userCode)
  if (fullName.trim()) body.full_name = fullName.trim()
  return requestJson('/api/v1/members/join', { method: 'POST', idToken, body })
}

export function requestLoginOTP({ idToken, accessType = 'pengguna' }) {
  return requestJson('/api/v1/auth/otp/request', {
    method: 'POST',
    idToken,
    skipAuthRetry: true,
    body: {
      access_type: accessType,
    },
  })
}

export function verifyLoginOTP({
  idToken,
  challengeId,
  otp,
  accessType = 'pengguna',
}) {
  return requestJson('/api/v1/auth/otp/verify', {
    method: 'POST',
    idToken,
    skipAuthRetry: true,
    body: {
      challenge_id: String(challengeId ?? '').trim(),
      otp: normalizeOtpCode(otp),
      access_type: accessType,
    },
  })
}

export function getAuthMe({ idToken }) {
  return requestJson('/api/v1/auth/me', {
    method: 'GET',
    idToken,
  })
}

export function getLoginOTPStatus({ idToken }) {
  return requestJson('/api/v1/auth/otp/status', {
    method: 'GET',
    idToken,
  })
}

export function logoutSession() {
  return requestJson('/api/v1/auth/logout', {
    method: 'POST',
  })
}

export function requestForgotPasswordOTP({ email }) {
  return requestJson('/api/v1/auth/forgot-password/otp/request', {
    method: 'POST',
    body: {
      email: email.trim().toLowerCase(),
    },
  })
}

export function resetForgotPassword({
  challengeId,
  email,
  otp,
  newPassword,
}) {
  return requestJson('/api/v1/auth/forgot-password/reset', {
    method: 'POST',
    body: {
      challenge_id: String(challengeId ?? '').trim(),
      email: email.trim().toLowerCase(),
      otp: normalizeOtpCode(otp),
      new_password: newPassword,
    },
  })
}

export function requestForgotPassword({ email }) {
  return requestJson('/api/v1/auth/forgot-password/request', {
    method: 'POST',
    body: {
      email: email.trim().toLowerCase(),
    },
  })
}

export function verifyForgotPasswordOTP({ email, otp }) {
  return requestJson('/api/v1/auth/forgot-password/verify', {
    method: 'POST',
    body: {
      email: email.trim().toLowerCase(),
      otp: normalizeOtpCode(otp),
    },
  })
}

export function confirmForgotPassword({ email, resetToken, newPassword }) {
  return requestJson('/api/v1/auth/forgot-password/confirm', {
    method: 'POST',
    body: {
      email: email.trim().toLowerCase(),
      reset_token: String(resetToken ?? '').trim(),
      new_password: newPassword,
    },
  })
}

export function listMembers({ idToken, status = '' }) {
  return requestJson(`/api/v1/members${buildQuery({ status })}`, { idToken })
}

export function approveMemberByEmail({
  idToken,
  email,
  userCode = '',
  role,
  scopes,
  broadcastOptedIn,
}) {
  return requestJson('/api/v1/members/approve-by-email', {
    method: 'POST',
    idToken,
    body: {
      email: email.trim().toLowerCase(),
      ...(userCode.trim() ? { user_code: userCode.trim() } : {}),
      role,
      scopes,
      broadcast_opted_in: Boolean(broadcastOptedIn),
    },
  })
}

export function revokeMemberByEmail({ idToken, email }) {
  return requestJson(
    `/api/v1/members/by-email${buildQuery({ email: email.trim().toLowerCase() })}`,
    {
      method: 'DELETE',
      idToken,
    },
  )
}

export function updateMyProfile({ idToken, displayName, photoUrl }) {
  const body = {}
  if (displayName !== undefined) body.display_name = displayName
  if (photoUrl !== undefined) body.photo_url = photoUrl || ''
  return requestJson('/api/v1/profile', {
    method: 'PATCH',
    idToken,
    body,
  })
}

export function getAISettings(idToken) {
  return requestJson('/api/v1/ai/settings', { idToken })
}

export function updateAISettings({
  idToken,
  provider,
  model,
  baseUrl,
  apiKey,
  geminiApiKey,
  useCustomRules,
  questionnaire,
  customDescription,
}) {
  const body = {}
  if (provider !== undefined) body.provider = provider
  if (model !== undefined) body.model = model
  if (baseUrl !== undefined) body.base_url = baseUrl
  if (apiKey !== undefined) body.api_key = apiKey
  if (geminiApiKey !== undefined) body.gemini_api_key = geminiApiKey
  if (useCustomRules !== undefined) body.use_custom_rules = Boolean(useCustomRules)
  if (questionnaire !== undefined) body.questionnaire = questionnaire
  if (customDescription !== undefined) body.custom_description = customDescription
  return requestJson('/api/v1/ai/settings', {
    method: 'PUT',
    idToken,
    body,
  })
}

export function testAISettings({
  idToken,
  provider,
  model,
  baseUrl,
  apiKey,
}) {
  const body = {}
  if (provider !== undefined) body.provider = provider
  if (model !== undefined) body.model = model
  if (baseUrl !== undefined) body.base_url = baseUrl
  if (apiKey !== undefined) body.api_key = apiKey
  return requestJson('/api/v1/ai/settings/test', {
    method: 'POST',
    idToken,
    body,
  })
}

export function resetAICustomRules(idToken) {
  return requestJson('/api/v1/ai/settings/rules', {
    method: 'DELETE',
    idToken,
  })
}

export function getMyNameRequest(idToken) {
  return requestJson('/api/v1/profile/name-request', { idToken })
}

export function requestNameChange({ idToken, requestedName }) {
  return requestJson('/api/v1/profile/name-request', {
    method: 'POST',
    idToken,
    body: { requested_name: requestedName },
  })
}

export function listNameChangeRequests({ idToken, status = 'pending' }) {
  return requestJson(`/api/v1/members/name-requests${buildQuery({ status })}`, { idToken })
}

export function reviewNameChangeRequest({ idToken, id, action, note = '' }) {
  return requestJson(`/api/v1/members/name-requests/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    idToken,
    body: { action, note },
  })
}

export function listTasks(idToken) {
  return requestJson('/api/v1/tasks', { idToken })
}

export function createTask({ idToken, payload }) {
  return requestJson('/api/v1/tasks', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function warnTask({ idToken, id, message = '' }) {
  return requestJson(`/api/v1/tasks/${encodeURIComponent(id)}/warn`, {
    method: 'POST',
    idToken,
    body: { message },
  })
}

export function submitTask({ idToken, id, note = '' }) {
  return requestJson(`/api/v1/tasks/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
    idToken,
    body: { note },
  })
}

export function reviewTask({ idToken, id, status, note = '' }) {
  return requestJson(`/api/v1/tasks/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    idToken,
    body: { status, note },
  })
}

export function listNotifications(idToken) {
  return requestJson('/api/v1/notifications', { idToken })
}

export function markNotificationRead({ idToken, id }) {
  return requestJson(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
    idToken,
  })
}

export function markAllNotificationsRead(idToken) {
  return requestJson('/api/v1/notifications/read-all', {
    method: 'POST',
    idToken,
  })
}

export function approveMember({
  idToken,
  uid,
  email,
  userCode,
  role,
  scopes,
  broadcastOptedIn,
}) {
  return requestJson(`/api/v1/members/${encodeURIComponent(uid.trim())}/approve`, {
    method: 'POST',
    idToken,
    body: {
      email: email.trim(),
      user_code: userCode.trim(),
      role,
      scopes,
      broadcast_opted_in: Boolean(broadcastOptedIn),
    },
  })
}

export function revokeMember({ idToken, uid }) {
  return requestJson(`/api/v1/members/${encodeURIComponent(uid.trim())}`, {
    method: 'DELETE',
    idToken,
  })
}

export function rotateCodeManual({ idToken, companyName, recipients }) {
  return requestJson('/api/v1/codes/rotate-manual', {
    method: 'POST',
    idToken,
    body: {
      company_name: normalizeCompanyName(companyName),
      recipients,
    },
  })
}

/* =========================
 * Jurnal & Dual-Approval
 * ========================= */

export function listJournals(idToken) {
  return requestJson('/api/v1/journals', { idToken })
}

export function getJournal({ idToken, journalId }) {
  return requestJson(`/api/v1/journals/${encodeURIComponent(journalId)}`, {
    method: 'GET',
    idToken,
  })
}

export function createJournalDraft({ idToken, payload }) {
  return requestJson('/api/v1/journals', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function updateJournalDraft({ idToken, journalId, payload }) {
  return requestJson(`/api/v1/journals/${encodeURIComponent(journalId)}`, {
    method: 'PUT',
    idToken,
    body: payload,
  })
}

export function deleteJournal({ idToken, journalId }) {
  return requestJson(`/api/v1/journals/${encodeURIComponent(journalId)}`, {
    method: 'DELETE',
    idToken,
  })
}

export function submitJournal({ idToken, journalId }) {
  return requestJson(`/api/v1/journals/${encodeURIComponent(journalId)}/submit`, {
    method: 'POST',
    idToken,
  })
}

export function approveJournal({ idToken, journalId, decision, reason = '', reviewNote = '' }) {
  const note = String(reason || reviewNote || '').trim()
  return requestJson(`/api/v1/journals/${encodeURIComponent(journalId)}/approve`, {
    method: 'POST',
    idToken,
    body: {
      decision,
      ...(note ? { reason: note, review_note: note } : {}),
    },
  })
}

export function reverseJournal({ idToken, journalId, reversalNumber }) {
  return requestJson(`/api/v1/journals/${encodeURIComponent(journalId)}/reverse`, {
    method: 'POST',
    idToken,
    body: { reversal_number: reversalNumber.trim() },
  })
}

/* =========================
 * Cashflow Kuartalan
 * ========================= */

export function getQuarterlyCashflow({ idToken, periodId }) {
  return requestJson(`/api/v1/cashflow/quarterly${buildQuery({ period_id: periodId })}`, {
    idToken,
  })
}

/* =========================
 * Audit AI & Chat Read-Only
 * ========================= */

export function runAudit({ idToken, periodId }) {
  return requestJson('/api/v1/audits/run', {
    method: 'POST',
    idToken,
    body: { period_id: periodId.trim() },
  })
}

export function listAuditRuns({ idToken, periodId = '' }) {
  return requestJson(`/api/v1/audits/runs${buildQuery({ period_id: periodId })}`, {
    idToken,
  })
}

export function getAuditRunDetail({ idToken, runId }) {
  return requestJson(`/api/v1/audits/runs/${encodeURIComponent(runId)}`, {
    idToken,
  })
}

export function listAuditFindings({
  idToken,
  runId = '',
  severity = '',
  category = '',
  status = '',
}) {
  return requestJson(
    `/api/v1/audits/findings${buildQuery({
      run_id: runId,
      severity,
      category,
      status,
    })}`,
    { idToken },
  )
}

export function updateAuditFinding({ idToken, findingId, status, reviewerNote = '' }) {
  return requestJson(
    `/api/v1/audits/findings/${encodeURIComponent(findingId)}`,
    {
      method: 'PATCH',
      idToken,
      body: {
        status,
        reviewer_note: reviewerNote.trim(),
      },
    },
  )
}

export function askAIChat({ idToken, runId = '', periodId = '', question }) {
  const body = { question: question.trim() }
  if (runId.trim()) body.run_id = runId.trim()
  if (periodId.trim()) body.period_id = periodId.trim()
  return requestJson('/api/v1/ai/chat', { method: 'POST', idToken, body })
}

/* =========================
 * Sub-Ledger (Master, AR/AP, Treasury, Aset)
 * ========================= */

export function listPeriods({ idToken, status = '' }) {
  return requestJson(`/api/v1/periods${buildQuery({ status })}`, {
    idToken,
  })
}

export function createPeriod({ idToken, payload }) {
  return requestJson('/api/v1/periods', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function updatePeriod({ idToken, periodId, payload }) {
  return requestJson(`/api/v1/periods/${encodeURIComponent(periodId)}`, {
    method: 'PATCH',
    idToken,
    body: payload,
  })
}

export function deletePeriod({ idToken, periodId }) {
  return requestJson(`/api/v1/periods/${encodeURIComponent(periodId)}`, {
    method: 'DELETE',
    idToken,
  })
}

export function listAccounts({ idToken, accountType = '', isActive = true }) {
  return requestJson(
    `/api/v1/accounts${buildQuery({
      account_type: accountType,
      is_active: isActive ? 'true' : '',
    })}`,
    { idToken },
  )
}

export function createAccount({ idToken, payload }) {
  return requestJson('/api/v1/accounts', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function listParties({ idToken, partyType = '' }) {
  return requestJson(`/api/v1/parties${buildQuery({ party_type: partyType })}`, {
    idToken,
  })
}

export function createParty({ idToken, payload }) {
  return requestJson('/api/v1/parties', { method: 'POST', idToken, body: payload })
}

export function listDocuments({ idToken, docType = '', status = '' }) {
  return requestJson(
    `/api/v1/documents${buildQuery({ doc_type: docType, status })}`,
    { idToken },
  )
}

export function createDocument({ idToken, payload }) {
  return requestJson('/api/v1/documents', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function updateDocumentStatus({ idToken, documentId, status }) {
  return requestJson(
    `/api/v1/documents/${encodeURIComponent(documentId)}/status`,
    {
      method: 'PATCH',
      idToken,
      body: { status },
    },
  )
}

export function listPayments(idToken) {
  return requestJson('/api/v1/payments', { idToken })
}

export function createPayment({ idToken, payload }) {
  return requestJson('/api/v1/payments', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function listFixedAssets(idToken) {
  return requestJson('/api/v1/fixed-assets', { idToken })
}

export function createFixedAsset({ idToken, payload }) {
  return requestJson('/api/v1/fixed-assets', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

/* =========================
 * Sub-Ledger Approval Workflow & Revision History (4 Tab)
 * ========================= */

function subledgerWorkflowPath(entityType, id, suffix = '') {
  return `/api/v1/subledger/${encodeURIComponent(entityType)}/${encodeURIComponent(id)}${suffix}`
}

export function submitSubledgerToSupervisor({ idToken, entityType, id, version = 0, note = '' }) {
  return requestJson(subledgerWorkflowPath(entityType, id, '/submit-to-supervisor'), {
    method: 'POST',
    idToken,
    body: {
      ...(version > 0 ? { version } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    },
  })
}

export function requestSubledgerRevision({ idToken, entityType, id, version = 0, note }) {
  return requestJson(subledgerWorkflowPath(entityType, id, '/request-revision'), {
    method: 'POST',
    idToken,
    body: {
      ...(version > 0 ? { version } : {}),
      note: String(note || '').trim(),
    },
  })
}

export function submitSubledgerToAdmin({ idToken, entityType, id, version = 0, note = '' }) {
  return requestJson(subledgerWorkflowPath(entityType, id, '/submit-to-admin'), {
    method: 'POST',
    idToken,
    body: {
      ...(version > 0 ? { version } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    },
  })
}

export function approveSubledgerRecord({ idToken, entityType, id, version = 0, note = '' }) {
  return requestJson(subledgerWorkflowPath(entityType, id, '/approve'), {
    method: 'POST',
    idToken,
    body: {
      ...(version > 0 ? { version } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    },
  })
}

export function rejectSubledgerRecord({ idToken, entityType, id, version = 0, reason }) {
  return requestJson(subledgerWorkflowPath(entityType, id, '/reject'), {
    method: 'POST',
    idToken,
    body: {
      ...(version > 0 ? { version } : {}),
      reason: String(reason || '').trim(),
    },
  })
}

export function getSubledgerRevisions({ idToken, entityType, id }) {
  return requestJson(subledgerWorkflowPath(entityType, id, '/revisions'), {
    method: 'GET',
    idToken,
  })
}

export function editSubledgerRecord({ idToken, entityType, id, payload }) {
  return requestJson(subledgerWorkflowPath(entityType, id, ''), {
    method: 'PATCH',
    idToken,
    body: payload,
  })
}

export function deleteSubledgerRecord({ idToken, entityType, id, version = 0 }) {
  const qs = version > 0 ? `?version=${encodeURIComponent(version)}` : ''
  return requestJson(subledgerWorkflowPath(entityType, id, qs), {
    method: 'DELETE',
    idToken,
  })
}

/* =========================
 * Enterprise Expansion v2.0
 * ========================= */

export function getCompanyOperatingMode({ idToken, companyId }) {
  return requestJson(`/api/v1/companies/${encodeURIComponent(companyId)}/mode`, {
    method: 'GET',
    idToken,
  })
}

export function switchOperatingMode({ idToken, companyId, operatingMode, reason = '' }) {
  return requestJson(`/api/v1/companies/${encodeURIComponent(companyId)}/mode`, {
    method: 'PATCH',
    idToken,
    body: {
      operating_mode: operatingMode,
      reason: reason.trim(),
    },
  })
}

export function createModeChangeRequest({
  idToken,
  companyId,
  toMode,
  termsVersion = 'v1.0.0',
  termsAccepted = false,
  note = '',
}) {
  return requestJson(`/api/v1/companies/${encodeURIComponent(companyId)}/mode/requests`, {
    method: 'POST',
    idToken,
    body: {
      to_mode: toMode,
      terms_version: termsVersion,
      terms_accepted: Boolean(termsAccepted),
      note: String(note || '').trim(),
    },
  })
}

export function listModeChangeRequests({ idToken, companyId }) {
  return requestJson(`/api/v1/companies/${encodeURIComponent(companyId)}/mode/requests`, {
    method: 'GET',
    idToken,
  })
}

export function verifyModeChangeOTP({ idToken, companyId, reqId, otp }) {
  return requestJson(
    `/api/v1/companies/${encodeURIComponent(companyId)}/mode/requests/${encodeURIComponent(reqId)}/verify-otp`,
    {
      method: 'POST',
      idToken,
      body: { otp: String(otp || '').trim() },
    },
  )
}

export function resendModeChangeOTP({ idToken, companyId, reqId }) {
  return requestJson(
    `/api/v1/companies/${encodeURIComponent(companyId)}/mode/requests/${encodeURIComponent(reqId)}/resend-otp`,
    {
      method: 'POST',
      idToken,
    },
  )
}

export function approveModeChangeRequest({ idToken, companyId, reqId, note = '' }) {
  return requestJson(
    `/api/v1/companies/${encodeURIComponent(companyId)}/mode/requests/${encodeURIComponent(reqId)}/approve`,
    {
      method: 'POST',
      idToken,
      body: { note: String(note || '').trim() },
    },
  )
}

export function rejectModeChangeRequest({ idToken, companyId, reqId, note = '' }) {
  return requestJson(
    `/api/v1/companies/${encodeURIComponent(companyId)}/mode/requests/${encodeURIComponent(reqId)}/reject`,
    {
      method: 'POST',
      idToken,
      body: { note: String(note || '').trim() },
    },
  )
}

export function cancelModeChangeRequest({ idToken, companyId, reqId, note = '' }) {
  return requestJson(
    `/api/v1/companies/${encodeURIComponent(companyId)}/mode/requests/${encodeURIComponent(reqId)}/cancel`,
    {
      method: 'POST',
      idToken,
      body: { note: String(note || '').trim() },
    },
  )
}

export function submitRBACRequest({ idToken, payload }) {
  return requestJson('/api/v1/rbac/requests', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function listRBACRequests({ idToken, division = '' }) {
  return requestJson(`/api/v1/rbac/requests${buildQuery({ division })}`, {
    idToken,
  })
}

export function approveRBACRequest({ idToken, id, note = '' }) {
  return requestJson(`/api/v1/rbac/requests/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    idToken,
    body: { note: note.trim() },
  })
}

export function rejectRBACRequest({ idToken, id, note = '' }) {
  return requestJson(`/api/v1/rbac/requests/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    idToken,
    body: { note: note.trim() },
  })
}

export function listPeriodChecklists({ idToken, periodId }) {
  return requestJson(`/api/v1/periods/${encodeURIComponent(periodId)}/checklists`, {
    idToken,
  })
}

export function updatePeriodChecklist({ idToken, periodId, payload }) {
  return requestJson(`/api/v1/periods/${encodeURIComponent(periodId)}/checklists`, {
    method: 'PATCH',
    idToken,
    body: payload,
  })
}

export function rollForwardPeriod({ idToken, periodId, targetPeriodId }) {
  return requestJson(`/api/v1/periods/${encodeURIComponent(periodId)}/roll-forward`, {
    method: 'POST',
    idToken,
    body: { target_period_id: targetPeriodId },
  })
}

export function runAITrace({ idToken, periodId, items = [], summary = '' }) {
  return requestJson('/api/v1/ai-traces/run', {
    method: 'POST',
    idToken,
    body: {
      period_id: periodId.trim(),
      items,
      summary: summary.trim(),
    },
  })
}

export function getAITraceRules(idToken) {
  return requestJson('/api/v1/ai-traces/rules', { idToken })
}

export function updateAITraceRules({ idToken, division, rulesJson }) {
  return requestJson('/api/v1/ai-traces/rules', {
    method: 'PUT',
    idToken,
    body: {
      division,
      rules_json: rulesJson,
    },
  })
}

export function listAIFindings({ idToken, traceId }) {
  return requestJson(`/api/v1/ai-traces/${encodeURIComponent(traceId)}/findings`, {
    idToken,
  })
}

export function reviewAIFinding({ idToken, findingId, decision, note = '' }) {
  return requestJson(
    `/api/v1/ai-traces/findings/${encodeURIComponent(findingId)}/review`,
    {
      method: 'POST',
      idToken,
      body: { decision, note: note.trim() },
    },
  )
}

export function getExecutiveDashboard({ idToken, periodId }) {
  return requestJson(
    `/api/v1/executive/dashboard${buildQuery({ period_id: periodId })}`,
    { idToken },
  )
}

/* =========================
 * Supervisor Change Requests (PENDING_ADMIN_APPROVAL)
 * ========================= */

export function createChangeRequest({ idToken, payload }) {
  return requestJson('/api/v1/change-requests', {
    method: 'POST',
    idToken,
    body: payload,
  })
}

export function listChangeRequests({ idToken, entityType = '', status = '' }) {
  return requestJson(
    `/api/v1/change-requests${buildQuery({
      entity_type: entityType,
      status,
    })}`,
    { idToken },
  )
}

export function reviewChangeRequest({ idToken, id, decision, reason = '' }) {
  return requestJson(
    `/api/v1/change-requests/${encodeURIComponent(id)}/review`,
    {
      method: 'POST',
      idToken,
      body: {
        decision,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      },
    },
  )
}

/* =========================
 * Laporan Keuangan
 * ========================= */

export function getFinancialReport({ idToken, periodId = '', mode = '' }) {
  return requestJson(
    `/api/v1/reports/financial${buildQuery({
      period_id: periodId,
      mode,
    })}`,
    { idToken },
  )
}

export async function exportFinancialReportCsv({ idToken, periodId = '', mode = '' }) {
  const token = await resolveLatestIdToken({ fallbackToken: idToken, forceRefresh: false })
  const qs = buildQuery({ period_id: periodId, mode, format: 'csv' })
  let response
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/reports/financial/export${qs}`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    })
  } catch {
    return {
      ok: false,
      status: 0,
      error: `Tidak dapat terhubung ke backend (${API_BASE_URL}). Pastikan server Golang berjalan.`,
    }
  }

  if (!response.ok) {
    let message = `Gagal mengekspor laporan (HTTP ${response.status}).`
    try {
      const payload = await response.json()
      if (payload?.error) message = payload.error
    } catch {
      // Abaikan jika bukan JSON
    }
    return { ok: false, status: response.status, error: message }
  }

  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename="?([^"]+)"?/i)
  const filename = match?.[1] || 'laporan-keuangan.csv'
  return { ok: true, status: response.status, blob, filename }
}
export function listAgentRuns(idToken) {
  return requestJson('/api/v1/agent/runs', { idToken })
}
export function startAgentRun({ idToken, periodId, goal }) {
  return requestJson('/api/v1/agent/runs', {
    method: 'POST', idToken, body: { period_id: periodId, goal },
  })
}
export function reviewAgentRun({ idToken, id, decision, note = '', title = '', reason = '' }) {
  return requestJson(`/api/v1/agent/runs/${encodeURIComponent(id)}/review`, {
    method: 'POST', idToken, body: { decision, note, title, reason },
  })
}
