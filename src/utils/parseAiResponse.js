/**
 * Safely normalizes version labels so "v1.0.0", "vv1.0.0", and "1.0.0"
 * always display as "v1.0.0".
 */
export function formatVersionLabel(raw) {
  const cleaned = String(raw ?? '').trim().replace(/^v+/i, '')
  return cleaned ? `v${cleaned}` : ''
}

/**
 * Extracts and parses a JSON object from either raw JSON text or
 * a markdown-fenced ```json ... ``` block returned by Aruna AI.
 */
export function parseAiStructuredResponse(rawText) {
  const text = String(rawText ?? '').trim()
  if (!text) return { isStructured: false, data: null, rawJson: '', plainText: '' }

  const candidates = []

  // 1. Markdown fenced JSON block (```json ... ``` or ``` ... ```)
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim())
  }

  // 2. Direct full JSON text
  if (text.startsWith('{') && text.endsWith('}')) {
    candidates.push(text)
  }

  // 3. First balanced-looking {...} substring
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1))
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const recognized =
          'audit_findings' in parsed ||
          'journal_queue_status' in parsed ||
          'quarterly_forecast_1q' in parsed ||
          'executive_summary' in parsed ||
          'findings' in parsed ||
          'rule_version' in parsed ||
          'data_sha256' in parsed ||
          'answer' in parsed ||
          'summary_narrative' in parsed

        if (recognized) {
          const proseOutsideFence = fenceMatch
            ? text.replace(fenceMatch[0], '').trim()
            : text.startsWith('{')
              ? ''
              : text.slice(0, firstBrace).trim()

          const narrativeText = String(
            parsed.answer ||
              parsed.summary_narrative ||
              parsed.response ||
              parsed.executive_summary ||
              proseOutsideFence ||
              '',
          ).trim()

          return {
            isStructured: true,
            data: parsed,
            rawJson: JSON.stringify(parsed, null, 2),
            plainText: text,
            narrativeText,
          }
        }
      }
    } catch {
      // Try next candidate
    }
  }

  return { isStructured: false, data: null, rawJson: '', plainText: text, narrativeText: text }
}

/**
 * Extracts the base scenario forecast object from flexible AI payloads.
 */
export function extractBaseForecast(forecast) {
  if (!forecast || typeof forecast !== 'object') return null
  return forecast.base || forecast.scenarios?.base || forecast
}

/**
 * Formats an AI-provided numeric value or decimal string into Indonesian Rupiah.
 */
export function formatAiRupiah(value) {
  if (value === null || value === undefined || value === '') return 'Rp 0,00'
  const num = Number(String(value).replace(/,/g, ''))
  if (!Number.isFinite(num)) return String(value)
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)
}

/**
 * Collects unique transaction IDs / UUIDs from known Aruna AI fields
 * so they can be tucked inside the collapsed technical accordion.
 */
export function extractTransactionIds(data) {
  if (!data || typeof data !== 'object') return []
  const out = new Set()

  const addAll = (arr) => {
    if (!Array.isArray(arr)) return
    arr.forEach((id) => {
      if (id !== null && id !== undefined && String(id).trim()) {
        out.add(String(id).trim())
      }
    })
  }

  addAll(data.transaction_ids)
  addAll(data.audit_findings?.transaction_ids)
  addAll(data.journal_queue_status?.transaction_ids)
  if (Array.isArray(data.findings)) {
    data.findings.forEach((f) => addAll(f?.transaction_ids))
  }

  return [...out]
}

const QUEUE_KEY_LABELS = [
  ['draft', 'Draft'],
  ['pending_supervisor_approval', 'Menunggu ACC Supervisor'],
  ['pending_supervisor', 'Menunggu ACC Supervisor'],
  ['pending_review', 'Menunggu ACC Supervisor'],
  ['pending_admin_approval', 'Menunggu ACC Admin'],
  ['pending_admin', 'Menunggu ACC Admin'],
  ['needs_revision', 'Perlu Revisi'],
  ['approved_posted', 'Approved & Posted'],
  ['posted', 'Approved & Posted'],
  ['rejected', 'Ditolak'],
]

export function normalizeQueueItems(queueObj) {
  if (!queueObj || typeof queueObj !== 'object') return []
  const merged = new Map()
  for (const [key, label] of QUEUE_KEY_LABELS) {
    if (key in queueObj) {
      const rawVal = queueObj[key]
      const count =
        typeof rawVal === 'number'
          ? rawVal
          : typeof rawVal === 'string' && rawVal.trim() !== '' && Number.isFinite(Number(rawVal))
            ? Number(rawVal)
            : null
      if (count !== null && !merged.has(label)) {
        merged.set(label, count)
      }
    }
  }
  return [...merged.entries()].map(([label, count]) => ({ label, count }))
}
