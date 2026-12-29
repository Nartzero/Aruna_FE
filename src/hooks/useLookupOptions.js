import { useCallback, useEffect, useRef, useState } from 'react'
import { listAccounts, listParties, listPeriods } from '../services/apiService'
import { formatDateID } from '../utils/money'

const PERIOD_TYPE_LABELS = {
  ANNUAL: 'Tahunan',
  MONTHLY: 'Bulanan',
  SUB_PERIOD: 'Sub-Periode',
}

export function formatPeriodOptions(periods = []) {
  return periods.map((p) => {
    const pt = String(p.period_type || 'MONTHLY').toUpperCase()
    const ptLabel = PERIOD_TYPE_LABELS[pt] || pt
    return {
      value: p.id,
      label: `[${ptLabel}] ${p.name} (${formatDateID(p.start_date)} – ${formatDateID(p.end_date)})`,
      badge: p.status,
      keywords: `${p.name} ${pt} ${ptLabel} ${p.start_date} ${p.end_date} ${p.status}`,
      raw: p,
    }
  })
}

export function formatAccountOptions(accounts = [], preferredTypes = []) {
  const prefSet = new Set(preferredTypes)
  const sorted =
    prefSet.size > 0
      ? [...accounts].sort((a, b) => {
          const aPref = prefSet.has(a.account_type) ? 0 : 1
          const bPref = prefSet.has(b.account_type) ? 0 : 1
          if (aPref !== bPref) return aPref - bPref
          return String(a.code).localeCompare(String(b.code))
        })
      : accounts

  return sorted.map((a) => ({
    value: a.id,
    label: `${a.code} - ${a.name}`,
    sublabel: a.is_cash_account ? 'Akun Kas / Bank' : '',
    badge: a.account_type,
    keywords: `${a.code} ${a.name} ${a.account_type}`,
    raw: a,
  }))
}

export function formatPartyOptions(parties = [], preferredTypes = []) {
  const prefSet = new Set(preferredTypes)
  const sorted =
    prefSet.size > 0
      ? [...parties].sort((a, b) => {
          const aPref = prefSet.has(a.party_type) ? 0 : 1
          const bPref = prefSet.has(b.party_type) ? 0 : 1
          if (aPref !== bPref) return aPref - bPref
          return String(a.code).localeCompare(String(b.code))
        })
      : parties

  return sorted.map((p) => ({
    value: p.id,
    label: `${p.code} - ${p.name}`,
    sublabel: p.email || p.tax_id || '',
    badge: p.party_type,
    keywords: `${p.code} ${p.name} ${p.email || ''} ${p.party_type}`,
    raw: p,
  }))
}

/**
 * Loads company-scoped lookup lists (periods, accounts, parties) on demand.
 */
export function useLookupOptions(
  idToken,
  { needPeriods = false, periodStatus = '', needAccounts = false, needParties = false } = {},
) {
  const [periods, setPeriods] = useState([])
  const [accounts, setAccounts] = useState([])
  const [parties, setParties] = useState([])
  const [periodsError, setPeriodsError] = useState('')
  const [accountsError, setAccountsError] = useState('')
  const [partiesError, setPartiesError] = useState('')
  const [loading, setLoading] = useState(false)
  const requestRef = useRef(0)
  const reload = useCallback(async () => {
    const token = idToken
    if (!token) return
    const request = ++requestRef.current
    setLoading(true)
    const tasks = []
    if (needPeriods) {
      setPeriodsError('')
      tasks.push(
        listPeriods({ idToken: token, status: periodStatus }).then((r) => {
          if (request !== requestRef.current) return
          if (r.ok && Array.isArray(r.data)) {
            setPeriods(r.data)
            setPeriodsError('')
          } else {
            setPeriods([])
            setPeriodsError(r.error || 'Gagal memuat daftar periode fiskal.')
          }
        }),
      )
    }
    if (needAccounts) {
      setAccountsError('')
      tasks.push(
        listAccounts({ idToken: token }).then((r) => {
          if (request !== requestRef.current) return
          if (r.ok && Array.isArray(r.data)) {
            setAccounts(r.data)
            setAccountsError('')
          } else {
            setAccounts([])
            setAccountsError(r.error || 'Gagal memuat daftar akun COA.')
          }
        }),
      )
    }
    if (needParties) {
      setPartiesError('')
      tasks.push(
        listParties({ idToken: token }).then((r) => {
          if (request !== requestRef.current) return
          if (r.ok && Array.isArray(r.data)) {
            setParties(r.data)
            setPartiesError('')
          } else {
            setParties([])
            setPartiesError(r.error || 'Gagal memuat daftar pihak.')
          }
        }),
      )
    }
    await Promise.all(tasks)
    if (request === requestRef.current) setLoading(false)
  }, [idToken, needPeriods, periodStatus, needAccounts, needParties])

  useEffect(() => {
    const tid = window.setTimeout(() => {
      void reload()
    }, 0)
    return () => {
      window.clearTimeout(tid)
      requestRef.current += 1
    }
  }, [reload])

  return {
    periods,
    accounts,
    parties,
    periodsError,
    accountsError,
    partiesError,
    loadingLookups: loading,
    reloadLookups: reload,
  }
}
