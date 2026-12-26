import {
  sections as CORE_SECTIONS,
  type PromptProfile as CorePromptProfile,
  type Section as CoreSection,
} from '../core/types'
import {
  BUILTIN_PROMPT_PROFILES,
  FIDELITY_EN,
  FIDELITY_ZH,
  NODE_RULE_EN,
  NODE_RULE_ZH,
  PLACEHOLDER_ORDER_EN,
  PLACEHOLDER_ORDER_ZH,
} from './profiles'
import {
  CORE_SECTION_TO_KEY,
  REWRITABLE_SECTION_KEYS,
  SECTION_LABELS_EN,
  SECTION_LABELS_ZH,
  type PromptExportSchema,
  type PromptLanguage,
  type PromptProfile,
  type PromptTemplateVariables,
  type RenderTemplateOptions,
  type RenderedPromptPair,
  type RewritableSectionKey,
  type RewriteIntensity,
  type ValidationResult,
} from './types'

import {
  TEMPLATE_TOKEN_PATTERN,
  TEMPLATE_VARIABLE_DEFS,
  resolveTemplateVariableKey,
} from './variables'

export const PROMPT_EXPORT_APP = 'paper-humanizer' as const
export const PROMPT_EXPORT_SCHEMA_VERSION = '1.0.0'

const FALLBACKS_ZH: Record<string, string> = {
  section_type: '正文段落',
  orig_count: '未知',
  min_count: '未指定',
  max_count: '未指定',
  current_count: '未知',
  prev_paragraph: '（无上一段，当前为该章节首段）',
  protected_terms: '（无额外指定专有名词，但仍须保留全部 [[...]] 占位符与既有学术术语）',
  banned_words: '（未额外指定禁用词）',
  missing_placeholders: '（无）',
  extra_placeholders: '（无）',
  original_text: '',
  draft_text: '',
  target_text: '',
  custom_instruction: '（无额外微调要求）',
  blocks_json: '[]',
}

const FALLBACKS_EN: Record<string, string> = {
  section_type: 'Body Paragraph',
  orig_count: 'unknown',
  min_count: 'unspecified',
  max_count: 'unspecified',
  current_count: 'unknown',
  prev_paragraph: '(None — this is the opening paragraph of the section)',
  protected_terms:
    '(No additional terms specified; still preserve all [[...]] placeholders and established domain terminology)',
  banned_words: '(No additional banned words specified)',
  missing_placeholders: '(None)',
  extra_placeholders: '(None)',
  original_text: '',
  draft_text: '',
  target_text: '',
  custom_instruction: '(No extra instruction)',
  blocks_json: '[]',
}

function formatListValue(
  value: string | readonly string[] | null | undefined,
  locale: 'zh' | 'en',
): string | null {
  if (value == null) return null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }
  const normalized = [
    ...new Set(value.map((item) => item.trim()).filter(Boolean)),
  ]
  if (normalized.length === 0) return null
  return normalized.join(locale === 'en' ? ', ' : '、')
}

function formatVariableValue(
  key: string,
  variables: PromptTemplateVariables,
  locale: 'zh' | 'en',
): string | undefined {
  const fallbacks = locale === 'en' ? FALLBACKS_EN : FALLBACKS_ZH

  switch (key) {
    case 'orig_count':
    case 'min_count':
    case 'max_count':
    case 'current_count': {
      const num = variables[key]
      if (typeof num === 'number' && Number.isFinite(num)) {
        return String(Math.max(0, Math.round(num)))
      }
      return fallbacks[key]
    }
    case 'protected_terms':
    case 'banned_words':
    case 'missing_placeholders':
    case 'extra_placeholders': {
      return formatListValue(variables[key], locale) ?? fallbacks[key]
    }
    case 'section_type':
    case 'prev_paragraph':
    case 'original_text':
    case 'draft_text':
    case 'target_text':
    case 'custom_instruction':
    case 'blocks_json': {
      const raw = variables[key]
      if (typeof raw === 'string' && raw.trim().length > 0) {
        return raw.trim()
      }
      return fallbacks[key]
    }
    default:
      return undefined
  }
}

/**
 * Single-pass safe template renderer.
 * Performs strictly one interpolation pass so user/paper content containing `{{...}}`
 * is never recursively re-expanded.
 */
export function renderPromptTemplate(
  template: string,
  variables: PromptTemplateVariables,
  options: RenderTemplateOptions = {},
): string {
  const locale = options.locale ?? 'zh'
  const unknownPolicy = options.unknownVariablePolicy ?? 'keep'

  return template.replace(TEMPLATE_TOKEN_PATTERN, (match, rawKey: string) => {
    const key = resolveTemplateVariableKey(rawKey)
    const resolved = formatVariableValue(key, variables, locale)
    if (resolved !== undefined) {
      return resolved
    }
    return unknownPolicy === 'empty' ? '' : match
  })
}

export function buildRewriteMessages(
  profile: PromptProfile,
  section: RewritableSectionKey,
  originalText: string,
  variables: Omit<PromptTemplateVariables, 'original_text' | 'section_type'> & {
    section_type?: string
  },
): RenderedPromptPair {
  const locale: 'zh' | 'en' = profile.language === 'en' ? 'en' : 'zh'
  const defaultSectionLabel =
    locale === 'en' ? SECTION_LABELS_EN[section] : SECTION_LABELS_ZH[section]

  const mergedVariables: PromptTemplateVariables = {
    ...variables,
    section_type: variables.section_type ?? defaultSectionLabel,
    banned_words:
      variables.banned_words !== undefined
        ? variables.banned_words
        : profile.defaultBannedWords,
    original_text: originalText,
  }

  const system = renderPromptTemplate(
    profile.globalSystemPrompt,
    mergedVariables,
    { locale },
  )

  const renderedSectionGuide = renderPromptTemplate(
    profile.sectionPrompts[section],
    mergedVariables,
    { locale },
  )

  const extraInstruction =
    typeof variables.custom_instruction === 'string' &&
    variables.custom_instruction.trim().length > 0
      ? locale === 'en'
        ? `\n\n[Additional User Instruction]\n${variables.custom_instruction.trim()}`
        : `\n\n【用户补充要求】\n${variables.custom_instruction.trim()}`
      : ''

  const textHeader =
    locale === 'en'
      ? '[Source Paragraph to Rewrite]'
      : '【待改写原文段落】'

  const user = `${renderedSectionGuide}${extraInstruction}\n\n${textHeader}\n${originalText}`

  return { system, user }
}

/**
 * Extracts content strictly wrapped inside `<rewritten>...</rewritten>`.
 * Returns `null` when tags are missing or malformed.
 */
export function extractRewrittenTag(rawOutput: string): string | null {
  const matches = [...rawOutput.matchAll(/<rewritten>([\s\S]*?)<\/rewritten>/gi)]
  if (matches.length !== 1) {
    return null
  }
  const content = matches[0][1].trim()
  return content.length > 0 ? content : null
}

const VALID_LANGUAGES = new Set<PromptLanguage>(['zh', 'en', 'bilingual'])
const VALID_INTENSITIES = new Set<RewriteIntensity>(['light', 'medium', 'heavy'])

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function validateProfile(
  raw: unknown,
  index: number,
  errors: string[],
): PromptProfile | null {
  const prefix = `profiles[${index}]`
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push(`${prefix} 必须是对象。`)
    return null
  }

  const record = raw as Record<string, unknown>

  if (!isNonEmptyString(record.id)) {
    errors.push(`${prefix}.id 必须是非空字符串。`)
  }
  if (!isNonEmptyString(record.name)) {
    errors.push(`${prefix}.name 必须是非空字符串。`)
  }
  if (
    typeof record.language !== 'string' ||
    !VALID_LANGUAGES.has(record.language as PromptLanguage)
  ) {
    errors.push(`${prefix}.language 必须是 "zh"、"en" 或 "bilingual"。`)
  }
  if (typeof record.description !== 'string') {
    errors.push(`${prefix}.description 必须是字符串。`)
  }
  if (
    typeof record.defaultTolerancePercent !== 'number' ||
    !Number.isFinite(record.defaultTolerancePercent) ||
    record.defaultTolerancePercent < 1 ||
    record.defaultTolerancePercent > 50
  ) {
    errors.push(
      `${prefix}.defaultTolerancePercent 必须是 1 到 50 之间的数字。`,
    )
  }
  if (
    !Array.isArray(record.defaultBannedWords) ||
    record.defaultBannedWords.some((item) => typeof item !== 'string')
  ) {
    errors.push(`${prefix}.defaultBannedWords 必须是字符串数组。`)
  }
  if (!isNonEmptyString(record.globalSystemPrompt)) {
    errors.push(`${prefix}.globalSystemPrompt 必须是非空字符串。`)
  }

  const rawSectionPrompts = record.sectionPrompts
  const sectionPrompts: Partial<Record<RewritableSectionKey, string>> = {}
  if (
    !rawSectionPrompts ||
    typeof rawSectionPrompts !== 'object' ||
    Array.isArray(rawSectionPrompts)
  ) {
    errors.push(`${prefix}.sectionPrompts 必须是对象。`)
  } else {
    const promptRecord = rawSectionPrompts as Record<string, unknown>
    for (const sectionKey of REWRITABLE_SECTION_KEYS) {
      if (!isNonEmptyString(promptRecord[sectionKey])) {
        errors.push(
          `${prefix}.sectionPrompts.${sectionKey} 必须是非空字符串。`,
        )
      } else {
        sectionPrompts[sectionKey] = (promptRecord[sectionKey] as string).trim()
      }
    }
  }

  const rawIntensities = record.sectionIntensities
  const sectionIntensities: Partial<
    Record<RewritableSectionKey, RewriteIntensity>
  > = {}
  if (
    !rawIntensities ||
    typeof rawIntensities !== 'object' ||
    Array.isArray(rawIntensities)
  ) {
    errors.push(`${prefix}.sectionIntensities 必须是对象。`)
  } else {
    const intensityRecord = rawIntensities as Record<string, unknown>
    for (const sectionKey of REWRITABLE_SECTION_KEYS) {
      const value = intensityRecord[sectionKey]
      if (
        typeof value !== 'string' ||
        !VALID_INTENSITIES.has(value as RewriteIntensity)
      ) {
        errors.push(
          `${prefix}.sectionIntensities.${sectionKey} 必须是 "light"、"medium" 或 "heavy"。`,
        )
      } else {
        sectionIntensities[sectionKey] = value as RewriteIntensity
      }
    }
  }

  if (errors.length > 0) {
    return null
  }

  return {
    id: (record.id as string).trim(),
    name: (record.name as string).trim(),
    language: record.language as PromptLanguage,
    description: (record.description as string).trim(),
    defaultTolerancePercent: record.defaultTolerancePercent as number,
    defaultBannedWords: [
      ...new Set(
        (record.defaultBannedWords as string[])
          .map((w) => w.trim())
          .filter(Boolean),
      ),
    ],
    globalSystemPrompt: (record.globalSystemPrompt as string).trim(),
    sectionIntensities: sectionIntensities as Record<
      RewritableSectionKey,
      RewriteIntensity
    >,
    sectionPrompts: sectionPrompts as Record<RewritableSectionKey, string>,
  }
}

export function exportPromptProfilesToJson(
  profiles: readonly PromptProfile[],
): string {
  const payload: PromptExportSchema = {
    app: PROMPT_EXPORT_APP,
    schemaVersion: PROMPT_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    profiles: profiles.map((profile) => ({
      ...profile,
      defaultBannedWords: [...profile.defaultBannedWords],
      sectionIntensities: { ...profile.sectionIntensities },
      sectionPrompts: { ...profile.sectionPrompts },
    })),
  }
  return JSON.stringify(payload, null, 2)
}

export function validatePromptExportPayload(
  input: unknown,
): ValidationResult<PromptExportSchema> {
  const errors: string[] = []

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['根对象必须是合法的 JSON 对象。'] }
  }

  const record = input as Record<string, unknown>

  if (record.app !== PROMPT_EXPORT_APP) {
    errors.push(
      `app 字段无效：期望 "${PROMPT_EXPORT_APP}"，实际为 ${JSON.stringify(record.app)}。`,
    )
  }

  if (
    typeof record.schemaVersion !== 'string' ||
    !/^1\.\d+\.\d+$/.test(record.schemaVersion)
  ) {
    errors.push(
      `schemaVersion 不受支持：期望主版本为 1.x.x，实际为 ${JSON.stringify(record.schemaVersion)}。`,
    )
  }

  const exportedAt =
    typeof record.exportedAt === 'string' && record.exportedAt.trim().length > 0
      ? record.exportedAt.trim()
      : new Date().toISOString()

  if (!Array.isArray(record.profiles) || record.profiles.length === 0) {
    errors.push('profiles 必须是非空数组。')
    return { valid: false, errors }
  }

  const validatedProfiles: PromptProfile[] = []
  const seenIds = new Set<string>()

  for (let i = 0; i < record.profiles.length; i++) {
    const profileErrors: string[] = []
    const profile = validateProfile(record.profiles[i], i, profileErrors)
    if (profileErrors.length > 0 || !profile) {
      errors.push(...profileErrors)
      continue
    }
    if (seenIds.has(profile.id)) {
      errors.push(`profiles[${i}].id 重复：${profile.id}`)
      continue
    }
    seenIds.add(profile.id)
    validatedProfiles.push(profile)
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  return {
    valid: true,
    data: {
      app: PROMPT_EXPORT_APP,
      schemaVersion: record.schemaVersion as string,
      exportedAt,
      profiles: validatedProfiles,
    },
  }
}

export function importPromptProfilesFromJson(
  jsonText: string,
): ValidationResult<PromptExportSchema> {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { valid: false, errors: [`JSON 解析失败：${message}`] }
  }
  return validatePromptExportPayload(parsed)
}

export const variables = TEMPLATE_VARIABLE_DEFS.map((item) => item.label)

export function toCorePromptProfile(profile: PromptProfile): CorePromptProfile {
  const fallbackOther =
    profile.language === 'en'
      ? `[Section: General Academic Body — Heavy Structural Restructuring]
Instructions:
1. Shift the opening entry angle only when the source supports it. Lead with an existing claim or constraint, and vary the opening from the preceding paragraph ({{上一段内容}}). ${FIDELITY_EN}
2. Break symmetrical clauses, parallel triplets, and uniform sentence pacing: pair crisp 5–13 word declarative claims with denser 22–36 word analytical sentences detailing mechanism, evidence, or boundary conditions.
3. De-rhetorize glossy LLM sheen ("intricate", "nuanced", "ever-evolving", "serves as a", "it is evident that") and strip abstract wrap-up tails (", thereby highlighting...", ", underscoring...", ", paving the way for..."); close cleanly on a concrete mechanism, example, or scope limit.
4. Do not inject fresh signpost clutter ("notably", "importantly", "crucially", "furthermore", "moreover"); connect ideas through shared domain nouns and explicit causal or contrastive verbs.
5. Keep word count (excluding [[...]]) strictly within [{{最少字数}}, {{最多字数}}] (original: {{原文字数}}). Preserve every [[...]] placeholder verbatim and exactly once. ${PLACEHOLDER_ORDER_EN} Protect {{保护词表}}, and exclude {{禁用词表}}.
6. Output ONLY inside <rewritten>...</rewritten> with zero commentary outside the tags.`
      : profile.language === 'bilingual'
        ? `【当前章节：其他正文（保守均衡润色）】
1. 严格遵循原文语种与原有论证顺序，仅微创消除机械衔接词、名物化拖沓表达与工整排比，拒绝为改而改。${FIDELITY_ZH}
2. 对照上一段（{{上一段内容}}）避免段首句式撞车，保持客观克制的学术表达。
3. 严控字数（不含 [[...]]）在 [{{最少字数}}, {{最多字数}}]（原文 {{原文字数}}）；所有 [[...]] 占位符必须逐字原样保留且精确出现一次。${PLACEHOLDER_ORDER_ZH}保护 {{保护词表}}，避开 {{禁用词表}}。
4. 仅输出 <rewritten>...</rewritten> 包裹的正文，标签外不输出任何解释前缀。`
        : `【当前章节：其他正文（重度结构重构，去修辞降维）】
执行要求：
1. 改变首句切入点时，先核对原文的核心判断与限定条件。可将已有论点前置，并参考上一段（{{上一段内容}}）调整起手句型。${FIDELITY_ZH}
2. 打散对称分句和过长的复合句。短句表达核心判断，展开句交代限定条件或因果机制。若单独成句会改变论点，保留原有逻辑关系。
3. 去修辞降维并剔除段末抽象总结句：禁用文学化隐喻与虚高评价（如“诗意/回响/审美观照/交融/升华为/深层结构上/不止于……更在于……”），砍掉段末四平八稳的意义升华尾巴，用平实克制的学术白话在具体事实、机制环节或适用边界处干脆收束。
4. 杜绝新造现代 LLM 高频口癖：严禁顺手塞入“由此、进而、从而、实则、并非偶然、根源在于、不难看出、展现出、呈现出”等连接词粘合句子，且段内不得反复使用同一转折词。
5. 严格锚定字数（不含 [[...]]）在 [{{最少字数}}, {{最多字数}}]（原文 {{原文字数}}）；所有 [[...]] 占位符必须逐字原样保留且精确出现一次。${PLACEHOLDER_ORDER_ZH}保护 {{保护词表}}，清零 {{禁用词表}}。
6. 仅输出 <rewritten>...</rewritten> 包裹的正文，标签外不输出任何解释前缀。`

  const skipRef =
    profile.language === 'en'
      ? `[Section: References — Locked by Default]
Reference entries are locked by default. Only if explicitly invoked: limit edits strictly to whitespace or punctuation normalization. Never alter authors, publication years, titles, venues, DOIs, or any [[...]] placeholder. ${NODE_RULE_EN} Keep length within [{{最少字数}}, {{最多字数}}] (original: {{原文字数}}), and output ONLY inside <rewritten>...</rewritten>.`
      : `【当前章节：参考文献（默认锁定跳过）】
参考文献条目默认锁定不参与改写。仅在用户显式解锁并调用时：只允许做极少量的标点或空格规范化，严禁改动作者、年份、题名、期刊/出版社、卷期页码、{{保护词表}} 或任何 [[...]] 占位符。${NODE_RULE_ZH}字数保持在 [{{最少字数}}, {{最多字数}}]（原文 {{原文字数}}），仅在 <rewritten>...</rewritten> 内输出，不附带任何说明。`

  const coreSections = {} as Record<CoreSection, string>
  for (const sec of CORE_SECTIONS) {
    if (sec === '参考文献') {
      coreSections[sec] = skipRef
    } else if (sec === '其他') {
      coreSections[sec] = fallbackOther
    } else {
      const key = CORE_SECTION_TO_KEY[sec]
      coreSections[sec] =
        key === 'skip' ? fallbackOther : profile.sectionPrompts[key]
    }
  }

  return {
    name: profile.name,
    global: profile.globalSystemPrompt,
    sections: coreSections,
  }
}

export const profiles: CorePromptProfile[] =
  BUILTIN_PROMPT_PROFILES.map(toCorePromptProfile)

export interface CoreRenderInput {
  text: string
  target: string
  section: CoreSection
  instruction: string
  tolerance: string
  prev_paragraph?: string
  protected_terms?: string | readonly string[]
  banned_words?: string | readonly string[]
}

/**
 * Compatibility adapter for `src/core/llm/scheduler.ts` (`render(profile, vars)`).
 * Performs single-pass interpolation so pasted `{{...}}` inside `text` is never expanded.
 */
export function render(
  profile: CorePromptProfile,
  input: CoreRenderInput,
): string {
  const orig = Number.isFinite(Number(input.target)) ? Number(input.target) : 0
  const tol = Number.isFinite(Number(input.tolerance))
    ? Math.max(1, Math.min(50, Number(input.tolerance)))
    : 5
  const min = Math.max(1, Math.round(orig * (1 - tol / 100)))
  const max = Math.max(min, Math.round(orig * (1 + tol / 100)))

  const sectionRule = profile.sections[input.section] ?? ''
  const combinedTemplate = `${profile.global}\n\n${sectionRule}\n\n【执行指令】{{微调要求}}\n【待处理正文】\n{{待改写原文}}`

  const builtinMatch = BUILTIN_PROMPT_PROFILES.find((item) => item.name === profile.name)
  const builtinBanned = builtinMatch
    ? builtinMatch.defaultBannedWords.join(builtinMatch.language === 'en' ? ', ' : '、')
    : undefined

  const map: Record<string, string> = {
    text: input.text,
    original_text: input.text,
    target_text: input.text,
    target: String(orig),
    orig_count: String(orig),
    min_count: String(min),
    max_count: String(max),
    tolerance: String(tol),
    section: input.section,
    section_type: input.section,
    instruction: input.instruction,
    custom_instruction: input.instruction,
    prev_paragraph: input.prev_paragraph?.trim() || FALLBACKS_ZH.prev_paragraph,
    protected_terms:
      formatListValue(input.protected_terms, 'zh') ??
      FALLBACKS_ZH.protected_terms,
    banned_words:
      formatListValue(input.banned_words, 'zh') ??
      builtinBanned ??
      FALLBACKS_ZH.banned_words,
  }

  return combinedTemplate.replace(TEMPLATE_TOKEN_PATTERN, (match, rawKey: string) => {
    const key = resolveTemplateVariableKey(rawKey)
    return key in map ? map[key] : match
  })
}

/**
 * Compatibility importer accepting either a Paper Humanizer export bundle
 * (`{ app: "paper-humanizer", schemaVersion, profiles }`) or a single `CorePromptProfile` JSON.
 */
export function importProfile(jsonText: string): CorePromptProfile {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw new Error(`模板 JSON 解析失败：${message}`)
  }

  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    (parsed as Record<string, unknown>).app === PROMPT_EXPORT_APP
  ) {
    const result = validatePromptExportPayload(parsed)
    if (!result.valid) {
      throw new Error(`模板包校验失败：${result.errors.join('；')}`)
    }
    return toCorePromptProfile(result.data.profiles[0])
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('无效的提示词模板 JSON。')
  }
  const record = parsed as Record<string, unknown>
  if (!isNonEmptyString(record.name) || !isNonEmptyString(record.global)) {
    throw new Error('提示词模板缺少有效的 name 或 global 字段。')
  }
  if (
    !record.sections ||
    typeof record.sections !== 'object' ||
    Array.isArray(record.sections)
  ) {
    throw new Error('提示词模板缺少有效的 sections 配置。')
  }
  const secRecord = record.sections as Record<string, unknown>
  const validatedSections = {} as Record<CoreSection, string>
  for (const sec of CORE_SECTIONS) {
    if (!isNonEmptyString(secRecord[sec])) {
      throw new Error(`提示词模板缺少章节规则：${sec}`)
    }
    validatedSections[sec] = (secRecord[sec] as string).trim()
  }

  return {
    name: (record.name as string).trim(),
    global: (record.global as string).trim(),
    sections: validatedSections,
  }
}
