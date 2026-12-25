import { chosen, type Block, type RewriteTask } from './types'
import { measure } from './length-guard'

export type ParagraphFilter = 'all' | 'pending' | 'rewritten' | 'overlimit' | 'locked'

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
