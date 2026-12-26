import { describe, expect, it } from 'vitest'
import {
  BUILTIN_PROMPT_PROFILES,
  PROMPT_EXPORT_APP,
  PROMPT_EXPORT_SCHEMA_VERSION,
  QUICK_ACTION_PROMPTS,
  QUICK_TWEAK_INSTRUCTIONS,
  REPAIR_PROMPTS,
  REWRITABLE_SECTION_KEYS,
  SECOND_PASS_AUDIT_PROMPT,
  STRUCTURE_CLASSIFIER_PROMPT,
  STRUCTURE_CLASSIFIER_SYSTEM_PROMPT,
  buildRewriteMessages,
  exportPromptProfilesToJson,
  extractRewrittenTag,
  formatStructureClassifierUserPrompt,
  getBuiltinProfileById,
  importPromptProfilesFromJson,
  parseStructureClassifierOutput,
  renderPromptTemplate,
  toCorePromptProfile,
} from '../src/prompts'

describe('prompts module', () => {
  it('provides all 3 required builtin profiles with complete section prompts and invariants', () => {
    const ids = BUILTIN_PROMPT_PROFILES.map((p) => p.id)
    expect(ids).toEqual([
      'cnki-deep-deai',
      'english-academic-natural',
      'conservative-polish',
    ])

    for (const profile of BUILTIN_PROMPT_PROFILES) {
      expect(profile.defaultBannedWords.length).toBeGreaterThan(10)
      expect(new Set(profile.defaultBannedWords).size).toBe(
        profile.defaultBannedWords.length,
      )
      expect(profile.globalSystemPrompt).toContain('{{原文字数}}')
      expect(profile.globalSystemPrompt).toContain('{{最少字数}}')
      expect(profile.globalSystemPrompt).toContain('{{最多字数}}')
      expect(profile.globalSystemPrompt).toContain('<rewritten>')
      expect(profile.globalSystemPrompt).toContain('[[...]]')
      expect(profile.globalSystemPrompt).toContain('{{保护词表}}')
      expect(profile.globalSystemPrompt).toContain('{{禁用词表}}')

      for (const sec of REWRITABLE_SECTION_KEYS) {
        const prompt = profile.sectionPrompts[sec]
        expect(prompt.length).toBeGreaterThan(100)
        expect(prompt).toContain('{{原文字数}}')
        expect(prompt).toContain('{{最少字数}}')
        expect(prompt).toContain('{{最多字数}}')
        expect(prompt).toContain('<rewritten>')
        expect(prompt).toContain('[[')
      }
    }

    const zhProfile = getBuiltinProfileById('cnki-deep-deai')!
    const enProfile = getBuiltinProfileById('english-academic-natural')!
    const conservativeProfile = getBuiltinProfileById('conservative-polish')!

    expect(zhProfile.defaultTolerancePercent).toBe(15)
    expect(enProfile.defaultTolerancePercent).toBe(15)
    expect(conservativeProfile.defaultTolerancePercent).toBe(5)

    expect(zhProfile.sectionIntensities).toEqual({
      abstract: 'medium',
      introduction: 'heavy',
      literature_review: 'heavy',
      methodology: 'light',
      results_discussion: 'medium',
      conclusion: 'heavy',
    })
  })

  it('enforces upgraded de-AI persona, blacklists, few-shot examples, and lawful placeholder reordering', () => {
    const zhProfile = getBuiltinProfileById('cnki-deep-deai')!
    const enProfile = getBuiltinProfileById('english-academic-natural')!

    // Upgraded Chinese blacklist keeps legacy entries and adds modern LLM tics
    for (const word of [
      '综上所述',
      '赋能',
      '抓手',
      '由此',
      '进而',
      '从而',
      '实则',
      '并非偶然',
      '根源在于',
      '不难看出',
      '可谓',
      '从某种意义上说',
      '展现出',
      '呈现出',
      '焕发出',
      '激荡出',
      '留下持久回响',
      '的统一',
      '不止于……更在于',
      '既……更把……升华为',
    ]) {
      expect(zhProfile.defaultBannedWords).toContain(word)
    }

    // Upgraded English blacklist keeps legacy entries and adds modern LLM signposts/modifiers
    for (const word of [
      'delve into',
      'tapestry',
      'notably',
      'importantly',
      'crucially',
      'intricate',
      'nuanced',
      'ever-evolving',
      'serves as a',
      'it is evident that',
    ]) {
      expect(enProfile.defaultBannedWords).toContain(word)
    }

    // Chinese persona, few-shot contrast examples, and placeholder repositioning rules
    expect(zhProfile.globalSystemPrompt).toContain('一线研究者')
    expect(zhProfile.globalSystemPrompt).toContain('去修辞降维')
    expect(zhProfile.globalSystemPrompt).toContain('范例 1')
    expect(zhProfile.globalSystemPrompt).toContain('范例 2')
    expect(zhProfile.globalSystemPrompt).toContain('逐字原样保留且精确出现一次')
    expect(zhProfile.globalSystemPrompt).toContain('随句法重组自然调整占位符')
    expect(zhProfile.globalSystemPrompt).not.toContain('严格保持原文先后顺序')

    for (const sec of REWRITABLE_SECTION_KEYS) {
      expect(zhProfile.sectionPrompts[sec]).not.toContain('原序保留')
      expect(zhProfile.sectionPrompts[sec]).not.toContain('先后出场顺序')
    }

    // English persona, before/after examples, and placeholder repositioning rules
    expect(enProfile.globalSystemPrompt).toContain('plain-spoken')
    expect(enProfile.globalSystemPrompt).toContain('Example 1')
    expect(enProfile.globalSystemPrompt).toContain('Example 2')
    expect(enProfile.globalSystemPrompt).toContain('verbatim and exactly once')
    expect(enProfile.globalSystemPrompt).toContain('reposition placeholders')
    expect(enProfile.globalSystemPrompt).not.toContain('EXACT original sequence')

    for (const sec of REWRITABLE_SECTION_KEYS) {
      expect(enProfile.sectionPrompts[sec]).not.toContain('in exact original order')
      expect(enProfile.sectionPrompts[sec]).not.toContain('in exact order')
    }

    // Strengthened fallbackOther rules for non-standard sections
    const coreZh = toCorePromptProfile(zhProfile)
    expect(coreZh.sections['其他']).toContain('重度结构重构')
    expect(coreZh.sections['其他']).toContain('改变首句切入点')
    expect(coreZh.sections['其他']).toContain('打散对称分句')
    expect(coreZh.sections['其他']).toContain('剔除段末抽象总结句')
    expect(coreZh.sections['其他']).toContain('逐字原样保留且精确出现一次')
    expect(coreZh.sections['其他']).not.toContain('原序精确保留')

    const coreEn = toCorePromptProfile(enProfile)
    expect(coreEn.sections['其他']).toContain('Heavy Structural Restructuring')
    expect(coreEn.sections['其他']).toContain('Shift the opening entry angle')
    expect(coreEn.sections['其他']).toContain('verbatim and exactly once')
    expect(coreEn.sections['其他']).not.toContain('in exact original order')
  })

  it('prioritizes the source claim and the ownership of footnotes and numbers over style examples', () => {
    const [zh, en, conservative] = BUILTIN_PROMPT_PROFILES.map(toCorePromptProfile)
    for (const template of [
      zh.global,
      zh.sections.摘要,
      zh.sections.其他,
      conservative.global,
      conservative.sections.其他,
      ...Object.values(REPAIR_PROMPTS),
      ...Object.values(QUICK_TWEAK_INSTRUCTIONS),
      ...Object.values(QUICK_ACTION_PROMPTS).map((action) => action.promptTemplate),
      SECOND_PASS_AUDIT_PROMPT,
    ]) {
      expect(template).toContain('只能附着在对应词句末尾')
      expect(template).toContain('严禁将其当作句子主语')
      expect(template).toContain('[[NODE_1]] 给出的说法')
      expect(template).toContain('严禁互换数值归属')
      expect(template).toContain('否定、反转原文核心论点')
      expect(template).toContain('“反常”）机械照搬到无关段落')
    }
    for (const template of [en.global, en.sections.摘要, en.sections.其他]) {
      expect(template).toContain('Never use them as grammatical subjects')
      expect(template).toContain('Never swap the quantities')
      expect(template).toContain('Never negate or reverse a claim')
      expect(template).toContain('Never copy example wording')
    }
    expect(zh.sections.摘要).toContain('先写表面差异再论证内在联系')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('{{original_text}}')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('{{draft_text}}')
  })

  it('validates structure classifier prompt and JSON parser', () => {
    expect(STRUCTURE_CLASSIFIER_SYSTEM_PROMPT).toContain('"literature_review"')
    expect(STRUCTURE_CLASSIFIER_SYSTEM_PROMPT).toContain('"skip"')
    expect(STRUCTURE_CLASSIFIER_PROMPT).toContain('{{blocks_json}}')

    const userPrompt = formatStructureClassifierUserPrompt([
      {
        blockId: 'b1',
        index: 0,
        isHeading: true,
        headingLevel: 1,
        charCount: 4,
        firstSentence: '1 引言',
        lastSentence: '1 引言',
      },
      {
        blockId: 'b2',
        index: 1,
        isHeading: false,
        charCount: 120,
        firstSentence: '近年来城市交通拥堵加剧。',
        lastSentence: '本文提出新的调度策略。',
      },
    ])
    expect(userPrompt).toContain('"blockId": "b1"')

    const parsed = parseStructureClassifierOutput(
      '```json\n[{"blockId":"b1","section":"skip","confidence":0.99},{"blockId":"b2","section":"introduction","confidence":0.94}]\n```',
      ['b1', 'b2'],
    )
    expect(parsed).toEqual([
      { blockId: 'b1', section: 'skip', confidence: 0.99 },
      { blockId: 'b2', section: 'introduction', confidence: 0.94 },
    ])

    expect(() =>
      parseStructureClassifierOutput(
        '[{"blockId":"b1","section":"invalid","confidence":0.9}]',
      ),
    ).toThrow()
    expect(() =>
      parseStructureClassifierOutput(
        '[{"blockId":"b1","section":"skip","confidence":0.9}]',
        ['b1', 'b2'],
      ),
    ).toThrow()
  })

  it('covers repair, quick actions, and second-pass audit templates', () => {
    for (const tpl of Object.values(REPAIR_PROMPTS)) {
      expect(tpl).toContain('{{原文字数}}')
      expect(tpl).toContain('{{最少字数}}')
      expect(tpl).toContain('{{最多字数}}')
      expect(tpl).toContain('<rewritten>')
      expect(tpl).toContain('逐字原样保留且精确出现一次')
      expect(tpl).not.toContain('按原顺序')
    }
    expect(REPAIR_PROMPTS.fixMissingPlaceholders).toContain(
      '{{missing_placeholders}}',
    )

    for (const tpl of Object.values(QUICK_TWEAK_INSTRUCTIONS)) {
      expect(tpl).toContain('逐字原样保留且精确出现一次')
      expect(tpl).not.toContain('原序保留')
    }

    expect(Object.keys(QUICK_ACTION_PROMPTS)).toEqual([
      'split_long_sentences',
      'more_concise',
      'more_human',
      'reframe_angle',
    ])
    for (const action of Object.values(QUICK_ACTION_PROMPTS)) {
      expect(action.promptTemplate).toContain('{{原文字数}}')
      expect(action.promptTemplate).toContain('{{最少字数}}')
      expect(action.promptTemplate).toContain('{{最多字数}}')
      expect(action.promptTemplate).toContain('<rewritten>')
      expect(action.promptTemplate).toContain('逐字原样保留且精确出现一次')
      expect(action.promptTemplate).not.toContain('按原顺序')
    }
    expect(QUICK_ACTION_PROMPTS.reframe_angle.promptTemplate).toContain(
      '随视角转换与句法重组自然调整占位符',
    )

    expect(SECOND_PASS_AUDIT_PROMPT).toContain('{{上一段内容}}')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('{{原文字数}}')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('<rewritten>')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('一轮改写新引入的高频口癖')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('句法骨架残留与句长均匀')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('抽象升华与修辞水分')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('逐字原样保留且精确出现一次')
    expect(SECOND_PASS_AUDIT_PROMPT).not.toContain('按原顺序')
  })

  it('renders templates in a single pass with safe fallbacks and extracts <rewritten>', () => {
    const rendered = renderPromptTemplate(
      '章节={{section_type}}; 字数={{orig_count}}({{min_count}}-{{max_count}}); 前段={{prev_paragraph}}; 术语={{protected_terms}}; 原文={{original_text}}',
      {
        orig_count: 100,
        min_count: 92,
        max_count: 108,
        prev_paragraph: '   ',
        protected_terms: ['Transformer', 'Transformer', 'LoRA'],
        original_text: '公式包含 {{orig_count}} 不应被二次替换',
      },
    )
    expect(rendered).toContain('章节=正文段落')
    expect(rendered).toContain('字数=100(92-108)')
    expect(rendered).toContain('无上一段')
    expect(rendered).toContain('术语=Transformer、LoRA')
    expect(rendered).toContain('公式包含 {{orig_count}} 不应被二次替换')

    const msg = buildRewriteMessages(
      BUILTIN_PROMPT_PROFILES[1],
      'methodology',
      'We used [[MATH_1]].',
      { orig_count: 10, min_count: 9, max_count: 11 },
    )
    expect(msg.system).toContain('Section type: Methodology')
    expect(msg.user).toContain('We used [[MATH_1]].')

    expect(extractRewrittenTag('前缀 <rewritten> 改写结果 </rewritten>')).toBe(
      '改写结果',
    )
    expect(extractRewrittenTag('无标签')).toBeNull()
  })

  it('exports and validates JSON prompt packs with app and schemaVersion', () => {
    const json = exportPromptProfilesToJson(BUILTIN_PROMPT_PROFILES)
    const raw = JSON.parse(json) as Record<string, unknown>
    expect(raw.app).toBe(PROMPT_EXPORT_APP)
    expect(raw.schemaVersion).toBe(PROMPT_EXPORT_SCHEMA_VERSION)

    const imported = importPromptProfilesFromJson(json)
    expect(imported.valid).toBe(true)
    if (imported.valid) {
      expect(imported.data.profiles).toHaveLength(3)
    }

    const badApp = importPromptProfilesFromJson(
      JSON.stringify({ app: 'other-app', schemaVersion: '1.0.0', profiles: [] }),
    )
    expect(badApp.valid).toBe(false)
  })
})
