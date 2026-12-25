import { changes } from '../diff'
import { mask } from './index'

export interface LeftSegment {
  text: string
  removed: boolean
  token?: string
  type?: string
  value?: string
}

export function buildLeftSegments(
  original: string,
  candidate: string | undefined,
  terms: string[],
  showDiff: boolean,
): LeftSegment[] {
  if (!original) return []
  const { entries } = mask(original, terms)

  const diffRanges: { start: number; end: number; removed: boolean }[] = []
  if (showDiff && candidate) {
    let offset = 0
    for (const [op, text] of changes(original, candidate)) {
      if (op === 1) continue
      const len = text.length
      if (len > 0) {
        diffRanges.push({ start: offset, end: offset + len, removed: op === -1 })
        offset += len
      }
    }
  } else {
    diffRanges.push({ start: 0, end: original.length, removed: false })
  }

  const cuts = new Set<number>([0, original.length])
  for (const r of diffRanges) {
    cuts.add(r.start)
    cuts.add(r.end)
  }
  for (const e of entries) {
    cuts.add(e.start)
    cuts.add(e.end)
  }

  const points = [...cuts].sort((a, b) => a - b)
  const segments: LeftSegment[] = []

  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i]
    const end = points[i + 1]
    if (start >= end) continue
    const slice = original.slice(start, end)
    const removed = diffRanges.some((r) => r.removed && r.start <= start && r.end >= end)
    const entry = entries.find((e) => e.start <= start && e.end >= end)
    segments.push({
      text: slice,
      removed,
      token: entry?.token,
      type: entry?.type,
      value: entry?.value,
    })
  }

  return segments
}
