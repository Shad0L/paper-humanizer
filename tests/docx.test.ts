import { it, expect } from 'vitest'
import JSZip from 'jszip'
import { parseDocx } from '../src/core/parser'
import { openWord, W, path } from '../src/core/parser/word'
import { exportWord } from '../src/core/exporter/word'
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
