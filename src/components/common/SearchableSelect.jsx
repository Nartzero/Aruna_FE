import { useEffect, useId, useMemo, useRef, useState } from 'react'

/**
 * Reusable searchable combobox/select for UUID-backed reference fields.
 * Displays human-readable labels to users while submitting valid UUIDs internally.
 */
export default function SearchableSelect({
  id,
  label,
  value = '',
  onChange,
  options = [],
  placeholder = 'Pilih data...',
  searchPlaceholder = 'Cari kode, nama, atau status...',
  loading = false,
  required = false,
  error = '',
  emptyText = 'Belum ada data tersedia.',
  emptyActionLabel = '',
  onEmptyAction,
  onRetry,
  retryLabel = 'Coba lagi',
  showCopyUuid = false,
  disabled = false,
  allowClear = true,
  ariaLabel,
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState(false)
  const rootRef = useRef(null)
  const searchInputRef = useRef(null)
  const listId = useId()
  const triggerRef = useRef(null)
  const listRef = useRef(null)
  const [activeIndex, setActiveIndex] = useState(-1)

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((opt) => {
      const hay = `${opt.label || ''} ${opt.sublabel || ''} ${opt.keywords || ''} ${opt.badge || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [options, query])

  useEffect(() => {
    if (!open) return undefined
    window.dispatchEvent(new Event('aruna:layer-open'))
    function handleOutside(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('focusin', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('focusin', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [open])

  useEffect(() => {
    if (open) {
      const tid = window.setTimeout(() => {
        searchInputRef.current?.focus()
      }, 0)
      return () => window.clearTimeout(tid)
    }
    return undefined
  }, [open])

  function handleSelect(opt) {
    if (opt.disabled) return
    onChange?.(opt.value, opt)
    setOpen(false)
    setQuery('')
    setActiveIndex(-1)
    triggerRef.current?.focus()
  }

  function handleClear(e) {
    e.stopPropagation()
    onChange?.('', null)
  }

  async function handleCopyUuid(e) {
    e.stopPropagation()
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Ignore clipboard errors in restricted browsers
    }
  }

  const triggerText = loading
    ? 'Memuat data...'
    : selected
      ? selected.label
      : error && options.length === 0
        ? 'Gagal memuat data'
        : options.length === 0
          ? emptyText
          : placeholder

  return (
    <div className="ss-root" ref={rootRef}>
      {label && (
        <label className="field-label" htmlFor={id}>
          {label}
          {required && <span className="ss-req"> *</span>}
        </label>
      )}

      <div className="ss-control-row">
        <button
          id={id}
          ref={triggerRef}
          type="button"
          className={`dash-input ss-trigger ${error ? 'ss-trigger-error' : ''} ${!selected ? 'ss-placeholder' : ''}`}
          onClick={() => {
            if (disabled) return
            setOpen((prev) => !prev)
            setQuery('')
            setActiveIndex(-1)
          }}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open && !loading && filtered.length ? listId : undefined}
          aria-label={ariaLabel || label || placeholder}
        >
          <span className="ss-trigger-text">{triggerText}</span>
          <span className="ss-trigger-actions">
            {selected?.badge && (
              <span className="ss-badge">{selected.badge}</span>
            )}
            {selected && allowClear && !required && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                className="ss-clear"
                title="Hapus pilihan"
                onClick={handleClear}
              >
                ×
              </span>
            )}
            <svg className="ss-caret" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </span>
        </button>

        {showCopyUuid && value && (
          <button
            type="button"
            className="btn btn-outline btn-sm ss-copy-btn"
            onClick={handleCopyUuid}
            title={`Salin UUID: ${value}`}
          >
            {copied ? 'Disalin' : 'UUID'}
          </button>
        )}
      </div>

      {open && (
        <div className="ss-dropdown">
          <div className="ss-search-wrap">
            <input
              ref={searchInputRef}
              type="text"
              className="dash-input ss-search"
              placeholder={searchPlaceholder}
              value={query}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={true}
              aria-controls={!loading && filtered.length ? listId : undefined}
              aria-activedescendant={activeIndex >= 0 && filtered[activeIndex] ? `${listId}-option-${activeIndex}` : undefined}
              aria-label={searchPlaceholder}
              onChange={(e) => { setQuery(e.target.value); setActiveIndex(-1) }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  const enabled = filtered.map((opt, index) => opt.disabled ? -1 : index).filter(index => index >= 0)
                  if (!enabled.length) return
                  const position = enabled.indexOf(activeIndex)
                  const next = e.key === 'ArrowDown' ? (position + 1) % enabled.length : (position <= 0 ? enabled.length - 1 : position - 1)
                  setActiveIndex(enabled[next])
                  listRef.current?.children[enabled[next]]?.scrollIntoView({ block: 'nearest' })
                } else if (e.key === 'Enter' && activeIndex >= 0 && filtered[activeIndex] && !filtered[activeIndex].disabled) {
                  e.preventDefault()
                  handleSelect(filtered[activeIndex])
                }
              }}
            />
          </div>

          {loading ? (
            <div className="ss-empty">Memuat daftar...</div>
          ) : error && options.length === 0 ? (
            <div className="ss-empty" role="alert">
              <div className="ss-empty-error">{error}</div>
              {onRetry && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => {
                    onRetry()
                  }}
                >
                  {retryLabel}
                </button>
              )}
            </div>
          ) : filtered.length === 0 ? (
            <div className="ss-empty">
              <div>{options.length === 0 ? emptyText : 'Tidak ada hasil yang cocok.'}</div>
              {emptyActionLabel && onEmptyAction && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => {
                    setOpen(false)
                    onEmptyAction()
                  }}
                >
                  {emptyActionLabel}
                </button>
              )}
            </div>
          ) : (
            <div id={listId} className="ss-list" ref={listRef} role="listbox" aria-label={ariaLabel || label || placeholder}>
              {filtered.map((opt, index) => {
                const isSelected = opt.value === value
                return (
                  <button
                    key={opt.value}
                    id={`${listId}-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    className={`ss-option ${isSelected ? 'active' : ''} ${activeIndex === index ? 'highlighted' : ''}`}
                    onClick={() => handleSelect(opt)}
                  >
                    <div className="ss-option-main">
                      <div className="ss-option-details">
                        <span className="ss-option-label">{opt.label}</span>
                        {opt.sublabel && <div className="ss-option-sub">{opt.sublabel}</div>}
                      </div>
                      {opt.badge && <span className="ss-badge">{opt.badge}</span>}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {options.length > 0 && emptyActionLabel && onEmptyAction && (
            <div className="ss-footer">
              <button
                type="button"
                className="ss-footer-btn"
                onClick={() => {
                  setOpen(false)
                  onEmptyAction()
                }}
              >
                {emptyActionLabel}
              </button>
            </div>
          )}
        </div>
      )}

      {!open && options.length === 0 && !loading && !error && emptyActionLabel && onEmptyAction && (
        <div className="ss-inline-empty">
          <span>{emptyText}</span>{' '}
          <button type="button" className="ss-link-btn" onClick={onEmptyAction}>
            {emptyActionLabel}
          </button>
        </div>
      )}

      {error && (
        <div className="ss-error" role="alert">
          <span>{error}</span>
          {onRetry && (
            <>
              {' '}
              <button type="button" className="ss-link-btn" onClick={onRetry}>
                {retryLabel}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
