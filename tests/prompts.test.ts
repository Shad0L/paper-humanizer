import { describe, expect, it } from 'vitest'
import {
  BUILTIN_PROMPT_PROFILES,
  PROMPT_EXPORT_APP,
  PROMPT_EXPORT_SCHEMA_VERSION,
  QUICK_ACTION_PROMPTS,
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
      expect(profile.globalSystemPrompt).toContain('{{orig_count}}')
      expect(profile.globalSystemPrompt).toContain('{{min_count}}')
      expect(profile.globalSystemPrompt).toContain('{{max_count}}')
      expect(profile.globalSystemPrompt).toContain('<rewritten>')
      expect(profile.globalSystemPrompt).toContain('[[...]]')
      expect(profile.globalSystemPrompt).toContain('{{protected_terms}}')
      expect(profile.globalSystemPrompt).toContain('{{banned_words}}')

      for (const sec of REWRITABLE_SECTION_KEYS) {
        const prompt = profile.sectionPrompts[sec]
        expect(prompt.length).toBeGreaterThan(100)
        expect(prompt).toContain('{{orig_count}}')
        expect(prompt).toContain('{{min_count}}')
        expect(prompt).toContain('{{max_count}}')
        expect(prompt).toContain('<rewritten>')
        expect(prompt).toContain('[[')
      }
    }

    expect(getBuiltinProfileById('cnki-deep-deai')?.sectionIntensities).toEqual(
      {
        abstract: 'medium',
        introduction: 'heavy',
        literature_review: 'heavy',
        methodology: 'light',
        results_discussion: 'medium',
        conclusion: 'heavy',
      },
    )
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
      expect(tpl).toContain('{{orig_count}}')
      expect(tpl).toContain('{{min_count}}')
      expect(tpl).toContain('{{max_count}}')
      expect(tpl).toContain('<rewritten>')
    }
    expect(REPAIR_PROMPTS.fixMissingPlaceholders).toContain(
      '{{missing_placeholders}}',
    )

    expect(Object.keys(QUICK_ACTION_PROMPTS)).toEqual([
      'split_long_sentences',
      'more_concise',
      'more_human',
      'reframe_angle',
    ])
    for (const action of Object.values(QUICK_ACTION_PROMPTS)) {
      expect(action.promptTemplate).toContain('{{orig_count}}')
      expect(action.promptTemplate).toContain('{{min_count}}')
      expect(action.promptTemplate).toContain('{{max_count}}')
      expect(action.promptTemplate).toContain('<rewritten>')
    }

    expect(SECOND_PASS_AUDIT_PROMPT).toContain('{{prev_paragraph}}')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('{{orig_count}}')
    expect(SECOND_PASS_AUDIT_PROMPT).toContain('<rewritten>')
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
