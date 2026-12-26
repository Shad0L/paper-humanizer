import { inspect, openWord, path, W } from '../parser/word'
import { chosen, type DocumentAST } from '../types'
import { changes, type Change } from '../diff'
import { mask } from '../mask'
type Edits = Map<Element, Change[]>
function distribute(nodes: Element[], value: string, edits: Edits) {
  if (!nodes.length) {
    if (value) throw Error('对象前后没有可写文本位置，请保留其边界。')
    return
  }
  const old = nodes.map((n) => n.textContent ?? '')
  let index = 0,
    pos = 0
  for (const node of nodes) edits.set(node, [])
  for (const [op, text] of changes(old.join(''), value)) {
    if (op === 1) {
      edits.get(nodes[index])!.push([op, text])
      continue
    }
    let start = 0
    while (start < text.length) {
      while (pos === old[index].length) {
        index++
        pos = 0
      }
      const size = Math.min(old[index].length - pos, text.length - start)
      edits.get(nodes[index])!.push([op, text.slice(start, start + size)])
      start += size
      pos += size
    }
  }
}
function space(node: Element) {
  node.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve')
}
function runProperties(run: Element) {
  return Array.from(run.children).find((child) => child.namespaceURI === W && child.localName === 'rPr')
}
function isScript(props?: Element) {
  const align = props?.getElementsByTagNameNS(W, 'vertAlign')[0]?.getAttributeNS(W, 'val')
  return align === 'superscript' || align === 'subscript'
}
function bodyProperties(run: Element, props: Element) {
  let paragraph = run.parentElement
  while (paragraph && paragraph.localName !== 'p') paragraph = paragraph.parentElement
  if (paragraph) {
    for (const candidate of paragraph.getElementsByTagNameNS(W, 'rPr')) {
      if (
        candidate.parentElement?.localName === 'r' &&
        !candidate.getElementsByTagNameNS(W, 'vertAlign').length
      )
        return candidate
    }
  }
  const clean = props.cloneNode(true) as Element
  for (const align of Array.from(clean.getElementsByTagNameNS(W, 'vertAlign'))) align.remove()
  return clean
}
export async function exportWord(
  data: ArrayBuffer,
  doc: DocumentAST,
  track = false,
  terms: string[] = [],
) {
  const { xml, zip, paragraphs } = await openWord(data)
  const created = new Date().toISOString()
  let id = 0
  for (const el of xml.getElementsByTagName('*'))
    id = Math.max(id, Number(el.getAttributeNS(W, 'id')) || 0)
  const edits: Edits = new Map()
  for (const b of doc.blocks) {
    const result = chosen(b)
    if (result === b.original) continue
    const p = paragraphs[Number(b.blockId.slice(1))]
    if (!p) throw Error('段落位置已失效')
    const { style, original, groups } = inspect(p)
    if (style.readonlyReason || original !== b.original) throw Error('原始文档与段落不匹配，停止写回。')
    mask(original, terms).validate(result)
    let start = 0
    groups.forEach(({ nodes }, i) => {
      const end = groups[i + 1] ? result.indexOf(groups[i + 1].marker, start) : result.length
      if (end < 0) throw Error('缺少对象定位标记')
      const value = result.slice(start, end)
      // An edit may introduce a word before a leading equation or between two objects.
      if (value && !nodes.length) {
        const anchor = groups[i].anchor ?? groups[i + 1].anchor!
        const t = xml.createElementNS(W, 'w:t')
        let item = t
        if (anchor.parentElement?.localName !== 'r') {
          item = xml.createElementNS(W, 'w:r')
          const props = p.getElementsByTagNameNS(W, 'rPr')[0]
          if (props) item.append(props.cloneNode(true))
          item.append(t)
        }
        if (i) anchor.after(item)
        else anchor.before(item)
        nodes.push(t)
      }
      distribute(nodes, value, edits)
      start = end + (groups[i + 1]?.marker.length ?? 0)
    })
  }
  if (!edits.size) return data
  const runs = new Set<Element>()
  for (const [t, parts] of edits) {
    if (!parts.some(([op]) => op)) continue
    const run = t.parentElement!
    // Split script runs in place, even without tracking, so the insertion stays at its diff offset.
    if (!track && !isScript(runProperties(run))) {
      t.textContent = parts
        .filter(([op]) => op !== -1)
        .map(([, s]) => s)
        .join('')
      space(t)
    } else runs.add(run)
  }
  for (const run of runs) {
    if (run.localName !== 'r') throw Error('不支持的文本节点结构')
    const props = runProperties(run)
    const insertedProps = props && isScript(props) ? bodyProperties(run, props) : props
    function append(op: number, node: Element) {
      const r = run.cloneNode(false) as Element
      const style = op === 1 ? insertedProps : props
      if (style) r.append(style.cloneNode(true))
      r.append(node)
      if (!track || !op) {
        run.before(r)
        return
      }
      const change = xml.createElementNS(W, op < 0 ? 'w:del' : 'w:ins')
      change.setAttributeNS(W, 'w:id', String(++id))
      change.setAttributeNS(W, 'w:author', 'Paper Humanizer')
      change.setAttributeNS(W, 'w:date', created)
      change.append(r)
      run.before(change)
    }
    for (const child of run.children) {
      if (child === props) continue
      const parts = edits.get(child)
      if (!parts) {
        append(0, child.cloneNode(true) as Element)
        continue
      }
      for (const [op, s] of parts) {
        if (!track && op === -1) continue
        const t = xml.createElementNS(W, op < 0 ? 'w:delText' : 'w:t')
        space(t)
        t.textContent = s
        append(op, t)
      }
    }
    run.remove()
  }
  zip.file(path, new XMLSerializer().serializeToString(xml))
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })
}
