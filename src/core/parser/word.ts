import JSZip from 'jszip'
export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
export const path = 'word/document.xml'
export const stylesPath = 'word/styles.xml'

export interface StyleInfo {
  fontSize?: number
  bold?: boolean
  jc?: string
  before?: number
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
  const m = name?.trim().match(/^(?:heading|标题)\s*([1-9])/i)
  return m ? clampHeading(Number(m[1])) : undefined
}

function formatting(pPr?: Element, rPr?: Element) {
  const sz = Number(getWAttr(rPr && directChild(rPr, 'sz'), 'val'))
  const b = rPr && directChild(rPr, 'b')
  const before = Number(getWAttr(pPr && directChild(pPr, 'spacing'), 'before'))
  return {
    fontSize: sz > 0 ? sz / 2 : undefined,
    bold: b ? !/^(?:0|false|off)$/i.test(getWAttr(b, 'val') ?? '') : undefined,
    jc: getWAttr(pPr && directChild(pPr, 'jc'), 'val'),
    before: Number.isFinite(before) ? before : undefined,
  }
}

export function parseStyles(raw?: string): Map<string, StyleInfo> {
  const styles = new Map<string, StyleInfo>()
  if (!raw || /<!DOCTYPE/i.test(raw)) return styles
  const xml = new DOMParser().parseFromString(raw, 'application/xml')
  if (xml.querySelector('parsererror')) return styles

  const rawEntries = new Map<string, StyleInfo>()
  const defaults = formatting(
    xml.getElementsByTagNameNS(W, 'pPrDefault')[0]?.getElementsByTagNameNS(W, 'pPr')[0],
    xml.getElementsByTagNameNS(W, 'rPrDefault')[0]?.getElementsByTagNameNS(W, 'rPr')[0],
  )
  let defaultId = ''
  for (const el of Array.from(xml.getElementsByTagNameNS(W, 'style'))) {
    const id = getWAttr(el, 'styleId')
    if (!id) continue
    const name = getWAttr(el.getElementsByTagNameNS(W, 'name')[0], 'val')
    const basedOn = getWAttr(el.getElementsByTagNameNS(W, 'basedOn')[0], 'val')
    const pPr = directChild(el, 'pPr')
    const rawLvl = getWAttr(pPr?.getElementsByTagNameNS(W, 'outlineLvl')[0], 'val')
    const rawOutlineLvl = rawLvl !== undefined && /^\d+$/.test(rawLvl) ? Number(rawLvl) : undefined
    if (getWAttr(el, 'default') === '1' && getWAttr(el, 'type') === 'paragraph') defaultId = id
    rawEntries.set(id, {
      name,
      basedOn,
      outlineLvl: rawOutlineLvl,
      ...formatting(pPr, directChild(el, 'rPr')),
    })
  }

  for (const [id, entry] of rawEntries) {
    const resolved = { ...entry }
    const visited = new Set<string>([id])
    let parent = entry.basedOn
    while (parent && !visited.has(parent)) {
      visited.add(parent)
      const ancestor = rawEntries.get(parent)
      if (!ancestor) break
      resolved.outlineLvl ??= ancestor.outlineLvl
      resolved.bold ??= ancestor.bold
      resolved.fontSize ??= ancestor.fontSize
      resolved.before ??= ancestor.before
      resolved.jc ??= ancestor.jc
      parent = ancestor.basedOn
    }
    styles.set(id, resolved)
  }
  const base = styles.get(defaultId)
  styles.set('', {
    ...defaults,
    fontSize: base?.fontSize ?? defaults.fontSize,
    bold: base?.bold ?? defaults.bold,
    jc: base?.jc ?? defaults.jc,
    before: base?.before ?? defaults.before,
  })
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
    (info.outlineLvl !== undefined && info.outlineLvl < 9
      ? clampHeading(info.outlineLvl + 1)
      : undefined)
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
      ? pOutlineLvl < 9
        ? clampHeading(pOutlineLvl + 1)
        : undefined
      : resolveHeadingFromStyle(styleId, styles)

  const defaults = styles?.get('')
  const layout = formatting(pPr, pPr && directChild(pPr, 'rPr'))
  const sizes = new Map<number, number>()
  let characters = 0,
    boldCharacters = 0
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
      const text = el.textContent ?? ''
      original += text
      const length = text.trim().length
      if (!length) return
      const rPr = el.parentElement && directChild(el.parentElement, 'rPr')
      const run = formatting(undefined, rPr ?? undefined)
      const runId = rPr && getWAttr(directChild(rPr, 'rStyle'), 'val')
      const runStyle = runId ? styles?.get(runId) : undefined
      const size =
        run.fontSize ??
        runStyle?.fontSize ??
        layout.fontSize ??
        styleInfo?.fontSize ??
        defaults?.fontSize
      if (size) sizes.set(size, (sizes.get(size) ?? 0) + length)
      characters += length
      if (run.bold ?? runStyle?.bold ?? layout.bold ?? styleInfo?.bold ?? defaults?.bold)
        boldCharacters += length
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
      outlineLvl: pOutlineLvl ?? styleInfo?.outlineLvl,
      fontSize: [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0],
      boldRatio: characters ? boldCharacters / characters : 0,
      jc: layout.jc ?? styleInfo?.jc ?? defaults?.jc,
      spacing: { before: layout.before ?? styleInfo?.before ?? defaults?.before },
      readonlyReason,
    },
  }
}
