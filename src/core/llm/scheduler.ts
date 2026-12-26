import {
  chosen,
  promptKeys,
  type Block,
  type PromptProfile,
  type Settings,
  type RewriteTask,
} from '../types'
import {
  BUILTIN_PROMPT_PROFILES,
  QUICK_TWEAK_INSTRUCTIONS,
  TEMPLATE_TOKEN_PATTERN,
  REPAIR_PROMPTS,
  SECOND_PASS_AUDIT_PROMPT,
  renderPromptTemplate,
  type PromptTemplateVariables,
  resolveTemplateVariableKey,
  type QuickTweakLabel,
} from '../../prompts'
import { applyStructure, structurePrompt } from './skeleton'
import { complete, extract } from './gateway'
import { resolveRouteConfig } from './reasoning'
import { mask, NodeSubjectError } from '../mask'
import { count, compare, clampTolerance } from '../length-guard'

export function isQuickTweakLabel(label: string): label is QuickTweakLabel {
  return Object.prototype.hasOwnProperty.call(QUICK_TWEAK_INSTRUCTIONS, label)
}

function builtinFor(profile: PromptProfile) {
  return BUILTIN_PROMPT_PROFILES.find((item) => item.name === profile.name)
}

export function bannedWordsForProfile(profile: PromptProfile): string {
  const builtin = builtinFor(profile)
  if (!builtin) return ''
  return builtin.defaultBannedWords.join(builtin.language === 'en' ? ', ' : '、')
}

export function resolvePrevParagraph(blocks: readonly Block[] | undefined, blockId: string): string {
  if (!blocks || !blocks.length) return ''
  const idx = blocks.findIndex((item) => item.blockId === blockId)
  if (idx <= 0) return ''
  const prev = blocks[idx - 1]
  if (!prev || prev.isHeading) return ''
  return chosen(prev).trim()
}

// Normalize legacy profile keys before interpolation. Never scan inserted paper text again.
function renderTemplate(template: string, vars: PromptTemplateVariables, tolerance: number) {
  const aliases: Record<string, string> = {
    section: '{{section_type}}',
    text: '{{original_text}}',
    target: '{{orig_count}}',
    instruction: '{{custom_instruction}}',
    tolerance: String(tolerance),
  }
  const normalized = template.replace(TEMPLATE_TOKEN_PATTERN, (token, rawKey: string) => {
    const key = resolveTemplateVariableKey(rawKey)
    return Object.hasOwn(aliases, key) ? aliases[key] : token
  })
  return renderPromptTemplate(normalized, vars)
}

type RewriteSettings = Pick<Settings, 'prompt' | 'terms' | 'tolerance'>

const abstractLabel = /^(?:摘\s*要|Abstract)\s*[：:]\s*/i

function placeholderGuide(input: ReturnType<typeof mask>) {
  const entries = input.entries.filter(({ type }) => type !== 'TERM')
  if (entries.length < 2 && !entries.some(({ type }) => type === 'NODE')) return ''
  const pairs = entries.map(
    ({ token, type, value }) =>
      token +
      '=' +
      (type === 'NODE' ? 'Word脚注/内嵌对象(严禁作主语且保持原序)' : JSON.stringify(value)),
  )
  return '【只读对照】仅供核对语义归属，正文仍须原样输出 [[...]] 占位符：' + pairs.join(', ') + '\n'
}

function prepareRewrite(b: Block, instruction: string, s: RewriteSettings, blocks?: readonly Block[]) {
  const original = mask(b.original, s.terms)
  const source = instruction === '改写' ? b.original : chosen(b)
  const prefix = b.original.match(abstractLabel)?.[0] ?? source.match(abstractLabel)?.[0] ?? ''
  const body = prefix ? mask(b.original.replace(abstractLabel, ''), s.terms) : original
  // An adopted draft may already have reordered the protected values.
  const input = source === b.original ? body : mask(source.replace(abstractLabel, ''), s.terms)
  const target = count(body.masked)
  const tolerance = clampTolerance(s.tolerance)
  const margin = Math.floor((target * tolerance) / 100)
  const section = promptKeys[b.section]
  const vars: PromptTemplateVariables = {
    section_type: section,
    orig_count: target,
    min_count: Math.max(1, target - margin),
    max_count: target + margin,
    prev_paragraph: resolvePrevParagraph(blocks, b.blockId),
    protected_terms: s.terms,
    banned_words: bannedWordsForProfile(s.prompt),
    original_text: input.masked,
    target_text: input.masked,
    custom_instruction: instruction,
  }
  const render = (template: string, extra?: PromptTemplateVariables) =>
    renderTemplate(template, { ...vars, ...extra }, tolerance)
  if (isQuickTweakLabel(instruction))
    vars.custom_instruction = render(QUICK_TWEAK_INSTRUCTIONS[instruction])

  const system = render(s.prompt.global)
  // Append literal values after interpolation, including any template-like text inside formulas.
  const user =
    render(s.prompt.sections[section] + '\n\n【执行指令】{{微调要求}}') +
    '\n' +
    placeholderGuide(input) +
    '【待处理正文】\n' +
    input.masked
  return { system, user, render, original, input, source, target, prefix }
}

export function buildRewriteMessages(
  b: Block,
  instruction: string,
  s: RewriteSettings,
  blocks?: readonly Block[],
) {
  const { system, user } = prepareRewrite(b, instruction, s, blocks)
  return { system, user }
}

// Keep the text preview compatible with the settings panel.
export function buildRewritePrompt(...args: Parameters<typeof buildRewriteMessages>): string {
  const { system, user } = buildRewriteMessages(...args)
  return system + '\n\n' + user
}

export async function schedule<T>(
  jobs: T[],
  limit: number,
  signal: AbortSignal,
  work: (job: T) => Promise<void>,
) {
  let cursor = 0
  async function run() {
    while (cursor < jobs.length && !signal.aborted) await work(jobs[cursor++])
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, jobs.length, 8)) }, run))
}

function bigrams(text: string) {
  const pairs = new Set<string>()
  let previous = ''
  for (const char of text) {
    if (previous) pairs.add(previous + char)
    previous = char
  }
  if (pairs.size === 0) pairs.add(text)
  return pairs
}

function dice(original: Set<string>, text: string) {
  const pairs = bigrams(text)
  let shared = 0
  for (const pair of pairs) if (original.has(pair)) shared++
  return (2 * shared) / (original.size + pairs.size)
}

function auditRegressed(original: string, draft: string, audited: string, profile: PromptProfile) {
  const words = builtinFor(profile)?.defaultBannedWords ?? []
  let draftHits = 0
  for (const word of words) {
    // Match English phrases as whole words, e.g. "underscore" must not match "underscored".
    const phrase = /^[a-z -]+$/i.test(word) ? new RegExp('\\b' + word + '\\b', 'gi') : word
    const hits = draft.split(phrase).length - 1
    if (audited.split(phrase).length - 1 > hits) return true
    draftHits += hits
  }
  if (draftHits) return false
  const pairs = bigrams(original)
  return dice(pairs, audited) - dice(pairs, draft) >= 0.08 - Number.EPSILON
}

export async function rewrite(
  b: Block,
  task: RewriteTask,
  s: Settings,
  signal: AbortSignal,
  progress: (size: number) => void,
  blocks?: readonly Block[],
) {
  const { system, user, render, original, input, source, target, prefix } = prepareRewrite(
    b,
    task.instruction,
    s,
    blocks,
  )
  original.validate(source)
  if (!target) throw Error('此段仅含保护内容，请锁定该段。')
  const route = resolveRouteConfig(s, 'rewrite')
  let size = 0
  const thoughts: string[] = []
  function onDelta(chunk: string) {
    size += chunk.length
    progress(size)
  }
  async function runPass(user: string, retries?: number) {
    const reply = await complete(route, { system, user }, s.proxy, signal, onDelta, retries)
    signal.throwIfAborted()
    const output = extract(reply.text)
    const masked = prefix ? output.replace(abstractLabel, '') : output
    const text = prefix + input.restore(masked)
    if (prefix) original.validate(text)
    if (reply.thought) thoughts.push(reply.thought)
    return { masked, text, stats: compare(target, count(masked), s.tolerance) }
  }

  let retriedNode = false
  async function runDraft(prompt: string) {
    try {
      return await runPass(prompt)
    } catch (error) {
      if (!(error instanceof NodeSubjectError) || retriedNode) throw error
      signal.throwIfAborted()
      retriedNode = true
      return runPass('【纠错】' + error.message + '\n' + prompt, 0)
    }
  }
  let draft = await runDraft(user)
  function followUp(template: string) {
    return render(template, { draft_text: draft.masked, current_count: draft.stats.after })
  }
  if (draft.stats.excess) {
    const template =
      draft.stats.delta > 0 ? REPAIR_PROMPTS.compressToRange : REPAIR_PROMPTS.expandToRange
    draft = await runDraft(followUp(template))
  }
  if (s.secondPassAudit !== false) {
    try {
      const audited = await runPass(followUp(SECOND_PASS_AUDIT_PROMPT), 0)
      const lengthOK =
        !audited.stats.excess || Math.abs(audited.stats.delta) <= Math.abs(draft.stats.delta)
      if (lengthOK && !auditRegressed(b.original, draft.text, audited.text, s.prompt)) draft = audited
    } catch {
      // Keep the validated draft on audit failure, but never swallow a pause or cancellation.
      signal.throwIfAborted()
    }
  }
  return { text: draft.text, thought: thoughts.join('\n').trim() }
}

export async function classify(blocks: Block[], s: Settings, signal: AbortSignal) {
  const { text } = await complete(
    { ...resolveRouteConfig(s, 'structure'), temperature: 0.1 },
    structurePrompt(blocks, s.terms),
    s.proxy,
    signal,
    undefined,
    0,
  )
  return applyStructure(blocks, text)
}
