import AppSelect from '../common/AppSelect'
import { useCallback, useEffect, useState } from 'react'
import {
  getAISettings,
  resetAICustomRules,
  testAISettings,
  updateAISettings,
} from '../../services/apiService'

const PROVIDER_OPTIONS = [
  { value: 'gemini', label: 'Google Gemini (Default)', modelPlaceholder: 'gemini-2.5-flash' },
  { value: 'openai', label: 'OpenAI', modelPlaceholder: 'gpt-4o-mini' },
  { value: 'groq', label: 'Groq (OpenAI-compatible)', modelPlaceholder: 'llama-3.3-70b-versatile' },
  { value: 'openrouter', label: 'OpenRouter', modelPlaceholder: 'openai/gpt-4o-mini' },
  { value: 'anthropic', label: 'Anthropic Claude', modelPlaceholder: 'claude-3-5-sonnet-latest' },
  { value: 'openai_compatible', label: 'Custom OpenAI-Compatible URL', modelPlaceholder: 'gpt-4o-mini / llama3' },
]

const AI_QUESTIONS = [
  { key: 'high_value_anomaly', label: 'Deteksi transaksi bernilai besar / tidak wajar' },
  { key: 'cashflow_reconciliation', label: 'Pemeriksaan kecocokan arus kas & saldo' },
  { key: 'journal_compliance', label: 'Pengawasan kepatuhan jurnal & dual-approval' },
  { key: 'ar_aging_risk', label: 'Evaluasi risiko piutang macet (AR)' },
  { key: 'ap_due_risk', label: 'Evaluasi kewajiban utang jatuh tempo (AP)' },
  { key: 'opex_consistency', label: 'Konsistensi pengeluaran operasional (Opex)' },
  { key: 'duplicate_detection', label: 'Deteksi duplikasi atau transaksi berulang mencurigakan' },
  { key: 'forecast_conservatism', label: 'Kehati-hatian proyeksi arus kas 1Q (konservatif)' },
  { key: 'finding_sensitivity', label: 'Ketatnya pelaporan temuan berisiko sedang/rendah' },
  { key: 'internal_control_advice', label: 'Penekanan rekomendasi kontrol internal & korektif' },
]

const SCALE_OPTIONS = [
  { value: 1, label: 'Sangat Tidak Penting' },
  { value: 2, label: 'Tidak Penting' },
  { value: 3, label: 'Cukup Penting' },
  { value: 4, label: 'Penting' },
  { value: 5, label: 'Sangat Penting' },
]

export default function AISettingsPanel({ idToken, operatingMode = 'lean', health, loadingStatus, onRefreshStatus }) {
  const isLeanMode = operatingMode === 'lean'
  const [loading, setLoading] = useState(false)
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [provider, setProvider] = useState('gemini')
  const [modelInput, setModelInput] = useState('')
  const [baseUrlInput, setBaseUrlInput] = useState('')
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [savingKey, setSavingKey] = useState(false)
  const [testingKey, setTestingKey] = useState(false)

  const [questionnaire, setQuestionnaire] = useState({})
  const [customDescription, setCustomDescription] = useState('')
  const [savingRules, setSavingRules] = useState(false)

  const loadSettings = useCallback(async () => {
    if (!idToken || isLeanMode) return
    setLoading(true)
    setError('')
    const res = await getAISettings(idToken)
    setLoading(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    const data = res.data || {}
    setSettings(data)
    setProvider(data.provider || 'gemini')
    setModelInput(data.model || '')
    setBaseUrlInput(data.base_url || '')
    setQuestionnaire(data.questionnaire || {})
    setCustomDescription(data.custom_description || '')
  }, [idToken, isLeanMode])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadSettings()
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadSettings])

  async function handleSaveApiKey(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    const trimmedKey = apiKeyInput.trim()
    const trimmedBaseUrl = baseUrlInput.trim()
    const trimmedModel = modelInput.trim()
    const existingProviderKey = settings?.provider_keys?.[provider]?.configured
    if (!trimmedKey && !existingProviderKey) {
      setError('Masukkan AI Agent API Key terlebih dahulu.')
      return
    }
    if (provider === 'openai_compatible' && !trimmedBaseUrl) {
      setError('Base URL kustom wajib diisi untuk provider OpenAI-Compatible.')
      return
    }
    setSavingKey(true)
    const payload = {
      idToken,
      provider,
      model: trimmedModel,
      baseUrl: trimmedBaseUrl,
    }
    if (trimmedKey) {
      payload.apiKey = trimmedKey
    }
    const res = await updateAISettings(payload)
    setSavingKey(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setSettings(res.data)
    setApiKeyInput('')
    setNotice('Pengaturan provider & AI Agent API Key berhasil disimpan (terenkripsi di server).')
  }

  async function handleTestConnection() {
    setError('')
    setNotice('')
    setTestingKey(true)
    const res = await testAISettings({
      idToken,
      provider,
      model: modelInput.trim(),
      baseUrl: baseUrlInput.trim(),
      apiKey: apiKeyInput.trim() || undefined,
    })
    setTestingKey(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setNotice(`Koneksi berhasil ke ${res.data?.provider || provider} (${res.data?.model || modelInput || 'default'}).`)
  }

  async function handleClearApiKey() {
    setError('')
    setNotice('')
    setSavingKey(true)
    const res = await updateAISettings({ idToken, provider, apiKey: '', baseUrl: '', model: '' })
    setSavingKey(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setSettings(res.data)
    setApiKeyInput('')
    setBaseUrlInput('')
    setModelInput('')
    setNotice(`API Key ${provider} dihapus; sistem kembali menggunakan konfigurasi default server.`)
  }

  function handleSelectScore(key, score) {
    setQuestionnaire((prev) => ({ ...prev, [key]: score }))
  }

  async function handleSaveRules(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const missing = AI_QUESTIONS.some(
      (q) => !questionnaire[q.key] || questionnaire[q.key] < 1 || questionnaire[q.key] > 5,
    )
    if (missing) {
      setError('Seluruh 10 pertanyaan kuisioner wajib diisi.')
      return
    }

    const cleanDesc = customDescription.trim()
    if (cleanDesc.length < 20) {
      setError('Deskripsi rinci aturan AI wajib diisi minimal 20 karakter.')
      return
    }

    setSavingRules(true)
    const res = await updateAISettings({
      idToken,
      useCustomRules: true,
      questionnaire,
      customDescription: cleanDesc,
    })
    setSavingRules(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setSettings(res.data)
    setNotice('Aturan AI kustom berhasil disimpan dan aktif digunakan.')
  }

  async function handleResetRules() {
    setError('')
    setNotice('')
    setSavingRules(true)
    const res = await resetAICustomRules(idToken)
    setSavingRules(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setSettings(res.data)
    setQuestionnaire({})
    setCustomDescription('')
    setNotice('Aturan AI dikembalikan ke aturan default bawaan.')
  }

  const answeredCount = AI_QUESTIONS.filter(
    (q) => questionnaire[q.key] >= 1 && questionnaire[q.key] <= 5,
  ).length

  return (
    <>
      {isLeanMode && (
        <div className="alert alert-warning" role="status" style={{ marginBottom: 0 }}>
          <strong>Mode Lean (UMKM):</strong> Pada mode ini, AI Agent API Key dikelola oleh platform
          (cooldown 1 audit / 7 hari) dan aturan AI kustom dinonaktifkan. Ubah ke mode{' '}
          <strong>Growth</strong> atau <strong>Enterprise</strong> di menu{' '}
          <strong>Mode Operasi</strong> untuk menggunakan BYOK &amp; aturan AI kustom.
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

      <section className="dash-card" aria-labelledby="backend-status-title">
        <div className="dash-card-head">
          <div>
            <h2 id="backend-status-title" className="dash-card-title">Kondisi Backend</h2>
            <p className="dash-card-desc">Status koneksi layanan aplikasi.</p>
          </div>
          <span role="status" className={`conn-pill ${loadingStatus ? 'conn-warn' : health?.ok ? 'conn-ok' : 'conn-err'}`}>
            <span className="conn-dot" aria-hidden="true" />
            {loadingStatus ? 'Memeriksa' : health?.ok ? 'Terhubung' : 'Belum terhubung'}
          </span>
        </div>
        <div className="table-actions">
          <button type="button" className="btn btn-outline" onClick={onRefreshStatus} disabled={loadingStatus}>
            {loadingStatus ? 'Memeriksa...' : 'Periksa koneksi'}
          </button>
        </div>
      </section>

      <section className="dash-card">
        <div className="dash-card-head">
          <div>
            <h2 className="dash-card-title">AI Provider &amp; API Key (BYOK Admin)</h2>
            <p className="dash-card-desc">
              Default server: {settings?.server_provider || 'gemini'} · {settings?.server_model || 'default'}
            </p>
            <p className="dash-card-desc">
              {settings?.provider_keys?.[provider]?.configured
                ? `Aktif (${provider}): Key Kustom (${settings.provider_keys[provider].masked_key})`
                : settings?.has_custom_api_key
                  ? `Aktif (${settings.provider || 'gemini'}): Key Kustom (${settings.masked_api_key})`
                  : settings?.server_default_key_ready
                    ? `Aktif: Default Server (${settings?.server_provider || 'gemini'})`
                    : 'Belum ada AI Agent API Key yang terkonfigurasi.'}
            </p>
          </div>
          {loading && <span className="status-badge badge-info">Memuat...</span>}
        </div>

        <form className="dash-form" onSubmit={handleSaveApiKey}>
          <div className="field">
            <label className="field-label" htmlFor="ai-provider-select">
              Provider AI
            </label>
            <AppSelect
              id="ai-provider-select"
              className="dash-select"
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              disabled={savingKey || testingKey || isLeanMode}
            >
              {PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}{settings?.provider_keys?.[opt.value]?.configured ? ' (Key tersimpan)' : ''}
                </option>
              ))}
            </AppSelect>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="ai-model-input">
              Model (Opsional)
            </label>
            <input
              id="ai-model-input"
              type="text"
              className="dash-input field-mono"
              placeholder={PROVIDER_OPTIONS.find((p) => p.value === provider)?.modelPlaceholder || 'default model'}
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              disabled={savingKey || testingKey || isLeanMode}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="ai-base-url-input">
              Base URL Kustom {provider === 'openai_compatible' ? '(Wajib)' : '(Opsional)'}
            </label>
            <input
              id="ai-base-url-input"
              type="url"
              className="dash-input field-mono"
              placeholder="https://api.example.com/v1"
              value={baseUrlInput}
              onChange={(e) => setBaseUrlInput(e.target.value)}
              disabled={savingKey || testingKey || isLeanMode}
            />
            <span className="field-hint">
              Wajib <code>https://</code>. IP private/metadata/loopback diblokir demi keamanan (SSRF).
            </span>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="ai-agent-key">
              AI Agent API Key ({provider})
            </label>
            <input
              id="ai-agent-key"
              type={showApiKey ? 'text' : 'password'}
              className="dash-input field-mono"
              placeholder={
                settings?.provider_keys?.[provider]?.configured
                  ? `Key tersimpan: ${settings.provider_keys[provider].masked_key} (kosongkan jika tidak mengganti)`
                  : 'Masukkan AI Agent API Key'
              }
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              disabled={savingKey || testingKey || isLeanMode}
              autoComplete="off"
            />
            <span className="field-hint">
              Disimpan terenkripsi AES-256-GCM di server dan tidak pernah disimpan di localStorage browser.
            </span>
          </div>

          <div className="table-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setShowApiKey((prev) => !prev)}
            >
              {showApiKey ? 'Sembunyikan' : 'Lihat'}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleTestConnection}
              disabled={savingKey || testingKey || isLeanMode}
            >
              {testingKey ? 'Menguji...' : 'Uji Koneksi'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingKey || testingKey || isLeanMode}>
              {savingKey ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
            {(settings?.provider_keys?.[provider]?.configured || settings?.has_custom_api_key) && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleClearApiKey}
                disabled={savingKey || testingKey || isLeanMode}
              >
                Pakai Default
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="dash-card">
        <div className="dash-card-head">
          <div>
            <h2 className="dash-card-title">Kustomisasi Aturan AI</h2>
            <p className="dash-card-desc">
              Isi 10 kuisioner prioritas dan deskripsi rinci aturan. Jika tidak diisi, sistem menggunakan aturan default bawaan.
            </p>
          </div>
          <span
            className={`status-badge ${settings?.use_custom_rules ? 'badge-success' : 'badge-info'}`}
            style={{ marginTop: 0 }}
          >
            {settings?.use_custom_rules ? 'Aturan Kustom Aktif' : 'Aturan Default Aktif'}
          </span>
        </div>

        <form className="dash-form" onSubmit={handleSaveRules}>
          <div className="ai-q-list">
            {AI_QUESTIONS.map((q, idx) => (
              <div key={q.key} className="ai-q-item">
                <label className="ai-q-title" htmlFor={`ai-score-${q.key}`}>
                  {idx + 1}. {q.label}
                </label>
                <AppSelect
                  id={`ai-score-${q.key}`}
                  className="dash-select"
                  value={questionnaire[q.key] ?? ''}
                  onChange={(event) => handleSelectScore(q.key, Number(event.target.value))}
                  disabled={savingRules || isLeanMode}
                >
                  <option value="" disabled>Pilih tingkat prioritas</option>
                  {SCALE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.value}. {opt.label}</option>
                  ))}
                </AppSelect>
              </div>
            ))}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="ai-custom-desc">
              Deskripsi Rinci Aturan AI (Wajib setelah mengisi kuisioner)
            </label>
            <textarea
              id="ai-custom-desc"
              className="dash-textarea"
              rows={4}
              placeholder="Jelaskan secara rinci batasan, prioritas pemeriksaan, atau kebijakan khusus perusahaan untuk AI Auditor..."
              value={customDescription}
              onChange={(e) => setCustomDescription(e.target.value)}
              disabled={savingRules}
            />
            <span className="field-hint">
              Terisi {answeredCount}/10 kuisioner · Deskripsi minimal 20 karakter.
            </span>
          </div>

          <div className="table-actions">
            <button type="submit" className="btn btn-primary" disabled={savingRules}>
              {savingRules ? 'Menyimpan...' : 'Simpan Aturan Kustom'}
            </button>
            {settings?.use_custom_rules && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleResetRules}
                disabled={savingRules}
              >
                Gunakan Aturan Default
              </button>
            )}
          </div>
        </form>
      </section>
    </>
  )
}
