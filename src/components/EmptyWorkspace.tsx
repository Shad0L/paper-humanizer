import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  ClipboardPaste,
  Clock,
  FileText,
  FlaskConical,
  FolderOpen,
  Github,
  LoaderCircle,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { COPY } from '../config/copy'
import { EXTERNAL_LINKS } from '../config/links'
import { formatBytes } from '../core/workflow'
import type { DocumentAST } from '../core/types'
import {
  errorMessage,
  libraryWithMeta,
  load,
  loadSample,
  type LibraryEntry,
} from '../store'
import { Files, importFile } from './Files'
import { SettingsPanel } from './Settings'
import { ThemeToggle } from './ThemeToggle'
import { MobileMoreMenu } from './MobileMoreMenu'
import { Button } from './ui/button'
import { MEDIA_QUERIES, useMediaQuery } from '../lib/viewport'

function PaperIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 152 118">
      <g strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
        <path
          d="M29 33 84 18q5-1 6 4l18 65q1 5-4 6l-55 15q-5 1-6-4L25 39q-1-5 4-6Z"
          fill="#e2e8ff"
          stroke="#acb9fc"
        />
        <g transform="rotate(7 79 61)">
          <path
            d="M52 13h39l19 19v61q0 6-6 6H52q-6 0-6-6V19q0-6 6-6Z"
            fill="white"
            stroke="#6174ee"
          />
          <path d="M91 13v14q0 5 5 5h14" fill="#e2e8ff" stroke="#6174ee" />
          <path d="M60 38h18" stroke="#6475ec" strokeWidth="4" />
          <path d="M60 52h36M60 63h36M60 74h21" stroke="#c0cbf7" strokeWidth="3" />
        </g>
        <circle cx="107" cy="85" r="21" fill="#485beb" stroke="white" strokeWidth="3" />
        <path d="M107 94V76m-7 7 7-7 7 7" stroke="white" strokeWidth="2.6" fill="none" />
        <path d="M26 10v12m-6-6h12m98 31v9m-4.5-4.5h9" stroke="#8fa1fa" strokeWidth="2.5" />
      </g>
    </svg>
  )
}

export function EmptyWorkspace({
  notice,
  activeDoc,
  onResumeActive,
  onEnteredWorkspace,
}: {
  notice: string
  activeDoc?: DocumentAST
  onResumeActive?: () => void
  onEnteredWorkspace?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [panel, open] = useState<'settings' | 'library' | 'paste' | ''>('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [recentDocs, setRecentDocs] = useState<LibraryEntry[]>([])
  const isMobile = useMediaQuery(MEDIA_QUERIES.mobile)
  const close = () => open('')

  useEffect(() => {
    let active = true
    libraryWithMeta()
      .then((items) => {
        if (active) setRecentDocs(items)
      })
      .catch(() => {
        if (active) setRecentDocs([])
      })
    return () => {
      active = false
    }
  }, [panel, activeDoc?.id])

  async function read(file?: File) {
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      await importFile(file)
      onEnteredWorkspace?.()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function openSample(lang: 'zh' | 'en') {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await loadSample(lang)
      onEnteredWorkspace?.()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function openRecent(id: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await load(id)
      onEnteredWorkspace?.()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const activeRewrittenCount = activeDoc
    ? activeDoc.blocks.filter((b) => !b.locked && b.versions.length > 0).length
    : 0
  const activeRewritableCount = activeDoc
    ? activeDoc.blocks.filter((b) => !b.locked).length
    : 0

  return (
    <div className="app welcome">
      <header className="top">
        <div className="brand">
          <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
          <span className="truncate">Paper Humanizer</span>
        </div>
        {isMobile ? (
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              className="mobile-header-icon"
              disabled={busy}
              onClick={() => open('settings')}
              title={COPY.mobile.settingsTitle}
              aria-label={COPY.mobile.settingsTitle}
            >
              <Settings />
            </Button>
            <MobileMoreMenu busy={busy} onLocalDocs={() => open('library')} />
          </div>
        ) : (
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <Button asChild size="icon" variant="ghost" title={COPY.links.docsTitle}>
              <a href={EXTERNAL_LINKS.docs} target="_blank" rel="noopener noreferrer">
                <BookOpen />
              </a>
            </Button>
            <Button asChild size="icon" variant="ghost" title={COPY.links.githubTitle}>
              <a href={EXTERNAL_LINKS.github} target="_blank" rel="noopener noreferrer">
                <Github />
              </a>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => open('library')}
              title="本地文档"
            >
              <FolderOpen />
              本地文档
            </Button>
            <ThemeToggle />
            <Button
              size="icon"
              variant="ghost"
              disabled={busy}
              onClick={() => open('settings')}
              title="设置中心"
            >
              <Settings />
            </Button>
          </div>
        )}
      </header>
      <main className="home-main">
        {activeDoc && activeDoc.id && onResumeActive && (
          <section className="home-session-card" aria-label={COPY.home.continueSessionTitle}>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-primary">
                {COPY.home.continueSessionTitle}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-ink">
                <FileText className="size-4! text-primary" />
                <span className="truncate">{activeDoc.name}</span>
              </div>
              <div className="mt-0.5 text-xs text-muted">
                {activeDoc.blocks.length} 段 · {COPY.home.continueSessionRewrittenPrefix}{' '}
                {activeRewrittenCount} / {activeRewritableCount} 段
              </div>
            </div>
            <Button type="button" onClick={onResumeActive} disabled={busy}>
              {COPY.home.continueSessionAction}
              <ArrowRight />
            </Button>
          </section>
        )}

        <section
          className="import-zone"
          data-dragging={dragging}
          aria-busy={busy}
          onDragOver={(event) => {
            event.preventDefault()
            if (!busy) setDragging(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              setDragging(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void read(event.dataTransfer.files[0])
          }}
        >
          <PaperIcon />
          <h1>{busy ? '正在解析文档…' : dragging ? '松开即可导入文档' : '导入论文，开始改写'}</h1>
          <p className="home-tagline">{COPY.home.tagline}</p>
          <input
            ref={input}
            hidden
            type="file"
            accept=".docx,.pdf,.md,.txt"
            onChange={(event) => {
              void read(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button
              className="h-11 px-5 sm:px-6"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? <LoaderCircle className="animate-spin" /> : <Upload />}
              {COPY.home.uploadButton}
            </Button>
            <Button
              className="h-11 px-5 sm:px-6"
              variant="outline"
              disabled={busy}
              onClick={() => open('paste')}
            >
              <ClipboardPaste />
              {COPY.home.pasteButton}
            </Button>
            <Button
              className="h-11 px-4 sm:px-5"
              variant="secondary"
              disabled={busy}
              onClick={() => void openSample('zh')}
            >
              <FlaskConical />
              {COPY.home.trySampleZh}
            </Button>
            <Button
              className="h-11 px-4 sm:px-5"
              variant="secondary"
              disabled={busy}
              onClick={() => void openSample('en')}
            >
              <FlaskConical />
              {COPY.home.trySampleEn}
            </Button>
          </div>
          <p className="mt-4 text-xs tracking-wide text-muted">{COPY.home.uploadDesc}</p>
          {(error || notice) && (
            <p className="mt-4 text-sm text-[var(--diag-error-text)]" role="alert">
              {error || notice}
            </p>
          )}
        </section>

        {recentDocs.length > 0 && (
          <section className="home-recent-section" aria-label={COPY.home.recentDocsTitle}>
            <div className="home-recent-header">
              <h2>
                <Clock className="size-4! text-primary" />
                {COPY.home.recentDocsTitle}
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="tiny"
                onClick={() => open('library')}
                disabled={busy}
              >
                {COPY.home.recentDocsManage}
              </Button>
            </div>
            <div className="home-recent-list">
              {recentDocs.slice(0, 6).map(({ doc: d, sizeBytes }) => {
                const rewritten = d.blocks.filter((b) => !b.locked && b.versions.length > 0).length
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="home-recent-item"
                    disabled={busy}
                    onClick={() => void openRecent(d.id)}
                  >
                    <FileText className="size-5!" />
                    <span className="min-w-0 flex-1">
                      <strong>{d.name}</strong>
                      <small>
                        {d.blocks.length} 段 · {COPY.home.continueSessionRewrittenPrefix}{' '}
                        {rewritten} 段 · {formatBytes(sizeBytes)}
                      </small>
                    </span>
                    <ArrowRight className="size-4! text-muted" />
                  </button>
                )
              })}
            </div>
          </section>
        )}

        <p className="flex items-start gap-2 text-xs leading-5 text-muted">
          <ShieldCheck className="mt-px text-emerald-500" />
          {COPY.home.privacyNote}
        </p>
      </main>
      {panel === 'settings' ? (
        <SettingsPanel route="rewrite" close={close} />
      ) : (
        panel && <Files mode={panel} close={close} onOpened={onEnteredWorkspace} />
      )}
    </div>
  )
}
