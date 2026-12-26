import { chosen, type DocumentAST } from '../types'
import { mask } from '../mask'
import { exportWord } from './word'
import { changes } from '../diff'
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export function report(doc: DocumentAST) {
  const rows = doc.blocks
    .map((b) => {
      const parts = changes(b.original, chosen(b))
      function side(skip: number, tag: string) {
        return parts
          .map(([op, s]) =>
            op === skip ? '' : op ? '<' + tag + '>' + escape(s) + '</' + tag + '>' : escape(s),
          )
          .join('')
      }
      return '<tr><td>' + side(1, 'del') + '</td><td>' + side(-1, 'ins') + '</td></tr>'
    })
    .join('')
  return (
    '<!doctype html><html lang="zh"><meta charset="utf-8"><title>改写对比</title><style>body{font:16px/1.8 system-ui;max-width:1200px;margin:3em auto;color:#232537}table{width:100%;table-layout:fixed;border-collapse:collapse}td,th{padding:1em;border:1px solid #ddd;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}del{background:#ffe5e3}ins{background:#d4f7e8;text-decoration:none}</style><h1>' +
    escape(doc.name) +
    '</h1><table><tr><th>原文</th><th>采用稿</th></tr>' +
    rows +
    '</table></html>'
  )
}
export function download(name: string, data: string | ArrayBuffer) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export async function exportDoc(doc: DocumentAST, format: string, terms: string[], data?: ArrayBuffer) {
  const name = doc.name.replace(/\.[^.]+$/, '') + '-'
  for (const b of doc.blocks) if (chosen(b) !== b.original) mask(b.original, terms).validate(chosen(b))
  if (format === 'docx' || format === 'track') {
    if (!data) throw Error('未找到 Word 源文件')
    download(
      name + (format === 'track' ? '修订' : '改写') + '.docx',
      await exportWord(data, doc, format === 'track', terms),
    )
  } else {
    const text = doc.blocks
      .map((b) => {
        if (format !== 'md' || !b.isHeading) return chosen(b)
        const keepPrefix = !b.manualHeading && Math.min(3, b.style.heading ?? 0) === b.headingLevel
        const prefix = keepPrefix ? b.style.prefix : undefined
        return (prefix ?? '#'.repeat(b.headingLevel ?? 1) + ' ') + chosen(b)
      })
      .join('\n\n')
    download(
      name + '改写.' + format,
      format === 'html' ? report(doc) : format === 'json' ? JSON.stringify(doc, null, 2) : text,
    )
  }
}
