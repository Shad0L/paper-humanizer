import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import {
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
  Settings2,
  Download,
  Upload,
  ArrowRight,
  FlaskConical,
  Play,
  Pause,
  FileText,
  Sparkles,
  ShieldCheck,
  Cpu,
  ListTree,
  LockKeyhole,
  LockKeyholeOpen,
  ScanLine,
  Coins,
  X,
  SlidersHorizontal,
  CircleCheck,
  Settings,
  Ellipsis,
  RotateCw,
  Github,
  BookOpen,
  CircleHelp,
  ExternalLink,
  Columns2,
} from 'lucide-react'
import { COPY } from '../config/copy'
import { EXTERNAL_LINKS } from '../config/links'
import { chosen, strategies, promptKeys, type Strategy } from '../core/types'
import { Modal } from './ui/dialog'
import { compare, count } from '../core/length-guard'
import { mask } from '../core/mask'
import { resolveRouteConfig } from '../core/llm/reasoning'
import {
  isSampleDocId,
  shouldUseMockMode,
  hasConfiguredRoute,
  type RunAction,
} from '../core/samples'
import {
  countByFilter,
  countNarrativeHeadings,
  getRetryableBlockIds,
  groupOutlineBlocks,
  flattenOutline,
  matchesFilter,
  type ParagraphFilter,
} from '../core/workflow'
import { useDesk, modify, start, pause, clearQueue, structure, notify } from '../store'
import { Files } from './Files'
import { EmptyWorkspace } from './EmptyWorkspace'
import { SettingsPanel } from './Settings'
import { Paragraph, type DirtyEditHandle, type Run } from './Paragraph'
import { CompareView } from './CompareView'
import { ThemeToggle } from './ThemeToggle'
import { MobileMoreMenu } from './MobileMoreMenu'
import { Button } from './ui/button'
import { MEDIA_QUERIES, useMediaQuery } from '../lib/viewport'
import { useShallow } from 'zustand/react/shallow'

type Panel = 'export' | 'import' | 'library' | 'settings' | 'rules' | 'about' | ''
type AppView = 'home' | 'workbench' | 'compare'
type GuardModal = '' | 'task' | 'unsaved'

const OUTLINE_COLLAPSED_KEY = 'paper-humanizer:outline-collapsed'

function readOutlineCollapsed(): boolean {
  try {
    return localStorage.getItem(OUTLINE_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

const fmt = (v: number) => v.toLocaleString('en-US')

const FILTER_OPTIONS: ReadonlyArray<[ParagraphFilter, string]> = [
  ['all', COPY.workspace.filterAll],
  ['pending', COPY.workspace.filterPending],
  ['rewritten', COPY.workspace.filterRewritten],
  ['overlimit', COPY.workspace.filterOverlimit],
  ['locked', COPY.workspace.filterLocked],
]

export function App() {
  const { doc, settings, status, ready, saved, tasks, notice, mockRun } = useDesk(
    useShallow(({ doc, settings, status, ready, saved, tasks, notice, mockRun }) => ({
      doc,
      settings,
      status,
      ready,
      saved,
      tasks,
      notice,
      mockRun,
    })),
  )
  const [view, setView] = useState<AppView>(() => (doc.id ? 'workbench' : 'home'))
  const [guardModal, setGuardModal] = useState<GuardModal>('')
  const [initialRoute, setRoute] = useState<'structure' | 'rewrite'>('rewrite')
  const [panel, open] = useState<Panel>('')
  const [diff, toggle] = useState(true)
  const [mobile, show] = useState(false)
  const isMobile = useMediaQuery(MEDIA_QUERIES.mobile)
  const isCompactOutline = useMediaQuery(MEDIA_QUERIES.compactOutline)
  const [outlineCollapsed, setOutlineCollapsed] = useState(readOutlineCollapsed)
  const [guideDismissed, setGuideDismissed] = useState(false)
  const [narrativeHintDismissed, setNarrativeHintDismissed] = useState(false)
  const [filter, setFilter] = useState<ParagraphFilter>('all')
  const [outlineId, editOutline] = useState('')
  const entry = outlineId ? doc.blocks.find((b) => b.blockId === outlineId) : undefined
  const [expanded, expand] = useState<number[]>([0])
  const [active, activate] = useState(0)
  const [highlightedBlockId, setHighlightedBlockId] = useState('')
  const viewport = useRef<HTMLDivElement>(null)
  const prevDocIdRef = useRef(doc.id)

  const dirtyEditsRef = useRef(new Map<string, DirtyEditHandle>())
  const statusRef = useRef(status)
  statusRef.current = status

  const handleDirtyChange = useCallback((blockId: string, handle: DirtyEditHandle | null) => {
    const map = dirtyEditsRef.current
    if (handle) {
      map.set(blockId, handle)
    } else {
      map.delete(blockId)
    }
  }, [])

  const groups = useMemo(() => flattenOutline(groupOutlineBlocks(doc.blocks)), [doc.blocks])
  const narrativeHeadingCount = useMemo(() => countNarrativeHeadings(doc.blocks), [doc.blocks])
  const { routes, tolerance, terms } = settings
  const frozen = status !== 'idle'
  const sampleMode = isSampleDocId(doc.id)
  const available = doc.blocks.filter((b) => !b.locked)
  const selected = available.filter((b) => b.selected)
  const done = available.filter((b) => b.versions.length).length

  const filterCounts = useMemo(
    () => countByFilter(doc.blocks, terms, tolerance),
    [doc.blocks, terms, tolerance],
  )
  const visibleBlocks = useMemo(
    () =>
      doc.blocks
        .map((block, index) => ({ block, index }))
        .filter(({ block }) => matchesFilter(block, filter, terms, tolerance)),
    [doc.blocks, filter, terms, tolerance],
  )
  const retryableIds = useMemo(
    () => getRetryableBlockIds(doc.blocks, tasks, terms, tolerance),
    [doc.blocks, tasks, terms, tolerance],
  )

  const total = useMemo(() => {
    let before = 0,
      after = 0,
      tokens = 0
    for (const b of doc.blocks) {
      const original = mask(b.original, terms).masked
      before += count(original)
      after += count(mask(chosen(b), terms).masked)
      if (b.selected && !b.locked)
        tokens += Math.ceil(
          (original.length * 2 +
            settings.prompt.global.length +
            settings.prompt.sections[promptKeys[b.section]].length +
            120) *
            1.1,
        )
    }
    return { ...compare(before, after, tolerance), tokens }
  }, [doc.blocks, terms, tolerance, settings.prompt])

  useEffect(() => {
    const prevId = prevDocIdRef.current
    prevDocIdRef.current = doc.id
    if (viewport.current) viewport.current.scrollTop = 0
    activate(0)
    expand([0])
    show(false)
    editOutline('')
    open('')
    setFilter('all')
    setGuideDismissed(false)
    setNarrativeHintDismissed(false)
    setHighlightedBlockId('')
    dirtyEditsRef.current.clear()

    if (!doc.id) {
      setView('home')
    } else if (prevId !== doc.id) {
      setView('workbench')
    }
  }, [doc.id])

  useEffect(() => {
    if (!isCompactOutline) show(false)
  }, [isCompactOutline])

  useEffect(() => {
    if (!mobile) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') show(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mobile])

  useEffect(() => {
    if (notice) {
      const id = setTimeout(() => notify(''), 5500)
      return () => clearTimeout(id)
    }
  }, [notice])

  useEffect(() => {
    if (!highlightedBlockId) return
    const id = setTimeout(() => setHighlightedBlockId(''), 3200)
    return () => clearTimeout(id)
  }, [highlightedBlockId])

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const curStatus = statusRef.current
      if (
        curStatus === 'running' ||
        curStatus === 'classifying' ||
        dirtyEditsRef.current.size > 0
      ) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  function toggleOutlineCollapsed() {
    setOutlineCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(OUTLINE_COLLAPSED_KEY, next ? '1' : '0')
      } catch {
        // Ignore storage write failure.
      }
      return next
    })
  }

  function handleLogoClick() {
    if (status !== 'idle') {
      setGuardModal('task')
      return
    }
    if (dirtyEditsRef.current.size > 0) {
      setGuardModal('unsaved')
      return
    }
    setView('home')
  }

  function handleAbortAndGoHome() {
    clearQueue()
    for (const handle of dirtyEditsRef.current.values()) handle.discard()
    dirtyEditsRef.current.clear()
    setGuardModal('')
    setView('home')
  }

  function handleSaveAndGoHome() {
    const handles = Array.from(dirtyEditsRef.current.values())
    let allSaved = true
    for (const handle of handles) {
      if (!handle.save()) allSaved = false
    }
    setGuardModal('')
    if (allSaved) {
      dirtyEditsRef.current.clear()
      setView('home')
    } else {
      notify(COPY.guard.saveFailedNotice)
    }
  }

  function handleDiscardAndGoHome() {
    for (const handle of dirtyEditsRef.current.values()) handle.discard()
    dirtyEditsRef.current.clear()
    setGuardModal('')
    setView('home')
  }

  function enterCompareView() {
    if (dirtyEditsRef.current.size > 0) {
      for (const handle of dirtyEditsRef.current.values()) {
        if (!handle.save()) {
          notify(COPY.guard.saveFailedNotice)
          return
        }
      }
      dirtyEditsRef.current.clear()
    }
    if (done === 0) notify(COPY.workspace.nextCompareNoRewriteHint)
    setView('compare')
  }

  function handleJumpFromCompare(blockId: string) {
    const idx = doc.blocks.findIndex((b) => b.blockId === blockId)
    setView('workbench')
    if (idx !== -1) {
      activate(idx)
      if (filter !== 'all' && !matchesFilter(doc.blocks[idx], filter, terms, tolerance)) {
        setFilter('all')
      }
      const groupIdx = groups.findLastIndex((g) => g.first <= idx)
      if (groupIdx !== -1 && !expanded.includes(groups[groupIdx].first)) {
        expand((prev) => [...prev, groups[groupIdx].first])
      }
      setHighlightedBlockId(blockId)
      requestAnimationFrame(() => {
        document
          .getElementById('block-' + blockId)
          ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
    }
  }

  function handleRevertFromCompare(blockId: string) {
    modify([blockId], { active: -1 })
    notify(COPY.compare.revertedNotice)
  }

  if (!ready) return <div className="grid h-dvh place-items-center">正在读取本地工作区…</div>
  if (!doc.id || view === 'home') {
    return (
      <EmptyWorkspace
        notice={notice}
        activeDoc={doc.id ? doc : undefined}
        onResumeActive={doc.id ? () => setView('workbench') : undefined}
        onEnteredWorkspace={() => setView('workbench')}
      />
    )
  }

  function ensure(role: 'structure' | 'rewrite') {
    if (hasConfiguredRoute(settings, role)) return true
    const resolved = resolveRouteConfig(settings, role)
    const effectiveRole =
      role === 'structure' && resolved === routes.rewrite ? 'rewrite' : role
    setRoute(effectiveRole)
    open('settings')
    const hasEndpointAndKey = Boolean(
      resolved.baseUrl.trim() && (resolved.apiKey.trim() || resolved.provider === 'Custom'),
    )
    if (hasEndpointAndKey && !resolved.model.trim()) {
      notify(COPY.settings.modelRequiredError)
    } else {
      notify(
        '请先配置' +
          (effectiveRole === 'structure' ? '结构识别' : '核心改写') +
          '模型的 Base URL、API Key 与 Model ID。',
      )
    }
    return false
  }

  const run: Run = (ids, instruction = '改写', action: RunAction = 'single') => {
    if (!ids.length) {
      notify('请先勾选需要改写的段落。')
      return
    }
    if (shouldUseMockMode(doc.id, settings, action)) {
      void start(ids, instruction, { mock: true })
      return
    }
    if (ensure('rewrite')) void start(ids, instruction)
  }

  function handleStructure() {
    if (shouldUseMockMode(doc.id, settings, 'structure')) {
      void structure({ mock: true })
      return
    }
    if (ensure('structure')) void structure()
  }

  function handleResume() {
    if (mockRun || shouldUseMockMode(doc.id, settings, 'trial2')) {
      void start(undefined, undefined, { mock: mockRun })
      return
    }
    if (ensure('rewrite')) void start()
  }

  function go(i: number) {
    activate(i)
    if (filter !== 'all' && !matchesFilter(doc.blocks[i], filter, terms, tolerance)) {
      setFilter('all')
    }
    requestAnimationFrame(() => {
      document
        .getElementById('block-' + doc.blocks[i].blockId)
        ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
    show(false)
  }

  const close = () => {
    setRoute('rewrite')
    open('')
  }

  const activeGroup = groups.findLastIndex((g) => g.first <= active)
  const failed = tasks.filter((t) => t.state === 'error')

  return (
    <div className="app">
      <header className="top">
        {view === 'workbench' && (
          <button
            type="button"
            className="mobile-menu"
            title={COPY.mobile.openOutlineAria}
            aria-label={COPY.mobile.openOutlineAria}
            aria-expanded={mobile}
            onClick={() => show(!mobile)}
          >
            <PanelLeft />
          </button>
        )}
        <button
          type="button"
          className="brand brand-btn"
          title={COPY.home.logoTitle}
          aria-label={COPY.home.logoAria}
          onClick={handleLogoClick}
        >
          <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
          <span className="brand-name">Paper Humanizer</span>
        </button>
        {view === 'workbench' && outlineCollapsed && (
          <Button
            className="desktop-outline-toggle"
            variant="ghost"
            size="icon"
            title={COPY.workspace.outlineExpand}
            aria-label={COPY.workspace.outlineExpand}
            onClick={toggleOutlineCollapsed}
          >
            <PanelLeftOpen />
          </Button>
        )}
        <button
          className="document min-w-0 flex-1 md:flex-initial"
          onClick={() => open('library')}
          disabled={frozen}
        >
          <FileText />
          <span className="truncate">{doc.name}</span>
          {sampleMode && <span className="sample-badge">{COPY.samples.exportPreviewBadge}</span>}
          <ChevronDown />
        </button>
        {isMobile ? (
          <div className="head-actions">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-header-icon"
              title={COPY.mobile.settingsTitle}
              aria-label={COPY.mobile.settingsTitle}
              onClick={() => open('settings')}
              disabled={status === 'running' || status === 'classifying'}
            >
              <Settings />
            </Button>
            <MobileMoreMenu
              saved={saved}
              showSavedStatus
              importDisabled={frozen}
              onImport={() => open('import')}
              onExport={() => open('export')}
              onAbout={() => open('about')}
            />
          </div>
        ) : (
          <div className="head-actions">
            <span className="saved">
              <ShieldCheck />
              {saved ? '已保存至本地' : '未保存'}
            </span>
            <Button
              variant="ghost"
              size="icon"
              title="关于与帮助"
              aria-label="关于与帮助"
              onClick={() => open('about')}
            >
              <CircleHelp />
            </Button>
            <Button asChild variant="ghost" size="icon" title={COPY.links.docsTitle}>
              <a href={EXTERNAL_LINKS.docs} target="_blank" rel="noopener noreferrer">
                <BookOpen />
              </a>
            </Button>
            <Button asChild variant="ghost" size="icon" title={COPY.links.githubTitle}>
              <a href={EXTERNAL_LINKS.github} target="_blank" rel="noopener noreferrer">
                <Github />
              </a>
            </Button>
            <ThemeToggle />
            <Button
              variant="ghost"
              size="icon"
              title="设置中心"
              onClick={() => open('settings')}
              disabled={status === 'running' || status === 'classifying'}
            >
              <Settings />
            </Button>
            <Button
              variant="outline"
              onClick={() => open('import')}
              disabled={frozen}
              title="导入文档"
            >
              <Upload />
              <span>导入</span>
            </Button>
            <Button onClick={() => open('export')} title="导出文档">
              <Download />
              <span>导出</span>
            </Button>
          </div>
        )}
      </header>

      {view === 'compare' ? (
        <CompareView
          doc={doc}
          terms={terms}
          tolerance={tolerance}
          onBackToWorkbench={() => setView('workbench')}
          onJumpToBlock={handleJumpFromCompare}
          onRevertBlock={handleRevertFromCompare}
          onOpenExport={() => open('export')}
        />
      ) : (
        <>
          {sampleMode && !guideDismissed && (
            <div
              className="sample-guide-banner"
              role="region"
              aria-label={COPY.samples.sectionTitle}
            >
              <div className="sample-guide-text">
                {!hasConfiguredRoute(settings, 'rewrite') && (
                  <span className="sample-badge">{COPY.mock.bannerLabel}</span>
                )}
                <span>{COPY.samples.topGuideBanner}</span>
              </div>
              <div className="sample-guide-actions">
                <Button
                  type="button"
                  size="tiny"
                  variant="outline"
                  disabled={frozen}
                  onClick={() => open('import')}
                >
                  导入论文
                </Button>
                <Button
                  type="button"
                  size="tiny"
                  variant="secondary"
                  disabled={status === 'running' || status === 'classifying'}
                  onClick={() => open('settings')}
                >
                  配置模型
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7! max-md:size-10!"
                  title="关闭"
                  aria-label="关闭示例引导"
                  onClick={() => setGuideDismissed(true)}
                >
                  <X className="size-4!" />
                </Button>
              </div>
            </div>
          )}
          <div className={'shell ' + (outlineCollapsed ? 'outline-collapsed' : '')}>
            {mobile && (
              <button
                type="button"
                className="shade"
                aria-label={COPY.mobile.closeOutlineAria}
                onClick={() => show(false)}
              />
            )}
            <aside
              className={
                (mobile ? 'visible ' : '') +
                (isCompactOutline
                  ? 'outline-drawer fixed inset-y-0 left-0 z-40 w-[min(300px,85vw)]'
                  : '')
              }
              data-drawer={isCompactOutline ? 'true' : 'false'}
              data-open={isCompactOutline ? (mobile ? 'true' : 'false') : 'true'}
              aria-hidden={isCompactOutline && !mobile ? true : undefined}
            >
              <div className="outline-heading">
                <ListTree />
                文档大纲
                <Button
                  variant="ghost"
                  title="识别论文结构"
                  size="tiny"
                  className="ml-auto text-primary!"
                  disabled={frozen}
                  onClick={handleStructure}
                >
                  <ScanLine />
                  智能识别
                </Button>
                <Button
                  className="desktop-outline-toggle"
                  variant="ghost"
                  size="icon"
                  title={COPY.workspace.outlineCollapse}
                  aria-label={COPY.workspace.outlineCollapse}
                  onClick={toggleOutlineCollapsed}
                >
                  <PanelLeftClose />
                </Button>
                <Button
                  className="outline-drawer-close"
                  variant="ghost"
                  size="icon"
                  title={COPY.mobile.closeOutlineAria}
                  aria-label={COPY.mobile.closeOutlineAria}
                  onClick={() => show(false)}
                >
                  <X />
                </Button>
              </div>
              <div className="selection">
                <label>
                  <input
                    type="checkbox"
                    disabled={frozen}
                    checked={!!available.length && selected.length === available.length}
                    onChange={(e) =>
                      modify(
                        available.map((b) => b.blockId),
                        { selected: e.target.checked },
                      )
                    }
                  />
                  全选
                </label>
                <span>
                  已选 {selected.length} / {doc.blocks.length} 段
                </span>
              </div>
              {narrativeHeadingCount >= 2 && !narrativeHintDismissed && (
                <div className="outline-narrative-hint" role="note">
                  <p>{COPY.workspace.narrativeOutlineHint}</p>
                  <div className="outline-narrative-hint-actions">
                    <Button
                      type="button"
                      size="tiny"
                      variant="secondary"
                      disabled={frozen}
                      onClick={handleStructure}
                    >
                      <ScanLine className="size-3.5!" />
                      {COPY.workspace.narrativeOutlineHintAction}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="ml-auto size-6! max-md:size-10!"
                      title={COPY.workspace.narrativeOutlineHintDismiss}
                      aria-label={COPY.workspace.narrativeOutlineHintDismiss}
                      onClick={() => setNarrativeHintDismissed(true)}
                    >
                      <X className="size-3.5!" />
                    </Button>
                  </div>
                </div>
              )}
              <nav>
                {groups.map(({ title, section: groupSection, list, direct, first, level, mixed }, i) => {
                  const isOpen = expanded.includes(first)
                  const editableIds = list
                    .filter((b) => !b.locked && !b.style.readonlyReason)
                    .map((b) => b.blockId)
                  const body = list.filter((b) => !b.isHeading && !b.style.readonlyReason)
                  const chapterLocked = body.every((b) => b.locked)
                  const action = chapterLocked
                    ? COPY.workspace.unlockChapter
                    : COPY.workspace.lockChapter
                  return (
                    <div key={first} style={{ marginInlineStart: Math.max(0, level - 1) * 12 }}>
                      <div className={'chapter ' + (i === activeGroup ? 'current' : '')}>
                        <button
                          type="button"
                          className="chapter-toggle"
                          title={title}
                          aria-expanded={isOpen}
                          onClick={() => {
                            expand(
                              isOpen ? expanded.filter((f) => f !== first) : [...expanded, first],
                            )
                            if (!isOpen || activeGroup !== i) go(first)
                          }}
                        >
                          {isOpen ? <ChevronDown /> : <ChevronRight />}
                          <span className="chapter-title">{title}</span>
                        </button>
                        <label
                          className="chapter-classify labeled"
                          title={COPY.workspace.chapterBatchClassifyTitle}
                        >
                          <span>{mixed ? COPY.workspace.mixed : COPY.strategy[groupSection]}</span>
                          <ChevronDown className="size-3!" />
                          <select
                            aria-label={`${COPY.workspace.chapterBatchClassifyAriaPrefix}${title}`}
                            disabled={frozen || !editableIds.length}
                            value={mixed ? '' : groupSection}
                            onChange={(e) => {
                              const nextSection = e.target.value as Strategy
                              modify(editableIds, { section: nextSection })
                              notify(
                                `${COPY.workspace.chapterBatchClassifyUpdatedPrefix}「${title}」${COPY.workspace.chapterBatchClassifyUpdatedMiddle} ${editableIds.length} ${COPY.workspace.chapterBatchClassifyUpdatedSuffix}「${COPY.strategy[nextSection]}」`,
                              )
                            }}
                          >
                            {mixed && (
                              <option value="" disabled>
                                {COPY.workspace.mixed}
                              </option>
                            )}
                            {strategies.map((s) => (
                              <option key={s} value={s}>
                                {COPY.strategy[s]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          className="chapter-lock"
                          type="button"
                          title={action}
                          aria-label={action + ' ' + title}
                          disabled={frozen || !body.length}
                          onClick={() =>
                            modify(
                              body.map((b) => b.blockId),
                              { locked: !chapterLocked, selected: chapterLocked },
                            )
                          }
                        >
                          {chapterLocked ? <LockKeyhole /> : <LockKeyholeOpen />}
                        </button>
                        <small>{list.length}</small>
                      </div>
                      {isOpen && (
                        <div className="children">
                          {direct.map((b, j) => (
                            <div
                              key={b.blockId}
                              className={'child ' + (active === first + j ? 'focused' : '')}
                            >
                              <input
                                aria-label={'选择段落 ' + (first + j + 1)}
                                type="checkbox"
                                checked={b.selected}
                                disabled={frozen || b.locked}
                                onChange={(e) =>
                                  modify([b.blockId], { selected: e.target.checked })
                                }
                              />
                              <button title={b.original} onClick={() => go(first + j)}>
                                段落 {String(first + j + 1).padStart(2, '0')}
                              </button>
                              <button
                                className="entry-settings"
                                disabled={frozen || !!b.style.readonlyReason}
                                title={b.style.readonlyReason ?? '分类与锁定'}
                                onClick={() => editOutline(b.blockId)}
                              >
                                <Ellipsis />
                              </button>
                              {b.locked ? (
                                <LockKeyhole />
                              ) : b.versions.length ? (
                                <CircleCheck className="text-emerald-500" />
                              ) : (
                                <i />
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </nav>
              <div className="aside-footer">
                <div className="flex justify-between">
                  改写进度{' '}
                  <b>
                    {done} / {available.length} 段
                  </b>
                </div>
                <div className="progress">
                  <div style={{ width: (100 * done) / Math.max(1, available.length) + '%' }} />
                </div>
                <button
                  onClick={() => open('settings')}
                  disabled={status === 'running' || status === 'classifying'}
                >
                  <Cpu />
                  <span className="truncate">
                    {routes.rewrite.model || COPY.workspace.unselectedModel}
                  </span>
                  <Settings2 className="ml-auto" />
                </button>
              </div>
            </aside>
            <main>
              <div className="command">
                <div className="metrics">
                  <div>
                    原文 <b>{fmt(total.before)}</b> 字
                  </div>
                  <ArrowRight />
                  <div>
                    改写后 <b>{fmt(total.after)}</b> 字
                  </div>
                  <span className={'badge ' + total.level}>{total.display}</span>
                  <div
                    className="tokens"
                    title="按勾选段落及提示词长度粗估，不含重试、推理和额外修复"
                  >
                    <Coins /> 预估 {fmt(total.tokens)} Token
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={diff}
                    className="diff-switch mobile-diff-switch ml-auto"
                    onClick={() => toggle(!diff)}
                  >
                    {COPY.mobile.diffToggle}
                    <span className={diff ? 'on' : ''} />
                  </button>
                </div>
                <div className="command-actions flex flex-wrap items-center gap-2">
                  <Button
                    className="command-rules-btn"
                    variant="outline"
                    size="icon"
                    title="字数容差与保护词表"
                    onClick={() => open('rules')}
                    disabled={status === 'running' || status === 'classifying'}
                  >
                    <SlidersHorizontal />
                  </Button>
                  {!frozen ? (
                    <>
                      {!!retryableIds.length && (
                        <Button
                          variant="outline"
                          onClick={() => run(retryableIds, '改写', 'trial2')}
                          title={COPY.workspace.retryIssuesButton}
                        >
                          <RotateCw className="size-3.5!" />
                          {COPY.workspace.retryIssuesButton} ({retryableIds.length})
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        onClick={() =>
                          run(
                            selected.slice(0, 2).map((b) => b.blockId),
                            '改写',
                            'trial2',
                          )
                        }
                      >
                        <FlaskConical />
                        先试跑 2 段
                      </Button>
                      <Button onClick={() => run(selected.map((b) => b.blockId), '改写', 'full')}>
                        <Play className="fill-current size-3.5!" />
                        开始全篇
                      </Button>
                      <Button
                        variant={done > 0 ? 'secondary' : 'outline'}
                        className={done > 0 ? 'next-compare-highlight' : ''}
                        onClick={enterCompareView}
                      >
                        <Columns2 />
                        {COPY.workspace.nextCompareButton}
                        <ArrowRight className="size-3.5!" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="text-xs text-muted">
                        {status === 'classifying'
                          ? '正在识别结构…'
                          : tasks.filter((t) => t.state === 'done').length +
                            ' / ' +
                            tasks.length +
                            ' 段'}
                      </span>
                      {status === 'paused' ? (
                        <>
                          <Button variant="outline" onClick={clearQueue}>
                            结束任务
                          </Button>
                          <Button onClick={handleResume}>
                            <Play />
                            继续
                          </Button>
                        </>
                      ) : (
                        <Button onClick={pause}>
                          <Pause />
                          {status === 'classifying' ? '取消' : '暂停'}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="filter-bar" role="tablist" aria-label="段落状态筛选">
                {FILTER_OPTIONS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    className={'filter-pill ' + (filter === key ? 'active' : '')}
                    onClick={() => setFilter(key)}
                  >
                    <span>{label}</span>
                    <small>{filterCounts[key]}</small>
                  </button>
                ))}
              </div>

              {!!failed.length && !frozen && (
                <div className="failed">
                  <span>
                    {failed.length} 段未完成 · {failed[0].error}
                  </span>
                  <button
                    onClick={() =>
                      run(
                        failed.map((t) => t.blockId),
                        '改写',
                        'trial2',
                      )
                    }
                  >
                    重试
                  </button>
                  <button onClick={clearQueue}>
                    <X />
                  </button>
                </div>
              )}
              <div className="columns">
                <div>
                  <FileText />
                  原文
                </div>
                <div>
                  <Sparkles />
                  改写稿
                  <button role="switch" aria-checked={diff} onClick={() => toggle(!diff)}>
                    差异高亮
                    <span className={diff ? 'on' : ''} />
                  </button>
                </div>
              </div>
              <div
                className="viewport"
                ref={viewport}
                onScroll={(e) => {
                  const el = e.currentTarget,
                    top = el.getBoundingClientRect().top
                  const next = Array.from(el.children).findIndex(
                    (node) => node.getBoundingClientRect().bottom > top + 50,
                  )
                  if (next !== -1 && visibleBlocks[next]) activate(visibleBlocks[next].index)
                }}
              >
                {visibleBlocks.length ? (
                  visibleBlocks.map(({ block, index }) => (
                    <Paragraph
                      key={doc.id + block.blockId}
                      b={block}
                      n={index + 1}
                      diff={diff}
                      run={run}
                      highlighted={highlightedBlockId === block.blockId}
                      onDirtyChange={handleDirtyChange}
                    />
                  ))
                ) : (
                  <div className="filter-empty">
                    <p className="text-muted">{COPY.workspace.filterEmpty}</p>
                    <Button variant="outline" size="sm" onClick={() => setFilter('all')}>
                      {COPY.workspace.filterAll}
                    </Button>
                  </div>
                )}
              </div>
            </main>
          </div>
        </>
      )}

      {guardModal === 'task' && (
        <Modal title={COPY.guard.taskTitle} close={() => setGuardModal('')}>
          <p className="m-0 text-sm leading-relaxed text-ink">{COPY.guard.taskMessage}</p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setGuardModal('')}>
              {COPY.guard.stayButton}
            </Button>
            <Button type="button" variant="danger" onClick={handleAbortAndGoHome}>
              {COPY.guard.abortAndGoHome}
            </Button>
          </div>
        </Modal>
      )}

      {guardModal === 'unsaved' && (
        <Modal title={COPY.guard.unsavedTitle} close={() => setGuardModal('')}>
          <p className="m-0 text-sm leading-relaxed text-ink">{COPY.guard.unsavedMessage}</p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setGuardModal('')}>
              {COPY.guard.continueEditing}
            </Button>
            <Button type="button" variant="outline" onClick={handleDiscardAndGoHome}>
              {COPY.guard.discardAndGoHome}
            </Button>
            <Button type="button" onClick={handleSaveAndGoHome}>
              {COPY.guard.saveAndGoHome}
            </Button>
          </div>
        </Modal>
      )}

      {panel === 'rules' || panel === 'settings' ? (
        <SettingsPanel
          route={initialRoute}
          initial={panel === 'rules' ? 1 : 0}
          activeBlockIndex={active}
          close={close}
        />
      ) : panel === 'about' ? (
        <Modal title="关于与帮助" close={close}>
          <div className="space-y-4 text-sm leading-relaxed text-ink">
            <section className="about-section">
              <h3>{COPY.samples.sectionTitle}</h3>
              <p>{COPY.samples.topGuideBanner}</p>
              <p className="hint mt-1">{COPY.samples.sectionDesc}</p>
            </section>
            <section className="about-section">
              <h3>本地隐私与存储</h3>
              <p>{COPY.home.privacyNote}</p>
              <p className="hint mt-1">{COPY.settings.sessionOnlyKeysHint}</p>
            </section>
            <section className="about-section">
              <h3>模型连接与 CORS 代理</h3>
              <p>{COPY.settings.diagNetworkCors}</p>
            </section>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" variant="outline">
                <a
                  href={EXTERNAL_LINKS.docs}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={COPY.links.docsTitle}
                >
                  <BookOpen />
                  {COPY.links.docsLabel}
                  <ExternalLink className="size-3.5!" />
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a
                  href={EXTERNAL_LINKS.corsProxyGuide}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={COPY.links.corsGuideTitle}
                >
                  {COPY.links.corsGuideTitle}
                  <ExternalLink className="size-3.5!" />
                </a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a
                  href={EXTERNAL_LINKS.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={COPY.links.githubTitle}
                >
                  <Github />
                  {COPY.links.githubTitle}
                  <ExternalLink className="size-3.5!" />
                </a>
              </Button>
            </div>
          </div>
        </Modal>
      ) : (
        panel && <Files mode={panel} close={close} onOpened={() => setView('workbench')} />
      )}
      {entry && (
        <Modal title="分类与锁定" close={() => editOutline('')}>
          <p className="line-clamp-4 text-muted">{entry.original}</p>
          <label>
            {COPY.workspace.strategyLabel}
            <select
              value={entry.section}
              onChange={(e) => modify([entry.blockId], { section: e.target.value as Strategy })}
            >
              {strategies.map((s) => (
                <option key={s} value={s}>
                  {COPY.strategy[s]}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="outline"
            onClick={() =>
              modify([entry.blockId], { locked: !entry.locked, selected: entry.locked })
            }
          >
            <LockKeyhole />
            {entry.locked ? '解除锁定' : '锁定段落'}
          </Button>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="alert">
          {notice}
          <button onClick={() => notify('')}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
