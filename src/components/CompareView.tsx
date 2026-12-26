import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Columns2,
  Download,
  FileCheck2,
  FileDiff,
  FileText,
  LocateFixed,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { COPY } from '../config/copy'
import {
  analyzeDocumentComparison,
  groupCompareItems,
  type BlockCompareMeta,
  type CompareFilter,
  type CompareViewMode,
} from '../core/compare'
import { changes } from '../core/diff'
import { buildLeftSegments } from '../core/mask/segments'
import type { DocumentAST } from '../core/types'
import { MEDIA_QUERIES, matchesMedia } from '../lib/viewport'
import { Button } from './ui/button'

const fmt = (v: number) => v.toLocaleString('en-US')

export function CompareView({
  doc,
  terms,
  tolerance,
  onBackToWorkbench,
  onJumpToBlock,
  onRevertBlock,
  onOpenExport,
}: {
  doc: DocumentAST
  terms: string[]
  tolerance: number
  onBackToWorkbench: () => void
  onJumpToBlock: (blockId: string) => void
  onRevertBlock: (blockId: string) => void
  onOpenExport: () => void
}) {
  const [mode, setMode] = useState<CompareViewMode>(() =>
    matchesMedia(MEDIA_QUERIES.mobile) ? 'inline' : 'split',
  )
  const [filter, setFilter] = useState<CompareFilter>('all')
  const [showDiff, setShowDiff] = useState(true)

  const summary = useMemo(
    () => analyzeDocumentComparison(doc.blocks, terms, tolerance),
    [doc.blocks, terms, tolerance],
  )

  const groups = useMemo(() => groupCompareItems(summary.items,filter), [summary.items,filter])

  function focusIssueBlock(blockId?: string) {
    setFilter('issues')
    if (!blockId) return
    requestAnimationFrame(() => {
      document
        .getElementById('compare-block-' + blockId)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  }

  function renderSplitLeft(item: BlockCompareMeta) {
    const segs = buildLeftSegments(
      item.block.original,
      item.changed ? item.adopted : undefined,
      terms,
      showDiff && item.changed,
    )
    return segs.map((seg, idx) => {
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
    })
  }

  function renderSplitRight(item: BlockCompareMeta) {
    if (!showDiff || !item.changed) return item.adopted
    return changes(item.block.original, item.adopted).map(([op, text], idx) =>
      op === 0 ? (
        text
      ) : op === 1 ? (
        <mark key={idx} className="added">
          {text}
        </mark>
      ) : null,
    )
  }

  function renderInlineDiff(item: BlockCompareMeta) {
    if (!item.changed) return item.adopted
    return changes(item.block.original, item.adopted).map(([op, text], idx) =>
      op === 0 ? (
        text
      ) : op === -1 ? (
        <del key={idx} className="inline-del">
          {text}
        </del>
      ) : (
        <ins key={idx} className="inline-ins">
          {text}
        </ins>
      ),
    )
  }

  const modeTabs: ReadonlyArray<{
    id: CompareViewMode
    label: string
    Icon: typeof Columns2
  }> = [
    { id: 'split', label: COPY.compare.modeSplit, Icon: Columns2 },
    { id: 'inline', label: COPY.compare.modeInline, Icon: FileDiff },
    { id: 'clean', label: COPY.compare.modeClean, Icon: FileCheck2 },
  ]

  const filterOptions: ReadonlyArray<{ id: CompareFilter; label: string; count: number }> = [
    { id: 'all', label: COPY.compare.filterAll, count: summary.items.length },
    { id: 'changed', label: COPY.compare.filterChanged, count: summary.changedCount },
    { id: 'issues', label: COPY.compare.filterIssues, count: summary.issueCount },
  ]

  return (
    <div className="compare-shell">
      <div className="compare-stepper-bar">
        <div className="compare-stepper" role="navigation" aria-label="论文改写流程">
          <button
            type="button"
            className="compare-step clickable"
            onClick={onBackToWorkbench}
          >
            {COPY.compare.step1}
          </button>
          <ChevronRight className="compare-step-arrow" />
          <span className="compare-step active" aria-current="step">
            {COPY.compare.step2}
          </span>
          <ChevronRight className="compare-step-arrow" />
          <button
            type="button"
            className="compare-step clickable"
            onClick={onOpenExport}
          >
            {COPY.compare.step3}
          </button>
        </div>

        <div className="compare-stepper-actions flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={onBackToWorkbench}>
            <ArrowLeft />
            {COPY.compare.backToWorkbench}
          </Button>
          <Button type="button" onClick={onOpenExport}>
            <Download />
            {COPY.compare.nextExportButton}
          </Button>
        </div>
      </div>

      <div className="compare-body">
        <section className="compare-stats-grid" aria-label="全篇统计摘要">
          <div className="compare-stat-card">
            <div className="compare-stat-label">
              <FileText className="size-4! text-primary" />
              {COPY.compare.statWordsLabel}
            </div>
            <div className="compare-stat-value">
              <span>{fmt(summary.before)}</span>
              <ArrowRight className="size-4! text-muted" />
              <span>{fmt(summary.after)}</span>
              <span className={'badge ' + summary.level}>{summary.display}</span>
            </div>
            <div className="compare-stat-sub">允许字数容差 ±{tolerance}%（不含保护占位符）</div>
          </div>

          <div className="compare-stat-card">
            <div className="compare-stat-label">
              <FileCheck2 className="size-4! text-primary" />
              {COPY.compare.statProgressLabel}
            </div>
            <div className="compare-stat-value">
              <span>
                {summary.rewrittenCount} / {summary.rewritableCount} 段
              </span>
            </div>
            <div className="compare-stat-sub">
              {COPY.compare.statProgressRewritten} {summary.rewrittenCount} 段 ·{' '}
              {COPY.compare.statProgressKeptOriginal} {summary.keptOriginalCount} 段
            </div>
          </div>

          {summary.protectionIssueIds.length > 0 ? (
            <button
              type="button"
              className="compare-stat-card issue text-left"
              onClick={() => focusIssueBlock(summary.protectionIssueIds[0])}
            >
              <div className="compare-stat-label">
                <ShieldAlert className="size-4! text-[var(--badge-red-text)]" />
                {COPY.compare.statProtectionLabel}
              </div>
              <div className="compare-stat-value text-[var(--badge-red-text)]!">
                {COPY.compare.statProtectionIssuePrefix} {summary.protectionIssueIds.length}{' '}
                {COPY.compare.statProtectionIssueSuffix}
              </div>
              <div className="compare-stat-sub">
                共检测 {summary.totalProtectedCount} 处保护项，请核对异常段落
              </div>
            </button>
          ) : (
            <div className="compare-stat-card">
              <div className="compare-stat-label">
                <ShieldCheck className="size-4! text-[var(--accent-success)]" />
                {COPY.compare.statProtectionLabel}
              </div>
              <div className="compare-stat-value">
                <span className="badge green">校验通过</span>
              </div>
              <div className="compare-stat-sub">
                {summary.totalProtectedCount > 0
                  ? `${COPY.compare.statProtectionOkPrefix} ${summary.totalProtectedCount} ${COPY.compare.statProtectionOkSuffix}`
                  : COPY.compare.statProtectionNone}
              </div>
            </div>
          )}

          <div
            className={'compare-stat-card ' + (summary.overlimitIds.length > 0 ? 'warn' : '')}
            role={summary.overlimitIds.length > 0 ? 'button' : undefined}
            tabIndex={summary.overlimitIds.length > 0 ? 0 : undefined}
            onClick={() => {
              if (summary.overlimitIds.length > 0) focusIssueBlock(summary.overlimitIds[0])
            }}
            onKeyDown={(e) => {
              if (summary.overlimitIds.length > 0 && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault()
                focusIssueBlock(summary.overlimitIds[0])
              }
            }}
          >
            <div className="compare-stat-label">
              <AlertTriangle
                className={
                  'size-4! ' +
                  (summary.overlimitIds.length > 0
                    ? 'text-[var(--badge-amber-text)]'
                    : 'text-muted')
                }
              />
              {COPY.compare.statOverlimitLabel}
            </div>
            <div className="compare-stat-value">
              {summary.overlimitIds.length > 0 ? (
                <span className="badge amber">
                  {COPY.compare.statOverlimitIssuePrefix} {summary.overlimitIds.length}{' '}
                  {COPY.compare.statOverlimitIssueSuffix}
                </span>
              ) : (
                <span className="badge green">0 段超限</span>
              )}
            </div>
            <div className="compare-stat-sub">
              {summary.overlimitIds.length > 0
                ? '点击筛选并定位至超限段落'
                : COPY.compare.statOverlimitNone}
            </div>
          </div>
        </section>

        <div className="compare-toolbar">
          <div className="compare-mode-tabs" role="tablist" aria-label="对比视图模式">
            {modeTabs.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                className={'compare-mode-tab ' + (mode === id ? 'active' : '')}
                onClick={() => setMode(id)}
              >
                <Icon className="size-4!" />
                {label}
              </button>
            ))}
          </div>

          <div
            className="compare-filter-pills flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="对比段落筛选"
          >
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={filter === opt.id}
                className={'filter-pill ' + (filter === opt.id ? 'active' : '')}
                onClick={() => setFilter(opt.id)}
              >
                <span>{opt.label}</span>
                <small>{opt.count}</small>
              </button>
            ))}
          </div>

          {mode === 'split' && (
            <button
              type="button"
              role="switch"
              aria-checked={showDiff}
              className="diff-switch"
              onClick={() => setShowDiff((prev) => !prev)}
            >
              {COPY.compare.diffToggle}
              <span className={showDiff ? 'on' : ''} />
            </button>
          )}
        </div>

        {!groups.length ? (
          <div className="filter-empty">
            <p className="text-muted">{COPY.compare.filterEmpty}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setFilter('all')}>
              {COPY.compare.filterAll}
            </Button>
          </div>
        ) : mode === 'clean' ? (
          <article className="compare-clean-paper" data-compare-mode="clean">
            {groups.map((group) => (
              <section key={group.firstIndex} className="compare-section-group">
                <h2 className="compare-section-title">{group.title}</h2>
                {group.items.map((item) => (
                  <div
                    key={item.block.blockId}
                    id={'compare-block-' + item.block.blockId}
                    className="compare-clean-block"
                  >
                    <div
                      className={
                        'compare-text ' + (item.block.isHeading ? 'heading-text' : '')
                      }
                    >
                      {item.adopted}
                    </div>
                    <div className="compare-clean-actions">
                      <span className="text-xs text-muted mr-auto">
                        段落 {String(item.index + 1).padStart(2, '0')} · {item.stats.after} 字
                      </span>
                      {item.hasAdoptedRewrite && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="tiny"
                          onClick={() => onRevertBlock(item.block.blockId)}
                        >
                          <RotateCcw className="size-3.5!" />
                          {COPY.compare.revertToOriginal}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="tiny"
                        onClick={() => onJumpToBlock(item.block.blockId)}
                      >
                        <LocateFixed className="size-3.5!" />
                        {COPY.compare.jumpToWorkbench}
                      </Button>
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </article>
        ) : (
          <div data-compare-mode={mode}>
            {groups.map((group) => (
              <section key={group.firstIndex} className="compare-section-group">
                <h2 className="compare-section-title">
                  <span>{group.title}</span>
                  <small className="font-normal text-muted">({group.items.length} 段)</small>
                </h2>
                {group.items.map((item) => {
                  const hasIssue = !item.protectionOk || item.overlimit
                  return (
                    <article
                      key={item.block.blockId}
                      id={'compare-block-' + item.block.blockId}
                      className={'compare-block ' + (hasIssue ? 'has-issue' : '')}
                    >
                      <header className="compare-block-head">
                        <div className="compare-block-meta">
                          <span className="idx">{String(item.index + 1).padStart(2, '0')}</span>
                          <span>{COPY.strategy[item.block.section]}</span>
                          <span>
                            {item.stats.before} 字 → {item.stats.after} 字
                          </span>
                          {item.changed ? (
                            <span className={'badge ' + item.stats.level}>
                              {item.stats.display}
                            </span>
                          ) : (
                            <span className="sample-badge">
                              {item.block.locked
                                ? COPY.compare.lockedBadge
                                : COPY.compare.unchangedBadge}
                            </span>
                          )}
                          {!item.protectionOk && (
                            <span className="badge red" title={item.protectionError}>
                              {COPY.compare.protectionIssueBadge}
                            </span>
                          )}
                          {item.overlimit && (
                            <span className="badge amber">{COPY.compare.overlimitBadge}</span>
                          )}
                        </div>
                        <div className="compare-block-actions">
                          {item.hasAdoptedRewrite && (
                            <Button
                              type="button"
                              variant="outline"
                              size="tiny"
                              onClick={() => onRevertBlock(item.block.blockId)}
                            >
                              <RotateCcw className="size-3.5!" />
                              {COPY.compare.revertToOriginal}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            size="tiny"
                            onClick={() => onJumpToBlock(item.block.blockId)}
                          >
                            <LocateFixed className="size-3.5!" />
                            {COPY.compare.jumpToWorkbench}
                          </Button>
                        </div>
                      </header>

                      {mode === 'split' ? (
                        <div className="compare-split-grid">
                          <div className="compare-split-col">
                            <div className="compare-col-label">{COPY.compare.originalColumn}</div>
                            <div
                              className={
                                'compare-text ' + (item.block.isHeading ? 'heading-text' : '')
                              }
                            >
                              {renderSplitLeft(item)}
                            </div>
                          </div>
                          <div className="compare-split-col">
                            <div className="compare-col-label">{COPY.compare.adoptedColumn}</div>
                            <div
                              className={
                                'compare-text ' + (item.block.isHeading ? 'heading-text' : '')
                              }
                            >
                              {renderSplitRight(item)}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="compare-single-col">
                          <div
                            className={
                              'compare-text ' + (item.block.isHeading ? 'heading-text' : '')
                            }
                          >
                            {renderInlineDiff(item)}
                          </div>
                        </div>
                      )}
                    </article>
                  )
                })}
              </section>
            ))}
          </div>
        )}

        <footer className="compare-footer-cta">
          <p className="m-0 text-sm text-ink">{COPY.compare.footerHint}</p>
          <div className="compare-footer-actions flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={onBackToWorkbench}>
              <ArrowLeft />
              {COPY.compare.backToWorkbench}
            </Button>
            <Button type="button" onClick={onOpenExport}>
              <Download />
              {COPY.compare.nextExportButton}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  )
}
