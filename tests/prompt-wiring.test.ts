import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  buildRewritePrompt,
  resolvePrevParagraph,
  bannedWordsForProfile,
  rewrite,
} from '../src/core/llm/scheduler'
import { preset } from '../src/core/llm/reasoning'
import { parseText } from '../src/core/parser'
import { profiles, BUILTIN_PROMPT_PROFILES, QUICK_TWEAK_INSTRUCTIONS } from '../src/prompts'
import type { Block, Settings } from '../src/core/types'

function makeSettings(profileIndex = 0): Settings {
  return {
    routes: {
      rewrite: { ...preset('OpenAI'), apiKey: 'sk-test', model: 'gpt-4o-mini' },
      structure: { ...preset('DeepSeek'), apiKey: 'sk-test', model: 'deepseek-chat' },
    },
    reuseRewriteForStructure: true,
    proxy: '',
    tolerance: 8,
    concurrency: 2,
    terms: ['Transformer'],
    prompt: profiles[profileIndex],
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('QUICK_TWEAK_INSTRUCTIONS expansion and passthrough', () => {
  it('expands built-in quick tweak labels and interpolates template variables cleanly', () => {
    const doc = parseText('引言\n第一段学术正文讨论了 Transformer 架构。\n第二段继续分析实验误差。')
    const settings = makeSettings(0)
    const block = doc.blocks[2]

    for (const label of Object.keys(QUICK_TWEAK_INSTRUCTIONS) as Array<
      keyof typeof QUICK_TWEAK_INSTRUCTIONS
    >) {
      const prompt = buildRewritePrompt(block, label, settings, doc.blocks)
      expect(prompt).toContain(`执行【${label}】单项微调`)
      expect(prompt).not.toMatch(/\{\{(tolerance|min_count|max_count|orig_count|protected_terms|banned_words|section_type|prev_paragraph)\}\}/)
      expect(prompt).toContain('Transformer')
      expect(prompt).toContain('综上所述')
    }
  })

  it('passes custom tweak instructions verbatim without altering or expanding them', () => {
    const doc = parseText('这是一段用于测试自定义微调指令的正文段落。')
    const settings = makeSettings(0)
    const custom = '请改为更客观的被动表述，保留 {{literal_marker}}'
    const prompt = buildRewritePrompt(doc.blocks[0], custom, settings, doc.blocks)
    expect(prompt).toContain(custom)
    expect(prompt).not.toContain('执行【打散长句】')
  })
})

describe('prev_paragraph and banned_words wiring in scheduler', () => {
  it('resolves prev_paragraph from adopted rewrite or original, returning empty for first or post-heading block', () => {
    const blocks: Block[] = [
      {
        blockId: 'p0',
        original: '1 引言',
        style: { heading: 1 },
        isHeading: true,
        headingLevel: 1,
        section: 'introduction',
        locked: true,
        selected: false,
        versions: [],
        active: -1,
      },
      {
        blockId: 'p1',
        original: '引言首段原文内容。',
        style: {},
        isHeading: false,
        section: 'introduction',
        locked: false,
        selected: true,
        versions: [{ text: '引言首段已采用改写稿。', label: '改写', created: 1 }],
        active: 0,
      },
      {
        blockId: 'p2',
        original: '引言第二段原文内容。',
        style: {},
        isHeading: false,
        section: 'introduction',
        locked: false,
        selected: true,
        versions: [],
        active: -1,
      },
    ]

    expect(resolvePrevParagraph(blocks, 'p0')).toBe('')
    expect(resolvePrevParagraph(blocks, 'p1')).toBe('')
    expect(resolvePrevParagraph(blocks, 'p2')).toBe('引言首段已采用改写稿。')

    // When previous block is not adopted (active === -1), falls back to previous original
    blocks[1].active = -1
    expect(resolvePrevParagraph(blocks, 'p2')).toBe('引言首段原文内容。')
  })

  it('formats banned_words matching built-in profile language and eliminates section fallback text', () => {
    const zhBanned = bannedWordsForProfile(profiles[0])
    expect(zhBanned).toBe(BUILTIN_PROMPT_PROFILES[0].defaultBannedWords.join('、'))

    const enBanned = bannedWordsForProfile(profiles[1])
    expect(enBanned).toBe(BUILTIN_PROMPT_PROFILES[1].defaultBannedWords.join(', '))

    const doc = parseText('第一段引言正文内容。\n第二段引言正文内容。')
    const settings = makeSettings(0)
    const promptFirst = buildRewritePrompt(doc.blocks[0], '改写', settings, doc.blocks)
    expect(promptFirst).toContain('（无上一段，当前为该章节首段）')
    expect(promptFirst).not.toContain('（未额外指定禁用词）')
    expect(promptFirst).toContain('综上所述')

    const promptSecond = buildRewritePrompt(doc.blocks[1], '改写', settings, doc.blocks)
    expect(promptSecond).toContain('第一段引言正文内容。')
    expect(promptSecond).not.toContain('（无上一段，当前为该章节首段）')
    expect(promptSecond).not.toContain('（未额外指定禁用词）')
  })

  it('sends expanded quick-tweak directive, prev_paragraph, and banned_words in rewrite() network payload', async () => {
    const doc = parseText('引言\n前一段已定稿的学术论述。\n当前需要打散长句的目标段落。')
    doc.blocks[1].versions.push({ text: '前一段最新采用的改写论述。', label: '改写', created: 1 })
    doc.blocks[1].active = 0

    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => {
      void _url
      void _init
      return Response.json({
        choices: [{ message: { content: '<rewritten>当前目标段落已完成长句拆分。</rewritten>' } }],
      })
    })
    vi.stubGlobal('fetch', fetcher)

    await rewrite(
      doc.blocks[2],
      { blockId: doc.blocks[2].blockId, instruction: '打散长句', state: 'running' },
      makeSettings(0),
      new AbortController().signal,
      () => {},
      doc.blocks,
    )

    expect(fetcher).toHaveBeenCalledTimes(1)
    const sentBody = String(fetcher.mock.calls[0][1]?.body ?? '')
    expect(sentBody).toContain('执行【打散长句】单项微调')
    expect(sentBody).toContain('前一段最新采用的改写论述。')
    expect(sentBody).not.toContain('（未额外指定禁用词）')
  })
})
