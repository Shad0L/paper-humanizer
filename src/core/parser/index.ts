import type { Block, DocumentAST, Section, Source } from '../types'
import { inspect, openWord } from './word'
import { mask } from '../mask'
type Row = { original: string; style?: Block['style']; index?: number }
const labels: [RegExp, Section][] = [
  [/^(?:摘要|abstract)/i, '摘要'],
  [/^(?:绪论|前言|引言|introduction)/i, '引言'],
  [/^(?:文献综述|研究现状|相关工作|literature review|related work)/i, '文献综述'],
  [/^(?:研究设计|研究方法|材料与方法|方法|methods?|methodology|materials and methods)/i, '方法'],
  [/^(?:实验结果|研究结果|结果|讨论|results?|discussion)/i, '结果与讨论'],
  [/^(?:结论|总结|结语|conclusions?)/i, '结论'],
  [/^(?:参考文献|references|bibliography)/i, '参考文献'],
]
function documentFrom(rows: Row[], source: Source, name: string): DocumentAST {
  let section: Section = '其他'
  const blocks: Block[] = []
  rows.forEach(({ original, style = {}, index }, i) => {
    if (!original.trim()) return
    const title = original
      .trim()
      .replace(/^(?:第[一二三四五六七八九十\d]+章|[一二三四五六七八九十\d]+[.、\s\d]*)\s*/, '')
    const match = labels.find(([re]) => re.test(title))
    if (
      !style.heading &&
      ((match && title.length < 31 && !/[。！？：:，,.]/.test(title)) || /^第.+章\s/.test(original))
    )
      style.heading = 1
    if (match && (style.heading || /^(摘要|abstract)[:：]/i.test(title))) section = match[1]
    const protectedOnly = !mask(original)
      .masked.replace(/\[\[[^\]]+\]\]/g, '')
      .trim()
    const locked = !!(
      protectedOnly ||
      style.heading ||
      style.readonlyReason ||
      section === '参考文献' ||
      /^(关键词|keywords|图\s*\d|表\s*\d)/i.test(original)
    )
    blocks.push({
      original,
      style,
      section,
      blockId: 'p' + (index ?? i),
      locked,
      selected: !locked,
      versions: [],
      active: -1,
    })
  })
  if (!blocks.length)
    throw Error(source === 'pdf' ? '未找到 PDF 文本层，扫描件请先进行 OCR。' : '没有可读的正文段落。')
  return { id: crypto.randomUUID(), name, source, blocks }
}
export function parseText(input: string, source: 'txt' | 'md' | 'paste' = 'paste', name = '粘贴文本') {
  const rows: Row[] = []
  let math = false,
    code = false
  for (const line of input.replace(/\r\n?/g, '\n').split('\n')) {
    if (math || code) rows.at(-1)!.original += '\n' + line
    else {
      const prefix = source === 'md' ? line.match(/^#{1,6}\s+/)?.[0] : undefined
      rows.push({
        original: line.slice(prefix?.length ?? 0),
        style: {
          prefix,
          heading: prefix?.trim().length,
          readonlyReason:
            source === 'md' && /^(\x60{3}|~~~|\|)/.test(line) ? 'Markdown 代码或表格' : undefined,
        },
      })
    }
    if (source === 'md' && !math && /^(\x60{3}|~~~)/.test(line)) code = !code
    if (
      !code &&
      (line.match(/\$\$|\\\[|\\\]|\\(?:begin|end)\{(?:equation\*?|align\*?|displaymath|math)\}/g)
        ?.length ?? 0) % 2
    )
      math = !math
  }
  return documentFrom(rows, source, name)
}
export async function parseDocx(data: ArrayBuffer, name: string) {
  const { paragraphs } = await openWord(data)
  return documentFrom(
    paragraphs.map((p, index) => {
      const { original, style } = inspect(p)
      return { original, style, index }
    }),
    'docx',
    name,
  )
}
export async function parseFile(file: File) {
  const source = file.name.split('.').pop()?.toLowerCase()
  if (source === 'md' || source === 'txt')
    return { doc: parseText(await file.text(), source, file.name) }
  const data = await file.arrayBuffer()
  if (source === 'docx') return { doc: await parseDocx(data, file.name), data }
  if (source !== 'pdf') throw Error('请选择 DOCX、PDF、Markdown 或 TXT 文件')
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const cMapUrl = new URL(import.meta.env.BASE_URL + 'cmaps/', document.baseURI).href
  const reader = await pdf.getDocument({ data, cMapUrl, cMapPacked: true }).promise
  const rows: Row[] = []
  try {
    for (let page = 1; page <= reader.numPages; page++) {
      const content = await (await reader.getPage(page)).getTextContent()
      let line = '',
        y = 0
      const flush = () => {
        if (line.trim()) rows.push({ original: line.trim(), style: { page } })
        line = ''
      }
      for (const item of content.items) {
        if (!('str' in item)) continue
        if (Math.abs(y - item.transform[5]) > Math.max(3, item.height * 0.65)) flush()
        y = item.transform[5]
        line += item.str
        if (item.hasEOL) flush()
      }
      flush()
    }
  } finally {
    await reader.destroy()
  }
  return { doc: documentFrom(rows, 'pdf', file.name) }
}
