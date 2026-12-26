import { chosen, type Block, type RewriteTask, type Strategy } from './types'
import { COPY } from '../config/copy'
import { measure } from './length-guard'

export type ParagraphFilter = 'all' | 'pending' | 'rewritten' | 'overlimit' | 'locked'

export interface OutlineGroup {
  title: string
  section: Strategy
  mixed: boolean
  level: number
  first: number
  list: Block[] // Complete subtree for chapter operations
  direct: Block[] // Paragraphs shown once, before the first child
  children: OutlineGroup[]
}

export function countNarrativeHeadings(blocks: readonly Block[]): number {
  return blocks.filter((b) => b.isHeading && b.headingLevel === 1 && b.section === 'other').length
}

export function groupOutlineBlocks(blocks: readonly Block[]): OutlineGroup[] {
  const roots: OutlineGroup[] = []
  const stack: OutlineGroup[] = []
  blocks.forEach((b, i) => {
    if (b.isHeading || !stack.length) {
      const level = b.isHeading ? (b.headingLevel ?? 1) : 0
      while (stack.length && (!stack.at(-1)!.level || stack.at(-1)!.level >= level)) stack.pop()
      const group: OutlineGroup = {
        title: b.isHeading
          ? b.original.trim()
          : blocks.some((x) => x.isHeading)
            ? COPY.workspace.preamble
            : COPY.workspace.unheaded,
        first: i,
        level,
        section: b.section,
        mixed: false,
        list: [],
        direct: [],
        children: [],
      }
      const siblings = stack.at(-1)?.children ?? roots
      siblings.push(group)
      stack.push(group)
    }
    stack.at(-1)!.direct.push(b)
    for (const group of stack) group.list.push(b)
  })
  for (const group of flattenOutline(roots)) {
    const body = group.list.filter((b) => !b.isHeading && !b.style.readonlyReason)
    const editable = body.filter((b) => !b.locked)
    group.section = (editable[0] ?? body[0] ?? group.list[0]).section
    group.mixed = editable.some((b) => b.section !== group.section)
  }
  return roots
}

export function flattenOutline(groups: OutlineGroup[]): OutlineGroup[] {
  return groups.flatMap((g) => [g, ...flattenOutline(g.children)])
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
