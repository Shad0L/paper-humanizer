import {
  strategyFor,
  type Block,
  type DocumentAST,
  type Section,
  type Source,
  type Strategy,
} from '../types'
import {
  abstractGuard,
  bodyFontSize,
  headingLevel,
  headingParts,
  inlineAbstract,
  isCover,
  keywordLine,
  referenceEntry,
} from './visual'
import { inspect, openWord } from './word'
import { mask } from '../mask'

type Row = { original: string; style?: Block['style']; index?: number }

const labels: [RegExp, Section][] = [
  [/^(?:(?:中文)?摘要|内容提要|abstract(?:\b|$))/i, '摘要'],
  [/^(?:绪论|前言|引言|导言|导论|研究背景|背景|问题的提出|缘起|introduction(?:\b|$))/i, '引言'],
  [
    /^(?:文献综述|文献回顾|相关研究|研究现状|相关工作|理论基础|理论框架|literature\s+review(?:\b|$)|related\s+work(?:\b|$))/i,
    '文献综述',
  ],
  [
    /^(?:研究设计|研究方法|材料与方法|实验方法|方法论|方法|materials\s+and\s+methods(?:\b|$)|methodology(?:\b|$)|methods?(?:\b|$))/i,
    '方法',
  ],
  [
    /^(?:结论与展望|结论与建议|总结与展望|讨论与结语|讨论与结论|研究结论|结论|总结|结语|小结|conclusions?(?:\b|$))/i,
    '结论',
  ],
  [
    /^(?:实验结果|研究结果|实证结果|结果与分析|结果与讨论|实证分析|结果|讨论|results?\s+and\s+discussion(?:\b|$)|results?(?:\b|$)|discussion(?:\b|$))/i,
    '结果与讨论',
  ],
  [/^(?:参考文献|参考书目|references?(?:\b|$)|bibliography(?:\b|$))/i, '参考文献'],
]

export function localStructure(rows: Pick<Block, 'original' | 'style'>[]) {
  const body = bodyFontSize(rows)
  let section: Strategy = 'other'
  const parents: Strategy[] = []
  const guard = abstractGuard()
  const largest = rows.reduce((max, row) => {
    const size = row.style.fontSize ?? 0
    return size > max && !row.style.heading && headingLevel(row, body, false) ? size : max
  }, 0)
  let front = true
  return rows.map(({ original, style }, i) => {
    const t = original.trim()
    const keyword = keywordLine.test(t)
    const inline = inlineAbstract.test(t)
    const reference = referenceEntry.test(t)
    const { title, level: numbered } = headingParts(t)
    const clean = title.replace(/[：:]$/, '').replace(/^摘\s+要$/, '摘要')
    const label = labels.find(([re]) => re.test(clean))?.[1]
    const academic = !!label && clean.length <= 30 && !/[。！？：:，,.]/.test(clean)
    const cover =
      isCover(t) ||
      (front &&
        !academic &&
        !numbered &&
        !inline &&
        !keyword &&
        (/^(?:title|subtitle|主?标题|副标题)$/i.test(style.name ?? '') ||
          (i < 3 &&
            t.length <= 60 &&
            !/[。！？!?]$/.test(t) &&
            rows.slice(i + 1, i + 8).some((r) => isCover(r.original.trim())))))
    const level = cover
      ? undefined
      : headingLevel({ original, style }, body, academic, section === 'references', largest)
    if (!cover) front = false

    if (inline) {
      section = 'abstract'
    } else if (level) {
      parents.length = level
      const parent = parents.slice(1, level).findLast(Boolean)
      section = label ? strategyFor(label) : parent && parent !== 'abstract' ? parent : 'other'
      parents[level] = section
    } else if ((cover || reference) && section === 'abstract') section = 'other'
    section = guard(section, t, !!level)
    const strategy: Strategy = cover ? 'other' : reference ? 'references' : section
    const locked = !!(
      cover ||
      keyword ||
      level ||
      style.readonlyReason ||
      strategy === 'references' ||
      /^(?:图\s*\d|表\s*\d)/i.test(t) ||
      !mask(original)
        .masked.replace(/\[\[[^\]]+\]\]/g, '')
        .trim()
    )
    return { isHeading: !!level, headingLevel: level, section: strategy, locked, selected: !locked }
  })
}

function documentFrom(rows: Row[], source: Source, name: string): DocumentAST {
  const active = rows
    .map(({ original, style = {}, index }, i) => ({ original, style, blockId: 'p' + (index ?? i) }))
    .filter((row) => row.original.trim())
  if (!active.length)
    throw Error(source === 'pdf' ? '未找到 PDF 文本层，扫描件请先进行 OCR。' : '没有可读的正文段落。')
  const structure = localStructure(active)
  const blocks = active.map((row, i) => ({ ...row, ...structure[i], versions: [], active: -1 }))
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
  const { paragraphs, styles } = await openWord(data)
  return documentFrom(
    paragraphs.map((p, index) => {
      const { original, style } = inspect(p, styles)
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
      const pdfPage = await reader.getPage(page)
      const content = await pdfPage.getTextContent()
      // Embedded fonts often have opaque g_d… IDs. Resolve their real names when available.
      if (content.items.some((item) => 'str' in item && /^g_d/.test(item.fontName))) {
        await pdfPage.getOperatorList?.().catch(() => undefined)
      }
      let total = 0,
        bold = 0,
        size = 0
      let line = '',
        y = 0
      const flush = () => {
        if (line.trim())
          rows.push({
            original: line.trim(),
            style: {
              page,
              fontSize: total ? Math.round((size / total) * 10) / 10 : undefined,
              boldRatio: total ? bold / total : 0,
            },
          })
        total = bold = size = 0
        line = ''
      }
      for (const item of content.items) {
        if (!('str' in item)) continue
        if (Math.abs(y - item.transform[5]) > Math.max(3, item.height * 0.65)) flush()
        y = item.transform[5]
        line += item.str
        const length = item.str.trim().length
        const font = pdfPage.commonObjs?.has(item.fontName)
          ? pdfPage.commonObjs.get(item.fontName)
          : undefined
        const names = [item.fontName, content.styles?.[item.fontName]?.fontFamily, font?.name].join(' ')
        size += length * (item.height || Math.hypot(item.transform[2], item.transform[3]))
        total += length
        if (font?.bold || font?.black || /bold|hei|黑体/i.test(names)) bold += length
        if (item.hasEOL) flush()
      }
      flush()
      pdfPage.cleanup?.()
    }
  } finally {
    await reader.destroy()
  }
  return { doc: documentFrom(rows, 'pdf', file.name) }
}
