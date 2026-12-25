import {
  chosen,
  sections,
  type Section,
  type Block,
  type PromptProfile,
  type Settings,
  type RewriteTask,
} from '../types'
import {
  BUILTIN_PROMPT_PROFILES,
  QUICK_TWEAK_INSTRUCTIONS,
  TEMPLATE_TOKEN_PATTERN,
  render,
  resolveTemplateVariableKey,
  type QuickTweakLabel,
} from '../../prompts'
import { complete, extract } from './gateway'
import { resolveRouteConfig } from './reasoning'
import { mask } from '../mask'
import { count, compare } from '../length-guard'

export function isQuickTweakLabel(label: string): label is QuickTweakLabel {
  return Object.prototype.hasOwnProperty.call(QUICK_TWEAK_INSTRUCTIONS, label)
}

export function bannedWordsForProfile(profile: PromptProfile): string {
  const builtin = BUILTIN_PROMPT_PROFILES.find((item) => item.name === profile.name)
  if (!builtin) return ''
  return builtin.defaultBannedWords.join(builtin.language === 'en' ? ', ' : '、')
}

export function resolvePrevParagraph(
  blocks: readonly Block[] | undefined,
  blockId: string,
): string {
  if (!blocks || !blocks.length) return ''
  const idx = blocks.findIndex((item) => item.blockId === blockId)
  if (idx <= 0) return ''
  const prev = blocks[idx - 1]
  if (!prev || prev.style.heading) return ''
  return chosen(prev).trim()
}

function expandQuickTweakInstruction(
  instruction: string,
  meta: {
    section: Section
    orig: number
    min: number
    max: number
    tolerance: number
    prevParagraph: string
    protectedTerms: string
    bannedWords: string
  },
): string {
  if (!isQuickTweakLabel(instruction)) return instruction
  const template = QUICK_TWEAK_INSTRUCTIONS[instruction]
  const vars: Record<string, string> = {
    section: meta.section,
    section_type: meta.section,
    target: String(meta.orig),
    orig_count: String(meta.orig),
    min_count: String(meta.min),
    max_count: String(meta.max),
    tolerance: String(meta.tolerance),
    prev_paragraph: meta.prevParagraph || '（无上一段，当前为该章节首段）',
    protected_terms:
      meta.protectedTerms || '（无额外指定专有名词，但仍须保留全部 [[...]] 占位符与既有学术术语）',
    banned_words: meta.bannedWords || '（未额外指定禁用词）',
  }
  return template.replace(TEMPLATE_TOKEN_PATTERN, (match, rawKey: string) => {
    const key = resolveTemplateVariableKey(rawKey)
    return key in vars ? vars[key] : match
  })
}

export function buildRewritePrompt(
  b: Block,
  instruction: string,
  s: Pick<Settings, 'prompt' | 'terms' | 'tolerance'>,
  blocks?: readonly Block[],
): string {
  const original = mask(b.original, s.terms)
  const source = instruction === '改写' ? b.original : chosen(b)
  const target = count(original.masked)
  const tol = Math.max(1, Math.min(50, s.tolerance))
  const min = Math.max(1, Math.round(target * (1 - tol / 100)))
  const max = Math.max(min, Math.round(target * (1 + tol / 100)))
  const prevParagraph = resolvePrevParagraph(blocks, b.blockId)
  const bannedWords = bannedWordsForProfile(s.prompt)
  const normalizedTerms = [...new Set(s.terms.map((t) => t.trim()).filter(Boolean))].join('、')
  const expandedInstruction = expandQuickTweakInstruction(instruction, {
    section: b.section,
    orig: target,
    min,
    max,
    tolerance: tol,
    prevParagraph,
    protectedTerms: normalizedTerms,
    bannedWords,
  })
  return render(s.prompt, {
    text: mask(source, s.terms).masked,
    target: String(target),
    section: b.section,
    instruction: expandedInstruction,
    tolerance: String(s.tolerance),
    prev_paragraph: prevParagraph,
    protected_terms: s.terms,
    banned_words: bannedWords,
  })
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

export async function rewrite(
  b: Block,
  task: RewriteTask,
  s: Settings,
  signal: AbortSignal,
  progress: (size: number) => void,
  blocks?: readonly Block[],
) {
  const original = mask(b.original, s.terms)
  const source = task.instruction === '改写' ? b.original : chosen(b)
  original.validate(source)
  const target = count(original.masked)
  if (!target) throw Error('此段仅含保护内容，请锁定该段。')
  let prompt = buildRewritePrompt(b, task.instruction, s, blocks)
  const route = resolveRouteConfig(s, 'rewrite')
  let size = 0,
    thought = ''
  for (let i = 0; ; i++) {
    const reply = await complete(route, prompt, s.proxy, signal, (chunk) => {
      size += chunk.length
      progress(size)
    })
    const masked = extract(reply.text)
    const text = original.restore(masked)
    thought += reply.thought + '\n'
    const stats = compare(target, count(masked), s.tolerance)
    if (!stats.excess || i === 1) return { text, thought: thought.trim() }
    prompt +=
      '\n上一版：' +
      masked +
      '\n上一版计 ' +
      stats.after +
      ' 字。请优先精准' +
      (stats.delta > 0 ? '压缩' : '扩写') +
      '至 ' +
      target +
      ' 字左右（不计占位符），保持所有占位符与输出标签不变。'
  }
}

export async function classify(blocks: Block[], s: Settings, signal: AbortSignal) {
  const out = new Map<string, Section>()
  let context = '其他'
  for (let i = 0; i < blocks.length; i += 40) {
    const chunk = blocks.slice(i, i + 40)
    const prompt =
      '识别论文段落章节类型，上文为' +
      context +
      '。逐段从 ' +
      sections.join('、') +
      ' 中选择，返回 JSON 对象，键是段落 ID，值是类型。只输出 JSON。以下为数据：\n' +
      JSON.stringify(chunk.map((b) => [b.blockId, mask(b.original, s.terms).masked.slice(0, 160)]))
    const { text } = await complete(resolveRouteConfig(s, 'structure'), prompt, s.proxy, signal)
    const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
    for (const b of chunk) {
      if (!sections.includes(data[b.blockId])) throw Error('模型未返回有效的完整分类，请重试。')
      context = data[b.blockId]
      out.set(b.blockId, data[b.blockId])
    }
  }
  return out
}
