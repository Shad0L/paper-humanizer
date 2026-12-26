import { describe, it, expect } from 'vitest'
import {
  BUILTIN_PROMPT_PROFILES,
  QUICK_TWEAK_INSTRUCTIONS,
  TEMPLATE_VARIABLE_DEFS,
  LEGACY_TO_NATURAL_VARIABLE,
  NATURAL_TO_LEGACY_VARIABLE,
  profiles,
  variables,
  render,
  renderPromptTemplate,
  importProfile,
} from '../src/prompts'
import { buildRewritePrompt } from '../src/core/llm/scheduler'
import { strategyFor, sections, type PromptProfile } from '../src/core/types'
import { parseText } from '../src/core/parser'

const EXPECTED_MAPPING: Record<string, string> = {
  section_type: '章节类型',
  orig_count: '原文字数',
  min_count: '最少字数',
  max_count: '最多字数',
  prev_paragraph: '上一段内容',
  protected_terms: '保护词表',
  banned_words: '禁用词表',
  text: '待改写原文',
  target: '目标字数',
  section: '所属章节',
  instruction: '微调要求',
  tolerance: '字数容差',
}

describe('natural language template variables', () => {
  it('defines all 12 natural-language variable mappings with descriptions and examples', () => {
    expect(TEMPLATE_VARIABLE_DEFS).toHaveLength(12)
    expect(variables).toHaveLength(12)
    expect(LEGACY_TO_NATURAL_VARIABLE).toEqual(EXPECTED_MAPPING)

    for (const [legacy, natural] of Object.entries(EXPECTED_MAPPING)) {
      expect(NATURAL_TO_LEGACY_VARIABLE[natural as keyof typeof NATURAL_TO_LEGACY_VARIABLE]).toBe(
        legacy,
      )
      const def = TEMPLATE_VARIABLE_DEFS.find((item) => item.key === legacy)
      expect(def?.label).toBe(natural)
      expect(def?.description.trim().length).toBeGreaterThan(5)
      expect(def?.example.trim().length).toBeGreaterThan(0)
    }
  })

  it('renders all 12 Chinese natural-language placeholders accurately via render()', () => {
    const allNaturalTemplate = [
      '章节类型={{章节类型}}',
      '原文字数={{原文字数}}',
      '最少字数={{最少字数}}',
      '最多字数={{最多字数}}',
      '上一段内容={{上一段内容}}',
      '保护词表={{保护词表}}',
      '禁用词表={{禁用词表}}',
      '待改写原文={{待改写原文}}',
      '目标字数={{目标字数}}',
      '所属章节={{所属章节}}',
      '微调要求={{微调要求}}',
      '字数容差={{字数容差}}',
    ].join('\n')

    const customProfile: PromptProfile = {
      name: '中文自然语言自定义模板',
      global: allNaturalTemplate,
      sections: Object.fromEntries(sections.map((s) => [s, '章节规则：{{所属章节}}'])) as Record<
        (typeof sections)[number],
        string
      >,
    }

    const rendered = render(customProfile, {
      text: '实验结果表明精度提升。',
      target: '100',
      section: '方法',
      instruction: '打散长句',
      tolerance: '5',
      prev_paragraph: '前文交代了数据采集流程。',
      protected_terms: ['Transformer', 'LoRA'],
      banned_words: ['综上所述', '值得注意的是'],
    })

    expect(rendered).toContain('章节类型=方法')
    expect(rendered).toContain('原文字数=100')
    expect(rendered).toContain('最少字数=95')
    expect(rendered).toContain('最多字数=105')
    expect(rendered).toContain('上一段内容=前文交代了数据采集流程。')
    expect(rendered).toContain('保护词表=Transformer、LoRA')
    expect(rendered).toContain('禁用词表=综上所述、值得注意的是')
    expect(rendered).toContain('待改写原文=实验结果表明精度提升。')
    expect(rendered).toContain('目标字数=100')
    expect(rendered).toContain('所属章节=方法')
    expect(rendered).toContain('微调要求=打散长句')
    expect(rendered).toContain('字数容差=5')
    expect(rendered).not.toMatch(/\{\{[^}]+\}\}/)
  })

  it('keeps 100% backward compatibility for legacy English and mixed-language JSON templates', () => {
    const mixedJson = JSON.stringify({
      name: '旧版与混写导入模板',
      global:
        '旧版：{{section_type}} / {{orig_count}} / [{{min_count}}, {{max_count}}] / {{prev_paragraph}} / {{protected_terms}} / {{banned_words}} / {{target}} / {{section}} / {{instruction}} / {{tolerance}}',
      sections: Object.fromEntries(
        sections.map((s) => [
          s,
          '混写规则：章节={{章节类型}}({{section}}) 字数={{原文字数}}/{{target}} 区间=[{{最少字数}}, {{max_count}}] 保护={{保护词表}}/{{protected_terms}} 禁用={{禁用词表}}/{{banned_words}} 容差={{字数容差}}/{{tolerance}} 指令={{微调要求}}/{{instruction}} 正文={{待改写原文}}',
        ]),
      ),
    })

    const imported = importProfile(mixedJson)
    const rendered = render(imported, {
      text: '待测正文段落',
      target: '200',
      section: '引言',
      instruction: '更自然',
      tolerance: '10',
      prev_paragraph: '上一段正文',
      protected_terms: ['BERT'],
      banned_words: ['总而言之'],
    })

    expect(rendered).toContain('旧版：引言 / 200 / [180, 220] / 上一段正文 / BERT / 总而言之 / 200 / 引言 / 更自然 / 10')
    expect(rendered).toContain(
      '混写规则：章节=引言(引言) 字数=200/200 区间=[180, 220] 保护=BERT/BERT 禁用=总而言之/总而言之 容差=10/10 指令=更自然/更自然 正文=待测正文段落',
    )
    expect(rendered).not.toMatch(/\{\{[^}]+\}\}/)
  })

  it('uses Chinese natural-language placeholders in builtin presets and quick tweaks with zero leftover tokens when rendered', () => {
    for (const builtin of BUILTIN_PROMPT_PROFILES) {
      expect(builtin.globalSystemPrompt).toContain('{{原文字数}}')
      expect(builtin.globalSystemPrompt).toContain('{{最少字数}}')
      expect(builtin.globalSystemPrompt).toContain('{{最多字数}}')
      expect(builtin.globalSystemPrompt).toContain('{{保护词表}}')
      expect(builtin.globalSystemPrompt).toContain('{{禁用词表}}')
      expect(builtin.globalSystemPrompt).not.toMatch(/\{\{[a-zA-Z0-9_]+\}\}/)
      for (const secPrompt of Object.values(builtin.sectionPrompts)) {
        expect(secPrompt).toContain('{{原文字数}}')
        expect(secPrompt).not.toMatch(/\{\{[a-zA-Z0-9_]+\}\}/)
      }
    }

    for (const tpl of Object.values(QUICK_TWEAK_INSTRUCTIONS)) {
      expect(tpl).toContain('{{原文字数}}')
      expect(tpl).toContain('{{字数容差}}')
      expect(tpl).not.toMatch(/\{\{[a-zA-Z0-9_]+\}\}/)
    }

    const doc = parseText('引言\n第一段测试正文内容。\n第二段测试正文内容。')
    for (let i = 0; i < profiles.length; i++) {
      const profile = profiles[i]
      const tolerance = BUILTIN_PROMPT_PROFILES[i].defaultTolerancePercent
      expect(profile.global).not.toMatch(/\{\{[a-zA-Z0-9_]+\}\}/)
      for (const sec of sections) {
        expect(profile.sections[sec]).not.toMatch(/\{\{[a-zA-Z0-9_]+\}\}/)
        const block = { ...doc.blocks[2], section: strategyFor(sec) }
        for (const inst of ['改写', ...Object.keys(QUICK_TWEAK_INSTRUCTIONS)]) {
          const prompt = buildRewritePrompt(
            block,
            inst,
            { prompt: profile, terms: ['Transformer'], tolerance },
            doc.blocks,
          )
          expect(prompt).not.toMatch(/\{\{[^}]+\}\}/)
        }
      }
    }
  })

  it('preserves literal {{原文字数}} inside user text without recursive expansion', () => {
    const rendered = render(profiles[0], {
      text: '文中出现字面量 {{原文字数}} 和 {{orig_count}} 必须保留。',
      target: '20',
      section: '引言',
      instruction: '改写',
      tolerance: '5',
    })
    expect(rendered).toContain('文中出现字面量 {{原文字数}} 和 {{orig_count}} 必须保留。')

    const tplRendered = renderPromptTemplate('原文字数={{原文字数}}，上一段={{上一段内容}}', {
      orig_count: 88,
      prev_paragraph: '保留 {{原文字数}}',
    })
    expect(tplRendered).toBe('原文字数=88，上一段=保留 {{原文字数}}')
  })
})
