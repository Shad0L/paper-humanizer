import { count } from '../length-guard'
import type { Block, HeadingLevel, Strategy } from '../types'

type Row = Pick<Block, 'original' | 'style'>

export const keywordLine = /^[【[(（]?\s*(?:关\s*键\s*[词字]|key\s*words?)\s*(?:[】\])）：:]|\s|$)/i
export const inlineAbstract = /^(?:(?:中文)?摘\s*要|内容提要|abstract)\s*[：:]\s*\S/i
export const referenceEntry =
  /^(?:\[\s*\d+\s*\]|［\d+］|【\d+】)\s*\S|^\d+[.)、]\s*.+(?:\b(?:19|20)\d{2}\b|\[[JMDCR]\])/i
const coverField =
  /^(?:姓名|学号|作者|院系(?:专业)?|学院|专业|班级|年级|课程(?:名称)?|任课教师|指导教师|导师|日期|提交日期|完成日期|学校|单位|论文题目|题目)[：:]|^(?:[\d〇零一二三四五六七八九]{4}年(?:[\d一二三四五六七八九十]{1,3}月(?:[\d一二三四五六七八九十]{1,3}日)?)?|\d{4}[-./]\d{1,2}(?:[-./]\d{1,2})?)$/
export function isCover(text: string) {
  return coverField.test(text.replace(/\s/g, ''))
}

const prefix =
  /^(第[一二三四五六七八九十百零〇\d]+(?:章|节|部分)|[（(][一二三四五六七八九十百\d]+[）)]|[一二三四五六七八九十百]+、|[0-9]\d?(?:\.\d+)+(?!\d)|[0-9]\d?(?=[.、\s]))[.、\s]*/
export function headingParts(text: string) {
  const match = prefix.exec(text)
  if (!match) return { title: text }
  const n = match[1]
  const level: HeadingLevel = /[（(节]/.test(n)
    ? 2
    : n.includes('.')
      ? n.split('.').length > 2
        ? 3
        : 2
      : 1
  return { title: text.slice(match[0].length), level }
}

// Prefer unformatted prose. A small document may contain more large cover lines than paragraphs.
export function bodyFontSize(rows: readonly Row[]) {
  const counts = new Map<number, number>()
  for (const { original, style } of rows) {
    const t = original.trim()
    if (
      !style.fontSize ||
      style.heading ||
      style.jc === 'center' ||
      (style.boldRatio ?? 0) >= 0.85 ||
      isCover(t) ||
      referenceEntry.test(t) ||
      headingParts(t).level
    )
      continue
    const pt = Math.round(style.fontSize * 2) / 2
    counts.set(pt, (counts.get(pt) ?? 0) + 1)
  }
  return [...counts].sort(([a, x], [b, y]) => y - x || a - b)[0]?.[0] ?? 12
}

export function headingLevel(
  { original, style }: Row,
  body: number,
  academic: boolean,
  inReferences = false,
  largest = 0,
): HeadingLevel | undefined {
  const t = original.trim()
  if (
    !t ||
    isCover(t) ||
    referenceEntry.test(t) ||
    keywordLine.test(t) ||
    inlineAbstract.test(t) ||
    style.readonlyReason ||
    /^(?:图|表|figure|table)\s*\d/i.test(t)
  )
    return
  const numbered = headingParts(t).level
  const size = style.fontSize ?? body
  const large = size >= body * 1.25
  const explicit = style.heading
  let score = explicit ? 17 : 0
  if ((numbered || academic) && !(inReferences && /^\d/.test(t))) score += 5
  if (large) score += 5
  else if (size >= body * 1.1) score += 3
  if ((style.boldRatio ?? 0) >= 0.9) score += 2
  if (style.jc === 'center') score += 2
  if ((style.spacing?.before ?? 0) >= 200) score += 1
  if (t.length > 50) score -= 16
  if (/[。！？!?.]$/.test(t) || (t.match(/[，,]/g)?.length ?? 0) >= 3) score -= 12
  if (score < 5) return
  if (explicit) return explicit >= 3 ? 3 : explicit === 2 ? 2 : 1
  return numbered ?? (academic || (large && size >= largest - 0.5) ? 1 : 2)
}

// The same limits apply to the local pass and to model-proposed sections.
export function abstractGuard() {
  let paragraphs = 0,
    chars = 0,
    finished = false
  return (section: Strategy, text: string, heading: boolean): Strategy => {
    if (section !== 'abstract') return section
    if (heading || inlineAbstract.test(text)) {
      paragraphs = chars = 0
      finished = false
    }
    if (heading) return section
    if (finished) return 'other'
    if (keywordLine.test(text)) {
      finished = true
      return section
    }
    chars += count(text)
    if (
      paragraphs >= 2 ||
      (paragraphs > 0 && (chars > 800 || (text.length <= 40 && !/[。！？!?.]$/.test(text))))
    )
      return 'other'
    paragraphs++
    finished = /(?:关\s*键\s*[词字]|key\s*words?)\s*[：:]/i.test(text)
    return section
  }
}
