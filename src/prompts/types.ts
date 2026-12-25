import type { Section as CoreSection } from '../core/types'

export const REWRITABLE_SECTION_KEYS = [
  'abstract',
  'introduction',
  'literature_review',
  'methodology',
  'results_discussion',
  'conclusion',
] as const

export type RewritableSectionKey = (typeof REWRITABLE_SECTION_KEYS)[number]

export const SECTION_KEYS = [...REWRITABLE_SECTION_KEYS, 'skip'] as const

export type SectionKey = (typeof SECTION_KEYS)[number]

export type RewriteIntensity = 'light' | 'medium' | 'heavy'

export type PromptLanguage = 'zh' | 'en' | 'bilingual'

export const SECTION_KEY_TO_CORE_SECTION: Record<SectionKey, CoreSection> = {
  abstract: '摘要',
  introduction: '引言',
  literature_review: '文献综述',
  methodology: '方法',
  results_discussion: '结果与讨论',
  conclusion: '结论',
  skip: '其他',
}

export const CORE_SECTION_TO_KEY: Record<CoreSection, SectionKey> = {
  摘要: 'abstract',
  引言: 'introduction',
  文献综述: 'literature_review',
  方法: 'methodology',
  结果与讨论: 'results_discussion',
  结论: 'conclusion',
  参考文献: 'skip',
  其他: 'skip',
}

export const SECTION_LABELS_ZH: Record<SectionKey, string> = {
  abstract: '摘要',
  introduction: '引言',
  literature_review: '文献综述',
  methodology: '研究方法',
  results_discussion: '结果与讨论',
  conclusion: '结论',
  skip: '跳过（非改写块）',
}

export const SECTION_LABELS_EN: Record<SectionKey, string> = {
  abstract: 'Abstract',
  introduction: 'Introduction',
  literature_review: 'Literature Review',
  methodology: 'Methodology',
  results_discussion: 'Results and Discussion',
  conclusion: 'Conclusion',
  skip: 'Skip (Non-rewritable Block)',
}

export interface StructureBlockSummary {
  blockId: string
  index: number
  isHeading: boolean
  headingLevel?: number
  styleName?: string
  prefix?: string
  charCount: number
  firstSentence: string
  lastSentence: string
}

export interface StructureClassificationItem {
  blockId: string
  section: SectionKey
  confidence: number
}

export interface PromptProfile {
  id: string
  name: string
  language: PromptLanguage
  description: string
  defaultTolerancePercent: number
  defaultBannedWords: string[]
  globalSystemPrompt: string
  sectionIntensities: Record<RewritableSectionKey, RewriteIntensity>
  sectionPrompts: Record<RewritableSectionKey, string>
}

export type RepairPromptKey = 'expandToRange' | 'compressToRange' | 'fixMissingPlaceholders'

export type QuickActionKey = 'split_long_sentences' | 'more_concise' | 'more_human' | 'reframe_angle'

export interface QuickActionPrompt {
  id: QuickActionKey
  label: string
  description: string
  promptTemplate: string
}

export interface PromptTemplateVariables {
  section_type?: string
  orig_count?: number
  min_count?: number
  max_count?: number
  current_count?: number
  prev_paragraph?: string | null
  protected_terms?: string | readonly string[] | null
  banned_words?: string | readonly string[] | null
  missing_placeholders?: string | readonly string[] | null
  extra_placeholders?: string | readonly string[] | null
  original_text?: string
  draft_text?: string
  target_text?: string
  custom_instruction?: string | null
  blocks_json?: string
}

export interface RenderTemplateOptions {
  locale?: 'zh' | 'en'
  unknownVariablePolicy?: 'keep' | 'empty'
}

export interface PromptExportSchema {
  app: 'paper-humanizer'
  schemaVersion: string
  exportedAt: string
  profiles: PromptProfile[]
}

export type ValidationResult<T> = { valid: true; data: T } | { valid: false; errors: string[] }

export interface RenderedPromptPair {
  system: string
  user: string
}
