import { useEffect, useRef, useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { COPY } from '../config/copy'
import { setThemeMode, useThemeStore, type ThemeMode } from '../core/theme'
import { Button } from './ui/button'

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode
  label: string
  desc: string
  Icon: typeof Monitor
}> = [
  { mode: 'system', label: COPY.theme.system, desc: COPY.theme.systemDesc, Icon: Monitor },
  { mode: 'light', label: COPY.theme.light, desc: COPY.theme.lightDesc, Icon: Sun },
  { mode: 'dark', label: COPY.theme.dark, desc: COPY.theme.darkDesc, Icon: Moon },
]

export function ThemeToggle() {
  const mode = useThemeStore((s) => s.mode)
  const resolved = useThemeStore((s) => s.resolved)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const currentOption = THEME_OPTIONS.find((item) => item.mode === mode) ?? THEME_OPTIONS[0]
  const TriggerIcon = mode === 'system' ? Monitor : resolved === 'dark' ? Moon : Sun

  return (
    <div ref={rootRef} className="theme-toggle relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        title={`${COPY.theme.buttonTitle}（${currentOption.label}）`}
        aria-label={`${COPY.theme.buttonAriaPrefix}${currentOption.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <TriggerIcon />
      </Button>
      {open && (
        <div className="theme-popover" role="menu" aria-label={COPY.theme.menuAria}>
          {THEME_OPTIONS.map(({ mode: itemMode, label, desc, Icon }) => {
            const active = mode === itemMode
            return (
              <button
                key={itemMode}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={'theme-option ' + (active ? 'active' : '')}
                onClick={() => {
                  setThemeMode(itemMode)
                  setOpen(false)
                }}
              >
                <Icon className="size-4!" />
                <span className="theme-option-copy">
                  <strong>{label}</strong>
                  <small>{desc}</small>
                </span>
                {active && <Check className="size-4! text-primary" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
