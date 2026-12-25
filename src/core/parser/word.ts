import JSZip from 'jszip'
export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
export const path = 'word/document.xml'
export const stylesPath = 'word/styles.xml'

export interface StyleInfo {
  name?: string
  outlineLvl?: number
  basedOn?: string
}

function getWAttr(el: Element | undefined, name: string): string | undefined {
  if (!el) return undefined
  const val = el.getAttributeNS(W, name) ?? el.getAttribute('w:' + name)
  return val === null ? undefined : val
}

function directChild(el: Element, localName: string): Element | undefined {
  return Array.from(el.children).find((c) => c.namespaceURI === W && c.localName === localName)
}

function clampHeading(level: number): 1 | 2 | 3 {
  if (level <= 1) return 1
  if (level === 2) return 2
  return 3
}

function matchHeadingName(name?: string): 1 | 2 | 3 | undefined {
  const m = name?.trim().match(/^(?:heading|标题)\s*([1-6])/i)
  return m ? clampHeading(Number(m[1])) : undefined
}

export function parseStyles(raw?: string): Map<string, StyleInfo> {
  const styles = new Map<string, StyleInfo>()
  if (!raw || /<!DOCTYPE/i.test(raw)) return styles
  const xml = new DOMParser().parseFromString(raw, 'application/xml')
  if (xml.querySelector('parsererror')) return styles

  const rawEntries = new Map<string, { name?: string; basedOn?: string; rawOutlineLvl?: number }>()
  for (const el of Array.from(xml.getElementsByTagNameNS(W, 'style'))) {
    const id = getWAttr(el, 'styleId')
    if (!id) continue
    const name = getWAttr(el.getElementsByTagNameNS(W, 'name')[0], 'val')
    const basedOn = getWAttr(el.getElementsByTagNameNS(W, 'basedOn')[0], 'val')
    const pPr = directChild(el, 'pPr')
    const rawLvl = getWAttr(pPr?.getElementsByTagNameNS(W, 'outlineLvl')[0], 'val')
    const rawOutlineLvl =
      rawLvl !== undefined && /^\d+$/.test(rawLvl) ? Number(rawLvl) : undefined
    rawEntries.set(id, { name, basedOn, rawOutlineLvl })
  }

  function resolveOutlineLvl(id: string): number | undefined {
    const visited = new Set<string>()
    let cur: string | undefined = id
    while (cur && !visited.has(cur)) {
      visited.add(cur)
      const entry = rawEntries.get(cur)
      if (!entry) break
      if (entry.rawOutlineLvl !== undefined) {
        return entry.rawOutlineLvl <= 5 ? entry.rawOutlineLvl : undefined
      }
      cur = entry.basedOn
    }
    return undefined
  }

  for (const [id, entry] of rawEntries) {
    styles.set(id, {
      name: entry.name,
      basedOn: entry.basedOn,
      outlineLvl: resolveOutlineLvl(id),
    })
  }
  return styles
}

export async function openWord(data: ArrayBuffer) {
  const zip = await JSZip.loadAsync(data)
  const raw = await zip.file(path)?.async('string')
  if (!raw || /<!DOCTYPE/i.test(raw)) throw Error('无效的 DOCX 文件')
  const xml = new DOMParser().parseFromString(raw, 'application/xml')
  const paragraphs = Array.from(xml.getElementsByTagNameNS(W, 'p'))
  if (xml.querySelector('parsererror') || !paragraphs.length) throw Error('无法解析 Word 正文 XML')
  const stylesRaw = await zip.file(stylesPath)?.async('string')
  const styles = parseStyles(stylesRaw)
  return { zip, xml, paragraphs, styles }
}

function resolveHeadingFromStyle(
  styleId: string,
  styles?: Map<string, StyleInfo>,
): 1 | 2 | 3 | undefined {
  if (!styleId) return undefined
  const info = styles?.get(styleId)
  if (!info) return matchHeadingName(styleId)
  const direct =
    matchHeadingName(info.name) ??
    (info.outlineLvl !== undefined ? clampHeading(info.outlineLvl + 1) : undefined)
  if (direct) return direct

  const visited = new Set<string>([styleId])
  let cur = info.basedOn
  while (cur && !visited.has(cur)) {
    visited.add(cur)
    const ancestor = styles?.get(cur)
    if (!ancestor) break
    const fromName = matchHeadingName(ancestor.name)
    if (fromName) return fromName
    cur = ancestor.basedOn
  }
  return undefined
}

export function inspect(p: Element, styles?: Map<string, StyleInfo>) {
  const pPr = directChild(p, 'pPr')
  const styleId = getWAttr(pPr?.getElementsByTagNameNS(W, 'pStyle')[0], 'val') ?? ''
  const rawPOutline = getWAttr(pPr?.getElementsByTagNameNS(W, 'outlineLvl')[0], 'val')
  const pOutlineLvl =
    rawPOutline !== undefined && /^\d+$/.test(rawPOutline) ? Number(rawPOutline) : undefined

  const styleInfo = styleId ? styles?.get(styleId) : undefined
  const heading =
    pOutlineLvl !== undefined
      ? pOutlineLvl <= 5
        ? clampHeading(pOutlineLvl + 1)
        : undefined
      : resolveHeadingFromStyle(styleId, styles)

  let readonlyReason: string | undefined
  let original = ''
  const groups: { nodes: Element[]; marker: string; anchor?: Element }[] = [{ nodes: [], marker: '' }]
  function anchor(type: string, element: Element) {
    const marker = '[[' + type + '_' + groups.length + ']]'
    original += marker
    groups.push({ nodes: [], marker, anchor: element })
  }
  function visit(el: Element) {
    const n = el.localName
    if (el.namespaceURI === M) {
      anchor('OMML', el)
      return
    }
    if (el.namespaceURI !== W) {
      readonlyReason = '包含扩展对象'
      return
    }
    if (
      [
        'pPr',
        'rPr',
        'bookmarkStart',
        'bookmarkEnd',
        'proofErr',
        'commentRangeStart',
        'commentRangeEnd',
      ].includes(n)
    )
      return
    if (
      [
        'drawing',
        'pict',
        'object',
        'tab',
        'br',
        'cr',
        'footnoteReference',
        'endnoteReference',
        'sym',
        'commentReference',
      ].includes(n)
    ) {
      anchor('OBJECT', el)
      return
    }
    if (n === 't') {
      groups.at(-1)!.nodes.push(el)
      original += el.textContent ?? ''
      return
    }
    if (n === 'del' || n === 'moveFrom') {
      readonlyReason = '已有修订'
      return
    }
    if (!['p', 'r', 'hyperlink'].includes(n)) readonlyReason = '包含域、修订或复杂控件'
    for (const child of el.children) visit(child)
  }
  visit(p)
  if (!groups.some((g) => g.nodes.length)) readonlyReason = '仅含对象'
  for (let a = p.parentElement; a; a = a.parentElement)
    if (['txbxContent', 'sdt', 'ins', 'del', 'moveTo', 'moveFrom'].includes(a.localName))
      readonlyReason = '嵌套文本或修订'
  return {
    original,
    groups,
    style: {
      name: styleInfo?.name || styleId,
      heading,
      readonlyReason,
    },
  }
}
