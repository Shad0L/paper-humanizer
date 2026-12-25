import { it, expect } from 'vitest'
import JSZip from 'jszip'
import { parseDocx } from '../src/core/parser'
import { path, W, openWord } from '../src/core/parser/word'
import { exportWord } from '../src/core/exporter/word'
it('inserts text before a leading formula and after a terminal image', async () => {
  const zip = new JSZip()
  zip.file(
    path,
    '<w:document xmlns:w="' +
      W +
      '" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body><w:p><m:oMath><m:r><m:t>π</m:t></m:r></m:oMath><w:r><w:t>内容</w:t><w:drawing/></w:r></w:p></w:body></w:document>',
  )
  const data = await zip.generateAsync({ type: 'arraybuffer' })
  const doc = await parseDocx(data, 'test.docx')
  const b = doc.blocks[0]
  const text = '公式' + b.original + '。'
  b.active = 0
  b.versions = [{ text, created: 1, label: 'test' }]
  const result = await exportWord(data, doc)
  expect((await parseDocx(result, 'test.docx')).blocks[0].original).toBe(text)
  const { xml } = await openWord(await exportWord(data, doc, true))
  expect(xml.getElementsByTagNameNS(W, 'ins')).toHaveLength(2)
  expect(xml.getElementsByTagNameNS(W, 'drawing')).toHaveLength(1)
})
