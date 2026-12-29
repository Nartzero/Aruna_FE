import { Children, isValidElement } from 'react'
import SearchableSelect from './SearchableSelect'

// Render ordinary select options using the shared searchable menu.
export default function AppSelect({
  children,
  value,
  onChange,
  id,
  disabled,
  required,
  loading,
  error,
  emptyText,
  onRetry,
  retryLabel,
  placeholder,
  searchPlaceholder,
  ...props
}) {
  const options = []
  function collect(nodes, groupDisabled = false) {
    Children.forEach(nodes, (node) => {
      if (!isValidElement(node)) return
      if (node.type === 'optgroup') {
        collect(node.props.children, groupDisabled || node.props.disabled)
      } else if (node.type === 'option') {
        const label = Children.toArray(node.props.children).join('')
        options.push({
          value: String(node.props.value ?? label),
          label,
          disabled: groupDisabled || node.props.disabled,
        })
      }
    })
  }
  collect(children)
  return (
    <SearchableSelect
      id={id}
      value={value == null ? (options[0]?.value ?? '') : String(value)}
      options={options}
      disabled={disabled}
      required={required}
      loading={loading}
      error={error}
      emptyText={emptyText}
      onRetry={onRetry}
      retryLabel={retryLabel}
      allowClear={false}
      ariaLabel={props['aria-label'] || props.name || 'Pilih opsi'}
      placeholder={placeholder || 'Pilih opsi...'}
      searchPlaceholder={searchPlaceholder || 'Cari opsi...'}
      onChange={(next) => onChange?.({ target: { value: next, name: props.name }, currentTarget: { value: next, name: props.name } })}
    />
  )
}
