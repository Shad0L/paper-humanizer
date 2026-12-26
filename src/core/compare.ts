import { chosen, type Block, type Strategy } from './types'
import { flattenOutline, groupOutlineBlocks } from './workflow'
import { compare, count, measure } from './length-guard'
import { mask } from './mask'

export type CompareViewMode = 'split' | 'inline' | 'clean'
export type CompareFilter = 'all' | 'changed' | 'issues'

export interface BlockCompareMeta {
  block: Block
  index: number
  adopted: string
  changed: boolean
  hasAdoptedRewrite: boolean
  stats: ReturnType<typeof measure>
  overlimit: boolean
  protectedCount: number
  protectionOk: boolean
  protectionError?: string
}

export interface CompareSummary {
  before: number
  after: number
  delta: number
  excess: boolean
  level: string
  display: string
  rewrittenCount: number
  rewritableCount: number
  keptOriginalCount: number
  totalProtectedCount: number
  protectionIssueIds: string[]
  overlimitIds: string[]
  changedCount: number
  issueCount: number
  items: BlockCompareMeta[]
}

export interface CompareSectionGroup {
  section: Strategy
  title: string
  firstIndex: number
  items: BlockCompareMeta[]
}

export function analyzeDocumentComparison(
  blocks: readonly Block[],
  terms: string[],
  tolerance: number,
): CompareSummary {
  let before = 0
  let after = 0
  let rewrittenCount = 0
  let rewritableCount = 0
  let totalProtectedCount = 0
  let changedCount = 0
  const protectionIssueIds: string[] = []
  const overlimitIds: string[] = []
  const items: BlockCompareMeta[] = []

  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index]
    const adopted = chosen(block)
    const maskedOrig = mask(block.original, terms)
    const maskedAdopted = mask(adopted, terms)
    before += count(maskedOrig.masked)
    after += count(maskedAdopted.masked)

    const protectedCount = maskedOrig.entries.length
    totalProtectedCount += protectedCount

    const hasAdoptedRewrite =
      !block.locked && block.active >= 0 && block.versions[block.active] !== undefined
    if (!block.locked) rewritableCount++
    if (hasAdoptedRewrite) rewrittenCount++

    const changed = adopted !== block.original
    if (changed) changedCount++

    const stats = measure(block.original, adopted, terms, tolerance)
    const overlimit = hasAdoptedRewrite && stats.excess
    if (overlimit) overlimitIds.push(block.blockId)

    let protectionOk = true
    let protectionError: string | undefined
    if (changed) {
      try {
        maskedOrig.validate(adopted)
      } catch (err) {
        protectionOk = false
        protectionError = err instanceof Error ? err.message : String(err)
        protectionIssueIds.push(block.blockId)
      }
    }

    items.push({
      block,
      index,
      adopted,
      changed,
      hasAdoptedRewrite,
      stats,
      overlimit,
      protectedCount,
      protectionOk,
      protectionError,
    })
  }

  const totalStats = compare(before, after, tolerance)
  const issueSet = new Set([...overlimitIds, ...protectionIssueIds])

  return {
    ...totalStats,
    rewrittenCount,
    rewritableCount,
    keptOriginalCount: blocks.length - rewrittenCount,
    totalProtectedCount,
    protectionIssueIds,
    overlimitIds,
    changedCount,
    issueCount: issueSet.size,
    items,
  }
}

export function matchesCompareFilter(item: BlockCompareMeta, filter: CompareFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'changed':
      return item.changed
    case 'issues':
      return item.overlimit || !item.protectionOk
  }
}

export function groupCompareItems(
  items: readonly BlockCompareMeta[],
  filter: CompareFilter = 'all',
): CompareSectionGroup[] {
  const groups = flattenOutline(groupOutlineBlocks(items.map((item) => item.block)))
  return groups
    .map((g) => ({
      section: g.section,
      title: g.title,
      firstIndex: items[g.first].index,
      items: items
        .slice(g.first, g.first + g.direct.length)
        .filter((item) => matchesCompareFilter(item, filter)),
    }))
    .filter((g) => g.items.length)
}
