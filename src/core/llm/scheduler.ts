import { chosen, sections, type Section, type Block, type Settings, type RewriteTask } from '../types'
import { render } from '../../prompts'
import { complete, extract } from './gateway'
import { resolveRouteConfig } from './reasoning'
import { mask } from '../mask'
import { count, compare } from '../length-guard'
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
) {
  const original = mask(b.original, s.terms)
  const source = task.instruction === '改写' ? b.original : chosen(b)
  original.validate(source)
  const target = count(original.masked)
  if (!target) throw Error('此段仅含保护内容，请锁定该段。')
  let prompt = render(s.prompt, {
    text: mask(source, s.terms).masked,
    target: String(target),
    section: b.section,
    instruction: task.instruction,
    tolerance: String(s.tolerance),
    protected_terms: s.terms,
  })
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
