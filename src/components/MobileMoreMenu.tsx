import { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  CircleHelp,
  Download,
  Ellipsis,
  ExternalLink,
  FolderOpen,
  Github,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-react'
import { COPY } from '../config/copy'
import { EXTERNAL_LINKS } from '../config/links'
import { setThemeMode, useThemeStore, type ThemeMode } from '../core/theme'
import { Button } from './ui/button'

const THEME_ITEMS: ReadonlyArray<{
  mode: ThemeMode
  label: string
  Icon: typeof Monitor
}> = [
  { mode: 'system', label: COPY.theme.system, Icon: Monitor },
  { mode: 'light', label: COPY.theme.light, Icon: Sun },
  { mode: 'dark', label: COPY.theme.dark, Icon: Moon },
]

export function MobileMoreMenu({
  saved,
  showSavedStatus = false,
  importDisabled = false,
  busy = false,
  onLocalDocs,
  onImport,
  onExport,
  onAbout,
}: {
  saved?: boolean
  showSavedStatus?: boolean
  importDisabled?: boolean
  busy?: boolean
  onLocalDocs?: () => void
  onImport?: () => void
  onExport?: () => void
  onAbout?: () => void
}) {
  const mode = useThemeStore((s) => s.mode)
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

  return (
    <div ref={rootRef} className="mobile-more relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="mobile-header-icon"
        title={COPY.mobile.moreMenuTitle}
        aria-label={COPY.mobile.moreMenuAria}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Ellipsis />
      </Button>
      {open && (
        <div
          className="mobile-more-popover"
          role="menu"
          aria-label={COPY.mobile.moreMenuAria}
        >
          {showSavedStatus && (
            <div className="mobile-more-status" role="status">
              <ShieldCheck className="size-4! text-[var(--accent-success)]" />
              <span>{saved ? COPY.mobile.savedToLocal : COPY.mobile.unsaved}</span>
            </div>
          )}

          {onLocalDocs && (
            <button
              type="button"
              role="menuitem"
              className="mobile-more-item"
              disabled={busy}
              onClick={() => {
                setOpen(false)
                onLocalDocs()
              }}
            >
              <FolderOpen className="size-4!" />
              <span>{COPY.mobile.localDocs}</span>
            </button>
          )}

          {onImport && (
            <button
              type="button"
              role="menuitem"
              className="mobile-more-item"
              disabled={importDisabled}
              onClick={() => {
                setOpen(false)
                onImport()
              }}
            >
              <Upload className="size-4!" />
              <span>{COPY.mobile.importDoc}</span>
            </button>
          )}

          {onExport && (
            <button
              type="button"
              role="menuitem"
              className="mobile-more-item"
              onClick={() => {
                setOpen(false)
                onExport()
              }}
            >
              <Download className="size-4!" />
              <span>{COPY.mobile.exportDoc}</span>
            </button>
          )}

          <div className="mobile-more-divider" role="separator" />
          <div className="mobile-more-section-label">{COPY.mobile.themeSection}</div>
          <div className="mobile-more-theme-group" role="group" aria-label={COPY.theme.menuAria}>
            {THEME_ITEMS.map(({ mode: itemMode, label, Icon }) => {
              const active = mode === itemMode
              return (
                <button
                  key={itemMode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={'mobile-more-theme-btn ' + (active ? 'active' : '')}
                  onClick={() => {
                    setThemeMode(itemMode)
                    setOpen(false)
                  }}
                >
                  <Icon className="size-4!" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>

          <div className="mobile-more-divider" role="separator" />

          {onAbout && (
            <button
              type="button"
              role="menuitem"
              className="mobile-more-item"
              onClick={() => {
                setOpen(false)
                onAbout()
              }}
            >
              <CircleHelp className="size-4!" />
              <span>{COPY.mobile.aboutHelp}</span>
            </button>
          )}

          <a
            role="menuitem"
            className="mobile-more-item"
            href={EXTERNAL_LINKS.docs}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            <BookOpen className="size-4!" />
            <span>{COPY.links.docsLabel}</span>
            <ExternalLink className="ml-auto size-3.5! text-muted" />
          </a>

          <a
            role="menuitem"
            className="mobile-more-item"
            href={EXTERNAL_LINKS.github}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            <Github className="size-4!" />
            <span>{COPY.links.githubLabel}</span>
            <ExternalLink className="ml-auto size-3.5! text-muted" />
          </a>
        </div>
      )}
    </div>
  )
}
