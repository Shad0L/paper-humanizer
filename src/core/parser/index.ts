import type { Block, DocumentAST, Section, Source } from '../types'
import { inspect, openWord } from './word'
import { mask } from '../mask'
import { count } from '../length-guard'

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

const KEYWORD_LINE_RE = /^(?:关键词|关键字|Key[\s\u3000]*words?)[\s\u3000]*[：:\s]/i
const INLINE_ABSTRACT_RE = /^(?:(?:中文)?摘要|内容提要|abstract)[\s\u3000]*[：:]\s*\S/i
const STANDALONE_ABSTRACT_RE = /^(?:(?:中文)?摘要|内容提要|abstract)[\s\u3000]*[：:]?$/i
const COVER_FIELD_RE =
  /^(?:姓[\s\u3000]*名|学[\s\u3000]*号|作[\s\u3000]*者|院[\s\u3000]*系(?:[\s\u3000]*专业)?|学[\s\u3000]*院|专[\s\u3000]*业|班[\s\u3000]*级|年[\s\u3000]*级|课[\s\u3000]*程(?:名称)?|任课教师|指导教师|导[\s\u3000]*师|日[\s\u3000]*期|提交日期|完成日期|学[\s\u3000]*校|单[\s\u3000]*位|论文题目|题[\s\u3000]*目)[\s\u3000]*[：:]|^\d{4}[\s\u3000]*年[\s\u3000]*\d{1,2}[\s\u3000]*月(?:[\s\u3000]*\d{1,2}[\s\u3000]*日)?$/
const TITLE_STYLE_RE = /^(?:title|subtitle|主?标题|副标题)$/i

const ABSTRACT_MAX_PARAS = 2
const ABSTRACT_MAX_CHARS = 800

function stripHeadingPrefix(text: string): string {
  return text
    .trim()
    .replace(
      /^(?:第[一二三四五六七八九十\d]+[章节部分]|（[一二三四五六七八九十]+）|\([一二三四五六七八九十]+\)|[一二三四五六七八九十]+、|\d+(?:\.\d+)*[.、\s]*)\s*/,
      '',
    )
}

function matchSectionLabel(stripped: string): Section | undefined {
  return labels.find(([re]) => re.test(stripped))?.[1]
}

function isCoverFieldLine(trimmed: string): boolean {
  return trimmed.length <= 60 && COVER_FIELD_RE.test(trimmed)
}

function isShortStandaloneLine(trimmed: string, maxLen = 40): boolean {
  return trimmed.length > 0 && trimmed.length <= maxLen && !/[。！？!?]$/.test(trimmed)
}

function detectFallbackHeading(
  trimmed: string,
  inReferences: boolean,
  isCoverField: boolean,
): 1 | 2 | 3 | undefined {
  if (isCoverField || !isShortStandaloneLine(trimmed, 40)) return undefined
  if (/^第[一二三四五六七八九十\d]+[章部分]/.test(trimmed)) return 1
  if (/^第[一二三四五六七八九十\d]+节/.test(trimmed)) return 2
  if (/^[一二三四五六七八九十]+、/.test(trimmed)) return 1
  if (/^[（(][一二三四五六七八九十]+[）)]/.test(trimmed)) return 2
  if (!inReferences) {
    const numMatch = trimmed.match(/^([1-9]\d?(?:\.\d{1,2})*)\.?\s+\S/)
    if (numMatch) {
      const dots = (numMatch[1].match(/\./g) ?? []).length
      return dots === 0 ? 1 : dots === 1 ? 2 : 3
    }
  }
  return undefined
}

function findFrontMatterEnd(
  rows: Array<{ original: string; style: Block['style']; blockIndex: number }>,
): number {
  const isMetaOrAbstract = (row: { original: string; style: Block['style'] }) => {
    const t = row.original.trim()
    return (
      isCoverFieldLine(t) ||
      INLINE_ABSTRACT_RE.test(t) ||
      STANDALONE_ABSTRACT_RE.test(t) ||
      TITLE_STYLE_RE.test(row.style.name?.trim() ?? '')
    )
  }

  for (let i = 0; i < rows.length; i++) {
    const { original, style } = rows[i]
    const trimmed = original.trim()
    const isCover = isCoverFieldLine(trimmed)
    if (INLINE_ABSTRACT_RE.test(trimmed) || STANDALONE_ABSTRACT_RE.test(trimmed)) return i

    const stripped = stripHeadingPrefix(trimmed)
    const cleanStripped = stripped.replace(/[：:]$/, '')
    const matched = matchSectionLabel(stripped)
    if (matched && cleanStripped.length < 31 && !/[。！？：:，,.]/.test(cleanStripped)) return i

    const numberedHeading = detectFallbackHeading(trimmed, false, isCover)
    if (numberedHeading) return i

    const isTitleStyle = TITLE_STYLE_RE.test(style.name?.trim() ?? '')
    if (style.heading && !isTitleStyle && !isCover) {
      // Allow a document main/subtitle heading at the very top if followed by cover fields or abstract
      const looksLikeTopDocTitle =
        i <= 2 && rows.slice(i + 1, Math.min(rows.length, i + 8)).some(isMetaOrAbstract)
      if (!looksLikeTopDocTitle) return i
    }

    if (!isCover && !isTitleStyle && (trimmed.length > 60 || /[。！？!?]$/.test(trimmed))) {
      return i
    }
  }
  return -1
}

function documentFrom(rows: Row[], source: Source, name: string): DocumentAST {
  const activeRows = rows
    .map(({ original, style = {}, index }, i) => ({
      original,
      style: { ...style },
      blockIndex: index ?? i,
    }))
    .filter((r) => r.original.trim())

  const frontMatterEnd = findFrontMatterEnd(activeRows)

  let section: Section = '其他'
  let currentHeadingTitle: string | undefined
  let currentHeadingLevel: number | undefined
  let abstractParas = 0
  let abstractChars = 0

  const blocks: Block[] = []

  activeRows.forEach(({ original, style, blockIndex }, i) => {
    const trimmed = original.trim()
    const isCoverField = isCoverFieldLine(trimmed)
    const isTitleStyle = TITLE_STYLE_RE.test(style.name?.trim() ?? '')
    const inFrontMatter = frontMatterEnd > 0 && i < frontMatterEnd

    // Cover metadata & leading title/subtitle before abstract or first body heading
    if (inFrontMatter || (frontMatterEnd === -1 && isCoverField && blocks.every((b) => b.locked))) {
      const shouldLockFront =
        isCoverField ||
        isTitleStyle ||
        Boolean(style.heading) ||
        isShortStandaloneLine(trimmed, 60)
      if (shouldLockFront) {
        blocks.push({
          original,
          style,
          section: '其他',
          blockId: 'p' + blockIndex,
          locked: true,
          selected: false,
          versions: [],
          active: -1,
        })
        return
      }
    }

    const isKeywordLine = KEYWORD_LINE_RE.test(trimmed)
    const isInlineAbstract = INLINE_ABSTRACT_RE.test(trimmed)
    const isStandaloneAbstract = STANDALONE_ABSTRACT_RE.test(trimmed)

    const stripped = stripHeadingPrefix(trimmed)
    const cleanStripped = stripped.replace(/[：:]$/, '')
    const labelMatch = matchSectionLabel(stripped)

    if (!style.heading && !isKeywordLine && !isInlineAbstract) {
      if (isStandaloneAbstract) {
        style.heading = 1
      } else if (
        labelMatch &&
        cleanStripped.length < 31 &&
        !/[。！？：:，,.]/.test(cleanStripped)
      ) {
        style.heading = 1
      } else {
        const fallback = detectFallbackHeading(trimmed, section === '参考文献', isCoverField)
        if (fallback) style.heading = fallback
      }
    }

    const isHeading = Boolean(style.heading)
    let exitAbstractAfterThis = false

    if (isKeywordLine) {
      // Keep keywords line in current section (typically 摘要) & lock it, then hard-exit 摘要
      if (section === '摘要') exitAbstractAfterThis = true
    } else if (isInlineAbstract) {
      section = '摘要'
      currentHeadingTitle = undefined
      currentHeadingLevel = undefined
      abstractParas = 1
      abstractChars = count(trimmed)
    } else if (isHeading) {
      const level = style.heading!
      if (labelMatch) {
        section = labelMatch
        currentHeadingTitle = trimmed
        currentHeadingLevel = level
        if (section === '摘要') {
          abstractParas = 0
          abstractChars = 0
        }
      } else if (
        section === '摘要' ||
        level === 1 ||
        currentHeadingLevel === undefined ||
        level <= currentHeadingLevel
      ) {
        // Never allow an unmatched heading to inherit 摘要; start a new narrative chapter in 其他
        section = '其他'
        currentHeadingTitle = trimmed
        currentHeadingLevel = level
        abstractParas = 0
        abstractChars = 0
      }
      // Subheading (level > currentHeadingLevel) inside a non-abstract chapter keeps parent section & headingTitle
    } else if (section === '摘要') {
      // Abstract length safety valve when Keywords line is absent
      const obviousSwitch = abstractParas >= 1 && isShortStandaloneLine(trimmed, 40)
      if (abstractParas >= ABSTRACT_MAX_PARAS || abstractChars > ABSTRACT_MAX_CHARS || obviousSwitch) {
        section = '其他'
        currentHeadingTitle = undefined
        currentHeadingLevel = undefined
        abstractParas = 0
        abstractChars = 0
      } else {
        abstractParas += 1
        abstractChars += count(trimmed)
      }
    }

    if (currentHeadingTitle && section !== '摘要' && !isKeywordLine) {
      style.headingTitle = currentHeadingTitle
    }

    const protectedOnly = !mask(original)
      .masked.replace(/\[\[[^\]]+\]\]/g, '')
      .trim()
    const locked = !!(
      protectedOnly ||
      style.heading ||
      style.readonlyReason ||
      section === '参考文献' ||
      isKeywordLine ||
      /^(?:图\s*\d|表\s*\d)/i.test(trimmed)
    )

    blocks.push({
      original,
      style,
      section,
      blockId: 'p' + blockIndex,
      locked,
      selected: !locked,
      versions: [],
      active: -1,
    })

    if (exitAbstractAfterThis) {
      section = '其他'
      currentHeadingTitle = undefined
      currentHeadingLevel = undefined
      abstractParas = 0
      abstractChars = 0
    }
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
