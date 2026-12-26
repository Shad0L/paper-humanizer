import { describe, it, expect } from 'vitest'
import {
  matchesFilter,
  countByFilter,
  getRetryableBlockIds,
  derivePasteTitle,
  formatBytes,
  insertAtCursor,
} from '../src/core/workflow'
import { buildLeftSegments } from '../src/core/mask/segments'
import type { Block, RewriteTask } from '../src/core/types'

function makeBlock(partial: Partial<Block> & { blockId: string; original: string }): Block {
  return {
    style: {},
    isHeading: false,
    section: 'introduction',
    locked: false,
    selected: true,
    versions: [],
    active: -1,
    ...partial,
  }
}

describe('paragraph status filtering and retryable selection', () => {
  const blocks: Block[] = [
    makeBlock({ blockId: 'p0', original: '标题', locked: true, selected: false }),
    makeBlock({ blockId: 'p1', original: '这是一段尚未改写的中文论文正文段落内容。' }),
    makeBlock({
      blockId: 'p2',
      original: '这是一段已经改写且字数完全符合要求的论文正文内容。',
      versions: [{ text: '此段已完成改写并且字数保持在合理的允许区间范围之内。', label: '改写', created: 1 }],
      active: 0,
    }),
    makeBlock({
      blockId: 'p3',
      original: '这是一段字数将会明显超出允许范围的较长论文正文内容示例句子。',
      versions: [{ text: '过短。', label: '改写', created: 2 }],
      active: 0,
    }),
    makeBlock({ blockId: 'p4', original: '这是一段改写失败的段落内容。' }),
  ]

  it('filters paragraphs accurately by status and counts each bucket', () => {
    const counts = countByFilter(blocks, [], 5)
    expect(counts).toEqual({
      all: 5,
      pending: 2,
      rewritten: 2,
      overlimit: 1,
      locked: 1,
    })

    expect(blocks.filter((b) => matchesFilter(b, 'locked', [], 5)).map((b) => b.blockId)).toEqual(['p0'])
    expect(blocks.filter((b) => matchesFilter(b, 'pending', [], 5)).map((b) => b.blockId)).toEqual([
      'p1',
      'p4',
    ])
    expect(blocks.filter((b) => matchesFilter(b, 'rewritten', [], 5)).map((b) => b.blockId)).toEqual([
      'p2',
      'p3',
    ])
    expect(blocks.filter((b) => matchesFilter(b, 'overlimit', [], 5)).map((b) => b.blockId)).toEqual([
      'p3',
    ])
  })

  it('collects deduplicated overlimit and failed unlocked block IDs in document order', () => {
    const tasks: RewriteTask[] = [
      { blockId: 'p3', instruction: '改写', state: 'error', error: 'fail' },
      { blockId: 'p4', instruction: '改写', state: 'error', error: 'fail' },
      { blockId: 'p0', instruction: '改写', state: 'error', error: 'locked' },
    ]
    expect(getRetryableBlockIds(blocks, tasks, [], 5)).toEqual(['p3', 'p4'])
  })
})

describe('paste title, byte formatter, prompt variable cursor insertion, and protected segments', () => {
  it('derives paste title from custom input or first non-empty line', () => {
    expect(derivePasteTitle('  自定义标题  ', '首行正文\n第二行')).toBe('自定义标题')
    expect(derivePasteTitle('   ', '\n\n  基于深度学习的文档分析研究  \n第二段')).toBe(
      '基于深度学习的文档分析研究',
    )
    expect(derivePasteTitle('', '   \n  ')).toBe('粘贴文本')
  })

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
  })

  it('inserts prompt variable chip at cursor position', () => {
    const res = insertAtCursor('前文后文', '{{orig_count}}', 2, 2)
    expect(res.value).toBe('前文{{orig_count}}后文')
    expect(res.cursor).toBe(2 + '{{orig_count}}'.length)

    const replaced = insertAtCursor('hello world', '{{text}}', 6, 11)
    expect(replaced.value).toBe('hello {{text}}')
    expect(replaced.cursor).toBe(14)
  })

  it('builds left-side segments preserving both protected token metadata and diff removals', () => {
    const original = '模型准确率达到 94.2% [1]，显著优于基线。'
    const candidate = '模型精度为 94.2% [1]，高于基线。'
    const segs = buildLeftSegments(original, candidate, [], true)
    expect(segs.map((s) => s.text).join('')).toBe(original)
    const statSeg = segs.find((s) => s.text === '94.2%')
    expect(statSeg?.token).toBe('[[STAT_1]]')
    const citeSeg = segs.find((s) => s.text === '[1]')
    expect(citeSeg?.token).toBe('[[CITE_2]]')
    expect(segs.some((s) => s.removed)).toBe(true)
  })
})
