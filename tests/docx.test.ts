import { it, expect } from 'vitest'
import JSZip from 'jszip'
import { parseDocx } from '../src/core/parser'
import { openWord, W, path } from '../src/core/parser/word'
import { exportWord } from '../src/core/exporter/word'
import { mask } from '../src/core/mask'
const xml =
  '<w:document xmlns:w="' +
  W +
  '" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body><w:p/><w:p><w:pPr><w:spacing w:line="420"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>本文</w:t><w:t>讨论</w:t></w:r><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath><w:r><w:t>结果[1]。</w:t><w:drawing/></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:fldChar w:fldCharType="begin"/><w:t>保护域</w:t></w:r></w:p></w:body></w:document>'
async function fixture() {
  const zip = new JSZip()
  zip.file(path, xml)
  zip.file('word/header1.xml', 'header')
  zip.file('word/media/img.png', new Uint8Array([1, 5, 3]))
  const data = await zip.generateAsync({ type: 'arraybuffer' })
  const doc = await parseDocx(data, 'test.docx')
  const b = doc.blocks[0]
  const text = '本文分析[[OMML_1]]主要结果[1]。[[OBJECT_2]]'
  b.versions.push({ text, label: 'test', created: 1 })
  b.active = 0
  return { doc, data, text }
}
it('uses source indices, keeps styles, objects, math, tables and parts', async () => {
  const { doc, data, text } = await fixture()
  expect(doc.blocks[0].blockId).toBe('p1')
  expect(doc.blocks[2].style.readonlyReason).toBeTruthy()
  const out = await exportWord(data, doc)
  const { zip, xml } = await openWord(out)
  expect((await parseDocx(out, 'out.docx')).blocks[0].original).toBe(text)
  expect(xml.getElementsByTagNameNS(W, 'spacing')[0].getAttributeNS(W, 'line')).toBe('420')
  for (const name of ['b', 'tbl', 'drawing']) expect(xml.getElementsByTagNameNS(W, name)).toHaveLength(1)
  expect(xml.getElementsByTagNameNS('*', 'oMath')[0].textContent).toBe('x')
  expect(await zip.file('word/header1.xml')!.async('string')).toBe('header')
  expect(await zip.file('word/media/img.png')!.async('uint8array')).toEqual(new Uint8Array([1, 5, 3]))
})
it('round-trips reordered citations and statistics while keeping formula and footnote anchors', async () => {
  const zip = new JSZip()
  zip.file(
    path,
    xml
      .replace('讨论', '讨论甲组10%[1]')
      .replace('结果[1]。</w:t><w:drawing/>', '乙组20%[2]。</w:t><w:footnoteReference w:id="7"/>'),
  )
  const data = await zip.generateAsync({ type: 'arraybuffer' })
  const doc = await parseDocx(data, 'anchors.docx')
  const b = doc.blocks[0]
  const original = mask(b.original)
  const text = original.restore(
    '乙组[[CITE_5]]为[[STAT_4]][[NODE_3]]，甲组[[CITE_2]]为[[STAT_1]]。[[NODE_6]]',
  )
  expect(text).toBe('乙组[2]为20%[[OMML_1]]，甲组[1]为10%。[[OBJECT_2]]')
  expect(() => original.validate(text)).not.toThrow()
  b.versions.push({ text, label: '改写', created: 1 })
  b.active = 0
  const out = await exportWord(data, doc)
  expect((await parseDocx(out, 'out.docx')).blocks[0].original).toBe(text)
  const { xml: exported } = await openWord(out)
  expect(exported.getElementsByTagNameNS('*', 'oMath')[0].textContent).toBe('x')
  expect(exported.getElementsByTagNameNS(W, 'footnoteReference')[0].getAttributeNS(W, 'id')).toBe('7')
  b.versions[0].text = '乙组[2]为20%[[OBJECT_2]]，甲组[1]为10%。[[OMML_1]]'
  await expect(exportWord(data, doc)).rejects.toThrow(/NODE.*顺序/)
})
it.each([false, true])(
  'keeps inserted prose at script boundaries on the baseline (track=%s)',
  async (track) => {
    const zip = new JSZip()
    zip.file(
      path,
      `<w:document xmlns:w="${W}"><w:body><w:p>
    <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>[2]</w:t></w:r>
    <w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t>正方形对应群 D</w:t></w:r>
    <w:r><w:rPr><w:vertAlign w:val="subscript"/></w:rPr><w:t>4</w:t></w:r>
    <w:r><w:t>。</w:t></w:r>
  </w:p></w:body></w:document>`,
    )
    const data = await zip.generateAsync({ type: 'arraybuffer' })
    const doc = await parseDocx(data, 'scripts.docx')
    const b = doc.blocks[0]
    const text = '旋转和反射共同构成这些对称变换[2]。其中，正方形对应群 D4，群阶为八。'
    b.versions.push({ text, label: '改写', created: 1 })
    b.active = 0
    const out = await exportWord(data, doc, track)
    const {
      paragraphs: [p],
    } = await openWord(out)
    const nodes = Array.from(p.getElementsByTagNameNS(W, 't'))
    expect(nodes.map((t) => t.textContent).join('')).toBe(text)
    const scripted = nodes.flatMap((t) => {
      const align = t.parentElement!.getElementsByTagNameNS(W, 'vertAlign')[0]
      return align ? [[t.textContent, align.getAttributeNS(W, 'val')]] : []
    })
    expect(scripted).toEqual([
      ['[2]', 'superscript'],
      ['4', 'subscript'],
    ])
    expect(nodes[0].parentElement!.getElementsByTagNameNS(W, 'sz')[0].getAttributeNS(W, 'val')).toBe(
      '24',
    )
    const inserts = Array.from(p.getElementsByTagNameNS(W, 'ins'))
    if (track) {
      expect(inserts.map((node) => node.textContent)).toEqual([
        '旋转和反射共同构成这些对称变换',
        '。其中，',
        '，群阶为八',
      ])
      for (const node of inserts) node.remove()
      expect(Array.from(p.getElementsByTagNameNS(W, 't'), (t) => t.textContent).join('')).toBe(
        b.original,
      )
    } else {
      expect(inserts).toHaveLength(0)
      expect((await parseDocx(out, 'out.docx')).blocks[0].original).toBe(text)
    }
  },
)
it.each([false, true])(
  'keeps prose after a terminal footnote outside its superscript run (track=%s)',
  async (track) => {
    const zip = new JSZip()
    zip.file(
      path,
      `<w:document xmlns:w="${W}"><w:body><w:p>
    <w:r><w:t>前文</w:t></w:r>
    <w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="7"/></w:r>
  </w:p></w:body></w:document>`,
    )
    const data = await zip.generateAsync({ type: 'arraybuffer' })
    const doc = await parseDocx(data, 'footnote.docx')
    const b = doc.blocks[0]
    b.versions.push({ text: '前文[[OBJECT_1]]。后续分析。', label: '改写', created: 1 })
    b.active = 0
    const { xml: result } = await openWord(await exportWord(data, doc, track))
    const runs = Array.from(result.getElementsByTagNameNS(W, 'r'))
    expect(runs.map((run) => run.textContent)).toEqual(['前文', '', '。后续分析。'])
    expect(runs[1].getElementsByTagNameNS(W, 'footnoteReference')[0].getAttributeNS(W, 'id')).toBe('7')
    expect(runs[1].getElementsByTagNameNS(W, 'vertAlign')[0].getAttributeNS(W, 'val')).toBe(
      'superscript',
    )
    expect(runs[2].getElementsByTagNameNS(W, 'vertAlign')).toHaveLength(0)
    expect(runs[2].parentElement?.localName).toBe(track ? 'ins' : 'p')
  },
)
it('preserves deleted script styling and strips it from replacements without a body style', async () => {
  const zip = new JSZip()
  zip.file(
    path,
    `<w:document xmlns:w="${W}"><w:body><w:p><w:r>
    <w:rPr><w:i/><w:vertAlign w:val="subscript"/></w:rPr><w:t>甲乙丙</w:t>
  </w:r></w:p></w:body></w:document>`,
  )
  const data = await zip.generateAsync({ type: 'arraybuffer' })
  const doc = await parseDocx(data, 'subscript.docx')
  const b = doc.blocks[0]
  b.versions.push({ text: '甲新文丙', label: '改写', created: 1 })
  b.active = 0
  const { xml: result } = await openWord(await exportWord(data, doc, true))
  const deletion = result.getElementsByTagNameNS(W, 'del')[0]
  const insertion = result.getElementsByTagNameNS(W, 'ins')[0]
  expect(deletion.textContent).toBe('乙')
  expect(deletion.getElementsByTagNameNS(W, 'vertAlign')[0].getAttributeNS(W, 'val')).toBe('subscript')
  expect(insertion.textContent).toBe('新文')
  expect(insertion.getElementsByTagNameNS(W, 'vertAlign')).toHaveLength(0)
  expect(insertion.getElementsByTagNameNS(W, 'i')).toHaveLength(1)
})
it('uses revision wrappers with unique IDs, supports reject and accept', async () => {
  const { doc, data } = await fixture()
  const { paragraphs } = await openWord(await exportWord(data, doc, true))
  const p = paragraphs[1]
  const tags = (name: string) => Array.from(p.getElementsByTagNameNS(W, name))
  expect(
    tags('delText')
      .map((n) => n.textContent)
      .join(''),
  ).toBe('讨论')
  const wrappers = [...tags('del'), ...tags('ins')]
  expect(wrappers.length).toBeGreaterThanOrEqual(3)
  expect(new Set(wrappers.map((el) => el.getAttributeNS(W, 'id'))).size).toBe(wrappers.length)
  expect(
    tags('t')
      .map((n) => n.textContent)
      .join(''),
  ).toBe('本文分析主要结果[1]。')
  for (const node of tags('ins')) node.remove()
  expect(p.textContent).toBe('本文讨论x结果[1]。')
})
it('no changes reuses original bytes, tampering is blocked', async () => {
  const { doc, data } = await fixture()
  doc.blocks[0].active = -1
  expect(await exportWord(data, doc)).toBe(data)
  doc.blocks[0].active = 0
  doc.blocks[0].versions[0].text = '不含公式'
  await expect(exportWord(data, doc, true)).rejects.toThrow()
})
