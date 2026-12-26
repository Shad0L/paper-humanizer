import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  RefreshCw,
  LockKeyhole,
  LockKeyholeOpen,
  History,
  Check,
  Brain,
  ShieldCheck,
  ShieldPlus,
  PencilLine,
  WandSparkles,
  CornerDownLeft,
  FileText,
  Sparkles,
  X,
} from 'lucide-react'
import { COPY } from '../config/copy'
import { MEDIA_QUERIES, useMediaQuery } from '../lib/viewport'
import { strategies, chosen, type Block, type Strategy } from '../core/types'
import { changes } from '../core/diff'
import { mask } from '../core/mask'
import { buildLeftSegments } from '../core/mask/segments'
import { measure } from '../core/length-guard'
import type { RunAction } from '../core/samples'
import { setHeading, modify, addVersion, addProtectedTerm, useDesk, errorMessage } from '../store'
import { Button } from './ui/button'
import { Modal } from './ui/dialog'

export type Run = (ids: string[], instruction?: string, action?: RunAction) => void
export interface DirtyEditHandle {
  save: () => boolean
  discard: () => void
}

const QUICK_TWEAKS = ['打散长句', '精准压缩', '精准扩写', '更自然'] as const

export function Paragraph({
  b,
  n,
  diff,
  run,
  highlighted = false,
  onDirtyChange,
}: {
  b: Block
  n: number
  diff: boolean
  run: Run
  highlighted?: boolean
  onDirtyChange?: (blockId: string, handle: DirtyEditHandle | null) => void
}) {
  const settings = useDesk((s) => s.settings)
  const status = useDesk((s) => s.status)
  const progress = useDesk((s) => s.progress[b.blockId])
  const thought = useDesk((s) => s.thoughts[b.blockId])

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [editError, setEditError] = useState('')
  const initialDraftRef = useRef('')

  const [tweakOpen, setTweakOpen] = useState(false)
  const [customTweak, setCustomTweak] = useState('')
  const tweakRef = useRef<HTMLDivElement>(null)
  const tweakInputRef = useRef<HTMLInputElement>(null)
  const isSmallScreen = useMediaQuery(MEDIA_QUERIES.small)

  const [drawerTab, setDrawerTab] = useState<'' | 'history' | 'thought'>('')
  const [protectModal, setProtectModal] = useState(false)

  const [pickedTerm, setPickedTerm] = useState('')
  const leftCopyRef = useRef<HTMLDivElement>(null)

  const { original, blockId: id, locked, versions, active } = b
  const task = useDesk((s) => s.tasks.find((t) => t.blockId === id))
  const busy = task?.state === 'running' || task?.state === 'queued'
  const frozen = status !== 'idle'
  const candidate = active === -1 ? versions.at(-1)?.text : chosen(b)

  const stats = useMemo(
    () => measure(original, candidate ?? original, settings.terms, settings.tolerance),
    [original, candidate, settings],
  )
  const parts = useMemo(() => changes(original, candidate ?? original), [original, candidate])
  const protectedText = useMemo(() => mask(original, settings.terms), [original, settings.terms])
  const leftSegments = useMemo(
    () => buildLeftSegments(original, candidate, settings.terms, diff),
    [original, candidate, settings.terms, diff],
  )

  useEffect(() => {
    if (!tweakOpen) return
    function onOutside(event: MouseEvent) {
      if (!tweakRef.current?.contains(event.target as Node)) setTweakOpen(false)
    }
    function onEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') setTweakOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onEsc)
    }
  }, [tweakOpen])

  const showRightDiff = () =>
    parts.map(([op, s], i) =>
      op === 0 ? (
        s
      ) : op === 1 ? (
        <mark key={i} className="added">
          {s}
        </mark>
      ) : null,
    )

  function syncDirty(nextEditing: boolean, nextDraft: string) {
    if (!onDirtyChange) return
    if (nextEditing && nextDraft !== initialDraftRef.current) {
      onDirtyChange(id, {
        save: () => saveRef.current(),
        discard: () => cancelRef.current(),
      })
    } else {
      onDirtyChange(id, null)
    }
  }

  function beginInlineEdit() {
    if (locked || frozen) return
    setTweakOpen(false)
    const base = candidate ?? original
    initialDraftRef.current = base
    setDraft(base)
    setEditError('')
    setEditing(true)
    syncDirty(true, base)
  }

  function cancelInlineEdit() {
    setEditing(false)
    setEditError('')
    syncDirty(false, '')
  }

  function saveInlineEdit(): boolean {
    try {
      const result = draft.trim()
      protectedText.validate(result)
      if (result !== candidate) addVersion(b, result, '手动编辑')
      setEditing(false)
      setEditError('')
      syncDirty(false, '')
      return true
    } catch (e) {
      setEditError(errorMessage(e))
      return false
    }
  }

  const saveRef = useRef(saveInlineEdit)
  const cancelRef = useRef(cancelInlineEdit)
  saveRef.current = saveInlineEdit
  cancelRef.current = cancelInlineEdit

  useEffect(() => {
    return () => {
      onDirtyChange?.(id, null)
    }
  }, [id, onDirtyChange])

  function submitTweak(instruction: string) {
    const trimmed = instruction.trim()
    if (!trimmed) return
    setTweakOpen(false)
    setCustomTweak('')
    run([id], trimmed, 'tweak')
  }

  function detectSelection() {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !leftCopyRef.current) {
      setPickedTerm('')
      return
    }
    const anchorIn = leftCopyRef.current.contains(sel.anchorNode)
    const focusIn = leftCopyRef.current.contains(sel.focusNode)
    if (!anchorIn || !focusIn) {
      setPickedTerm('')
      return
    }
    const selected = sel.toString().trim()
    if (
      !selected ||
      selected.length > 60 ||
      /[\r\n]/.test(selected) ||
      settings.terms.includes(selected)
    ) {
      setPickedTerm('')
      return
    }
    setPickedTerm(selected)
  }

  function handleAddPickedTerm() {
    if (!pickedTerm) return
    addProtectedTerm(pickedTerm)
    setPickedTerm('')
    window.getSelection()?.removeAllRanges()
  }

  return (
    <article className={'pair' + (highlighted ? ' block-jump-highlight' : '')} id={'block-' + id}>
      <section className="side left-side">
        <div className="mobile-side-label">
          <FileText className="size-3.5!" />
          <span>{COPY.mobile.originalHeader}</span>
        </div>
        <header>
          <span className="idx">{String(n).padStart(2, '0')}</span>
          <label className="category">
            {COPY.strategy[b.section]}
            <ChevronDown />
            <select
              aria-label={'段落 ' + n + ' 分类'}
              disabled={frozen || !!b.style.readonlyReason}
              value={b.section}
              onChange={(e) => modify([id], { section: e.target.value as Strategy })}
            >
              {strategies.map((t) => (
                <option key={t} value={t}>
                  {COPY.strategy[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="category">
            {b.headingLevel ? COPY.workspace.headingLevels[b.headingLevel] : COPY.workspace.setHeading}
            <ChevronDown />
            <select
              className="heading-select"
              aria-label={COPY.workspace.headingMenu + ' ' + n}
              disabled={frozen || editing || !!b.style.readonlyReason}
              value={b.headingLevel ?? ''}
              onChange={(e) =>
                setHeading(id, e.target.value === '1' ? 1 : e.target.value === '2' ? 2 : undefined)
              }
            >
              <option value="" disabled={!b.isHeading}>
                {b.isHeading ? COPY.workspace.removeHeading : COPY.workspace.setHeading}
              </option>
              <option value="1">{COPY.workspace.setHeading1}</option>
              <option value="2">{COPY.workspace.setHeading2}</option>
              {b.headingLevel === 3 && (
                <option value="3" disabled>
                  {COPY.workspace.headingLevels[3]}
                </option>
              )}
            </select>
          </label>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            title={b.style.readonlyReason ?? (locked ? '解除锁定' : '锁定段落')}
            disabled={frozen || !!b.style.readonlyReason}
            onClick={() => modify([id], { locked: !locked, selected: locked })}
          >
            {locked ? <LockKeyhole /> : <LockKeyholeOpen />}
          </Button>
        </header>
        <div
          ref={leftCopyRef}
          className="copy"
          onMouseUp={detectSelection}
          onKeyUp={detectSelection}
        >
          {leftSegments.map((seg, idx) => {
            const inner = seg.removed ? <mark className="removed">{seg.text}</mark> : seg.text
            if (seg.token) {
              const tip = `${seg.token} · ${seg.value ?? seg.text}`
              return (
                <span
                  key={idx}
                  className="protected-span"
                  data-token={seg.token}
                  data-tooltip={tip}
                  title={tip}
                >
                  {inner}
                </span>
              )
            }
            return <span key={idx}>{inner}</span>
          })}
        </div>
        <footer>
          <span>{stats.before} 字</span>
          {!!protectedText.entries.length && (
            <button className="protection" onClick={() => setProtectModal(true)}>
              <ShieldCheck />
              {protectedText.entries.length} 处保护
            </button>
          )}
          {pickedTerm && (
            <button type="button" className="add-term-btn" onClick={handleAddPickedTerm}>
              <ShieldPlus className="size-3.5!" />
              <span>
                {COPY.paragraph.addProtectedTermAction}：“
                {pickedTerm.length > 14 ? pickedTerm.slice(0, 14) + '…' : pickedTerm}”
              </span>
            </button>
          )}
          {locked && <span>{b.style.readonlyReason ?? '已锁定'}</span>}
        </footer>
      </section>

      <section className="side right-side">
        <div className="mobile-side-label rewritten">
          <Sparkles className="size-3.5!" />
          <span>{COPY.mobile.rewrittenHeader}</span>
        </div>
        <header>
          {candidate ? (
            <>
              <span className={'badge ' + stats.level} title={'允许偏差 ±' + settings.tolerance + '%'}>
                {stats.display}
              </span>
              <span className="sub">{stats.after} 字</span>
            </>
          ) : (
            <span className="sub">{locked ? '保留原文' : busy ? '处理中' : '待改写'}</span>
          )}
          <div className="ml-auto flex">
            <Button
              variant="ghost"
              size="icon"
              title="查看思考过程"
              onClick={() => {
                setTweakOpen(false)
                setDrawerTab('thought')
              }}
            >
              <Brain />
            </Button>
            <Button
              title="版本历史"
              variant="ghost"
              size="icon"
              onClick={() => {
                setTweakOpen(false)
                setDrawerTab('history')
              }}
            >
              <History />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="编辑改写稿"
              disabled={locked || frozen}
              onClick={() => (editing ? cancelInlineEdit() : beginInlineEdit())}
            >
              <PencilLine />
            </Button>
          </div>
        </header>

        {editing ? (
          <div className="inline-editor">
            <div className="inline-editor-meta">
              <span>
                原文 {stats.before} 字 · 当前{' '}
                {measure(original, draft, settings.terms, settings.tolerance).after} 字
              </span>
              <span className="text-muted">{COPY.paragraph.inlineEditHint}</span>
            </div>
            <textarea
              autoFocus
              rows={6}
              aria-label="编辑改写稿"
              value={draft}
              onChange={(e) => {
                const next = e.target.value
                setDraft(next)
                syncDirty(true, next)
                if (editError) setEditError('')
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  saveInlineEdit()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  cancelInlineEdit()
                }
              }}
            />
            {editError && <p className="text-xs text-[var(--diag-error-text)]">{editError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={cancelInlineEdit}>
                {COPY.paragraph.inlineEditCancel}
              </Button>
              <Button type="button" size="sm" onClick={saveInlineEdit}>
                {COPY.paragraph.inlineEditSave}
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={'copy ' + (locked || frozen ? '' : 'editable')}
            title={locked ? '' : '点击编辑改写稿'}
            onClick={beginInlineEdit}
          >
            {task?.state === 'running' ? (
              <span className="text-primary">正在生成 · 已接收 {progress ?? 0} 字符…</span>
            ) : candidate ? (
              diff ? (
                showRightDiff()
              ) : (
                candidate
              )
            ) : locked ? (
              original
            ) : (
              <span className="placeholder">
                {busy ? '排队中…' : '点击直接编辑改写稿，或点击下方“改写”调用模型'}
              </span>
            )}
          </div>
        )}

        {task?.error && <p className="text-xs text-[var(--diag-error-text)] pb-2">{task.error}</p>}

        <footer>
          <Button
            variant="ghost"
            size="tiny"
            disabled={locked || frozen}
            onClick={() => run([id], '改写', 'single')}
          >
            <RefreshCw />
            {candidate ? '重写' : '改写'}
          </Button>

          <div ref={tweakRef} className="relative">
            <Button
              variant="ghost"
              size="tiny"
              disabled={locked || frozen}
              aria-expanded={tweakOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setTweakOpen((prev) => {
                  const next = !prev
                  if (next) requestAnimationFrame(() => tweakInputRef.current?.focus())
                  return next
                })
              }}
            >
              <WandSparkles />
              微调
              <ChevronDown className="size-3!" />
            </Button>
            {tweakOpen && (
              <>
                {isSmallScreen && (
                  <div
                    className="tweak-backdrop"
                    aria-hidden="true"
                    onClick={() => setTweakOpen(false)}
                  />
                )}
                <div
                  className={'tweak-popover' + (isSmallScreen ? ' tweak-sheet' : '')}
                  data-tweak-layout={isSmallScreen ? 'sheet' : 'popover'}
                  role="dialog"
                  aria-label={COPY.paragraph.tweakTitle}
                >
                  {isSmallScreen && (
                    <div className="tweak-sheet-header">
                      <span className="text-sm font-semibold text-ink">
                        {COPY.paragraph.tweakTitle}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        aria-label={COPY.mobile.closeTweakAria}
                        onClick={() => setTweakOpen(false)}
                      >
                        <X />
                      </Button>
                    </div>
                  )}
                  <div className="tweak-grid">
                    {QUICK_TWEAKS.map((action) => (
                      <button
                        key={action}
                        type="button"
                        className="tweak-chip"
                        onClick={() => submitTweak(action)}
                      >
                        <WandSparkles className="size-3.5!" />
                        {action}
                      </button>
                    ))}
                  </div>
                  <form
                    className="tweak-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      submitTweak(customTweak)
                    }}
                  >
                    <input
                      ref={tweakInputRef}
                      value={customTweak}
                      placeholder={COPY.paragraph.tweakPlaceholder}
                      onChange={(e) => setCustomTweak(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation()
                          setTweakOpen(false)
                        }
                      }}
                    />
                    <Button
                      type="submit"
                      size="tiny"
                      variant="secondary"
                      className="tweak-submit-btn"
                      disabled={!customTweak.trim()}
                      title={COPY.paragraph.tweakSubmit}
                      aria-label={COPY.paragraph.tweakSubmit}
                    >
                      <CornerDownLeft className="size-3.5!" />
                    </Button>
                  </form>
                </div>
              </>
            )}
          </div>

          {candidate && (
            <div className="adopt">
              {['原文', '改写'].map((t, i) => {
                const on = !!i === active >= 0
                return (
                  <button
                    key={t}
                    disabled={locked || frozen}
                    title={'采用' + t}
                    className={on ? 'picked' : ''}
                    onClick={() =>
                      modify([id], { active: i ? (active < 0 ? versions.length - 1 : active) : -1 })
                    }
                  >
                    {on && <Check />}
                    {t}
                  </button>
                )
              })}
            </div>
          )}
        </footer>
      </section>

      {drawerTab && (
        <Modal title={COPY.paragraph.drawerTitle} close={() => setDrawerTab('')} drawer>
          <div className="tabs">
            <button
              type="button"
              className={drawerTab === 'history' ? 'active' : ''}
              onClick={() => setDrawerTab('history')}
            >
              {COPY.paragraph.drawerTabHistory}
              {versions.length ? ` (${versions.length})` : ''}
            </button>
            <button
              type="button"
              className={drawerTab === 'thought' ? 'active' : ''}
              onClick={() => setDrawerTab('thought')}
            >
              {COPY.paragraph.drawerTabThought}
            </button>
          </div>
          {drawerTab === 'history' ? (
            <>
              {!versions.length && <p className="text-muted">暂无改写版本</p>}
              {versions
                .map((v, i) => (
                  <button
                    key={i}
                    className="file-row"
                    disabled={locked || frozen}
                    onClick={() => {
                      modify([id], { active: i })
                      setDrawerTab('')
                    }}
                  >
                    <span>
                      v{i + 1} · {v.label} · {new Date(v.created).toLocaleString()}
                      {active === i ? ' · 已采用' : ''}
                      <small>{v.text}</small>
                    </span>
                  </button>
                ))
                .reverse()}
            </>
          ) : (
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
              {thought || '暂无模型思考摘要。思考过程仅在当前会话内临时展示，不会写入本地存档或导出文件。'}
            </p>
          )}
        </Modal>
      )}

      {protectModal && (
        <Modal title="保护内容" close={() => setProtectModal(false)}>
          {protectedText.entries.map((e) => (
            <div key={e.token} className="text-sm break-words">
              <code className="text-primary">{e.token}</code> {e.value}
            </div>
          ))}
        </Modal>
      )}
    </article>
  )
}
