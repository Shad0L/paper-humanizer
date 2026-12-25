import JSZip from 'jszip'
export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
export const path = 'word/document.xml'
export async function openWord(data: ArrayBuffer) {
  const zip = await JSZip.loadAsync(data)
  const raw = await zip.file(path)?.async('string')
  if (!raw || /<!DOCTYPE/i.test(raw)) throw Error('无效的 DOCX 文件')
  const xml = new DOMParser().parseFromString(raw, 'application/xml')
  const paragraphs = Array.from(xml.getElementsByTagNameNS(W, 'p'))
  if (xml.querySelector('parsererror') || !paragraphs.length) throw Error('无法解析 Word 正文 XML')
  return { zip, xml, paragraphs }
}
export function inspect(p: Element) {
  const style = p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') ?? ''
  const heading = style.match(/^(?:heading|标题)\s*(\d+)$|^([1-6])$/i)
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
      name: style,
      heading: heading ? Number(heading[1] || heading[2]) : undefined,
      readonlyReason,
    },
  }
}
