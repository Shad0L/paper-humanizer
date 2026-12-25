import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'
import { COPY } from '../../config/copy'

export function Combobox({
  value,
  onChange,
  suggestions,
  placeholder = COPY.settings.modelIdPlaceholder,
  emptyHint,
  disabled = false,
  ariaLabel,
  openSignal = 0,
}: {
  value: string
  onChange: (value: string) => void
  suggestions: readonly string[]
  placeholder?: string
  emptyHint?: string
  disabled?: boolean
  ariaLabel?: string
  openSignal?: number
}) {
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    if (openSignal > 0 && !disabled) {
      setShowAll(true)
      setOpen(true)
      setActiveIndex(-1)
    }
  }, [openSignal, disabled])

  const filtered = useMemo(() => {
    if (showAll) return suggestions
    const q = value.trim().toLowerCase()
    if (!q) return suggestions
    const exact = suggestions.some((s) => s.toLowerCase() === q)
    if (exact) return suggestions
    const tokens = q.split(/\s+/).filter(Boolean)
    return suggestions.filter((s) => {
      const lower = s.toLowerCase()
      return tokens.every((tok) => lower.includes(tok))
    })
  }, [suggestions, value, showAll])

  useEffect(() => {
    if (!open) return
    function handleOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [open])

  function pick(item: string) {
    onChange(item)
    setOpen(false)
    setShowAll(false)
    setActiveIndex(-1)
  }

  const emptyMessage =
    emptyHint ?? (suggestions.length ? COPY.settings.modelIdEmpty : COPY.settings.modelListNotLoaded)

  return (
    <div ref={rootRef} className="combobox relative">
      <input
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        className="pr-9!"
        onFocus={() => {
          setShowAll(false)
          if (suggestions.length) setOpen(true)
        }}
        onChange={(e) => {
          onChange(e.target.value)
          setShowAll(false)
          setActiveIndex(-1)
          if (suggestions.length) setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : -1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setOpen(true)
            setActiveIndex((prev) =>
              filtered.length ? (prev <= 0 ? filtered.length - 1 : prev - 1) : -1,
            )
          } else if (e.key === 'Enter' && open && activeIndex >= 0 && filtered[activeIndex]) {
            e.preventDefault()
            pick(filtered[activeIndex])
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={COPY.settings.modelIdToggleAria}
        className="combobox-toggle"
        onClick={() => {
          setShowAll(true)
          setOpen((prev) => !prev)
        }}
      >
        <ChevronDown className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </button>
      {open && !disabled && (
        <ul id={listId} role="listbox" className="combobox-list">
          {filtered.length ? (
            filtered.map((item, idx) => (
              <li key={item} role="option" aria-selected={item === value}>
                <button
                  type="button"
                  className={
                    'combobox-item ' +
                    (idx === activeIndex ? 'active ' : '') +
                    (item === value ? 'selected' : '')
                  }
                  onMouseDown={(e) => {
                    e.preventDefault()
                    pick(item)
                  }}
                >
                  <span className="truncate">{item}</span>
                  {item === value && <Check className="size-3.5! text-primary" />}
                </button>
              </li>
            ))
          ) : (
            <li className="combobox-empty">{emptyMessage}</li>
          )}
        </ul>
      )}
    </div>
  )
}
