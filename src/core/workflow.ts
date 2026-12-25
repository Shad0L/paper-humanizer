import { chosen, type Block, type RewriteTask, type Section } from './types'
import { measure } from './length-guard'

export type ParagraphFilter = 'all' | 'pending' | 'rewritten' | 'overlimit' | 'locked'

export interface OutlineGroup {
  title: string
  section: Section
  headingTitle?: string
  list: Block[]
  first: number
}

export function countNarrativeHeadings(blocks: readonly Block[]): number {
  const seen = new Set<string>()
  for (const b of blocks) {
    if (b.style.heading && b.section === '其他' && b.style.headingTitle) {
      seen.add(b.style.headingTitle)
    }
  }
  return seen.size
}

export function groupOutlineBlocks(blocks: readonly Block[]): OutlineGroup[] {
  const rawGroups: { list: Block[]; first: number; headingTitle?: string; baseSection: Section }[] = []

  blocks.forEach((b, i) => {
    const prev = rawGroups.at(-1)
    const headingTitle = b.style.headingTitle
    const keepFrontMatterTogether = Boolean(
      prev &&
        prev.baseSection === '其他' &&
        b.section === '其他' &&
        !prev.headingTitle &&
        !headingTitle &&
        prev.list.every((x) => x.locked),
    )
    const startsNew =
      !prev ||
      (headingTitle || prev.headingTitle
        ? headingTitle !== prev.headingTitle
        : prev.baseSection !== b.section || (Boolean(b.style.heading) && !keepFrontMatterTogether))

    if (startsNew) {
      rawGroups.push({
        list: [b],
        first: i,
        headingTitle,
        baseSection: b.section,
      })
    } else {
      prev.list.push(b)
    }
  })

  return rawGroups.map(({ list, first, headingTitle, baseSection }) => {
    const firstUnlocked = list.find((b) => !b.locked && !b.style.readonlyReason)
    const effectiveSection = firstUnlocked?.section ?? baseSection
    const isNarrativeChapter = Boolean(
      headingTitle && (effectiveSection === '其他' || list[0].section === '其他'),
    )
    const title = isNarrativeChapter
      ? headingTitle!
      : effectiveSection === '其他' && list[0].style.heading && list.length > 1
        ? list[0].original.trim()
        : effectiveSection
    return {
      title,
      section: effectiveSection,
      headingTitle,
      list,
      first,
    }
  })
}

export function isBlockOverlimit(block: Block, terms: string[], tolerance: number): boolean {
  if (block.locked || !block.versions.length) return false
  const candidate = block.active === -1 ? block.versions.at(-1)?.text : chosen(block)
  if (!candidate) return false
  return measure(block.original, candidate, terms, tolerance).excess
}

export function matchesFilter(
  block: Block,
  filter: ParagraphFilter,
  terms: string[],
  tolerance: number,
): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'locked':
      return block.locked
    case 'pending':
      return !block.locked && block.versions.length === 0
    case 'rewritten':
      return !block.locked && block.versions.length > 0
    case 'overlimit':
      return isBlockOverlimit(block, terms, tolerance)
  }
}

export function countByFilter(
  blocks: Block[],
  terms: string[],
  tolerance: number,
): Record<ParagraphFilter, number> {
  const counts: Record<ParagraphFilter, number> = {
    all: blocks.length,
    pending: 0,
    rewritten: 0,
    overlimit: 0,
    locked: 0,
  }
  for (const b of blocks) {
    if (b.locked) counts.locked++
    else if (b.versions.length === 0) counts.pending++
    else {
      counts.rewritten++
      if (isBlockOverlimit(b, terms, tolerance)) counts.overlimit++
    }
  }
  return counts
}

export function getRetryableBlockIds(
  blocks: Block[],
  tasks: RewriteTask[],
  terms: string[],
  tolerance: number,
): string[] {
  const failedIds = new Set(tasks.filter((t) => t.state === 'error').map((t) => t.blockId))
  return blocks
    .filter((b) => !b.locked && (failedIds.has(b.blockId) || isBlockOverlimit(b, terms, tolerance)))
    .map((b) => b.blockId)
}

export function derivePasteTitle(titleInput: string, text: string): string {
  const custom = titleInput.trim()
  if (custom) return custom
  const firstLine = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  if (!firstLine) return '粘贴文本'
  return firstLine.slice(0, 40)
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return Math.round(bytes) + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

export function insertAtCursor(
  text: string,
  insertion: string,
  start: number,
  end: number,
): { value: string; cursor: number } {
  const safeStart = Math.max(0, Math.min(start, text.length))
  const safeEnd = Math.max(safeStart, Math.min(end, text.length))
  const value = text.slice(0, safeStart) + insertion + text.slice(safeEnd)
  return { value, cursor: safeStart + insertion.length }
}
