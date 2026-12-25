import { useEffect, useState } from 'react'
import {
  FileUp,
  FileText,
  Trash2,
  Download,
  FileCode2,
  FileDiff,
  FileJson,
  FileType2,
  Columns2,
} from 'lucide-react'
import { Modal } from './ui/dialog'
import { Button } from './ui/button'
import { parseFile, parseText } from '../core/parser'
import { exportDoc } from '../core/exporter'
import { openDocument, library, load, remove, sourceData, useDesk, errorMessage } from '../store'
import type { DocumentAST } from '../core/types'
export async function importFile(file: File) {
  const { doc, data } = await parseFile(file)
  await openDocument(doc, data)
}

export function Files({
  close,
  mode,
}: {
  close: () => void
  mode: 'export' | 'library' | 'import' | 'paste'
}) {
  const { doc, settings } = useDesk()
  const [tab, setTab] = useState(mode === 'library' ? 2 : mode === 'paste' ? 1 : 0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [list, setList] = useState<DocumentAST[]>([])
  useEffect(() => {
    if (tab === 2)
      library()
        .then(setList)
        .catch((e) => setError(errorMessage(e)))
  }, [tab])
  async function perform(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await fn()
      close()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  function read(file?: File) {
    if (file) void perform(() => importFile(file))
  }
  const formats = [
    ['docx', 'Word 原格式', '保留原文档格式与对象', FileText],
    ['track', 'Word 修订版', '在 Word 中接受或拒绝更改', FileDiff],
    ['md', 'Markdown', '章节标题与正文', FileCode2],
    ['txt', '纯文本', 'UTF-8 编码', FileType2],
    ['json', 'JSON 元数据', '含原文、分类和各版本', FileJson],
    ['html', '双栏对比报告', '带差异高亮的 HTML', Columns2],
  ] as const
  return (
    <Modal
      title={mode === 'export' ? '导出文档' : '我的文档'}
      close={() => {
        if (!busy) close()
      }}
    >
      {mode === 'export' ? (
        <>
          <p className="hint">
            导出当前采用的版本。
            {doc.source !== 'docx'
              ? '导入 DOCX 后可使用 Word 导出。'
              : 'Word 中的公式和对象标记将还原为源节点。'}
          </p>
          {formats.map(([type, name, desc, Icon]) => (
            <button
              key={type}
              className="file-row"
              disabled={busy || (['track', 'docx'].includes(type) && doc.source !== 'docx')}
              onClick={() =>
                perform(async () =>
                  exportDoc(
                    doc,
                    type,
                    settings.terms,
                    doc.source === 'docx' ? await sourceData(doc.id) : undefined,
                  ),
                )
              }
            >
              <Icon />
              <span className="flex-1">
                {name}
                <small>{desc}</small>
              </span>
              <Download />
            </button>
          ))}
        </>
      ) : (
        <>
          <div className="tabs">
            {['上传文件', '粘贴文本', '本地文档'].map((t, i) => (
              <button
                key={i}
                onClick={() => {
                  setTab(i)
                  setError('')
                }}
                className={tab === i ? 'active' : ''}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === 0 ? (
            <label
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                if (!busy) read(e.dataTransfer.files[0])
              }}
            >
              <FileUp />
              <strong>拖入文件或点击选择</strong>
              <small>DOCX · PDF · Markdown · TXT</small>
              <input
                hidden
                disabled={busy}
                type="file"
                accept=".docx,.pdf,.md,.txt"
                onChange={(e) => read(e.target.files?.[0])}
              />
            </label>
          ) : tab === 1 ? (
            <>
              <textarea
                autoFocus
                aria-label="粘贴文本"
                rows={9}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="粘贴论文内容，按换行分段…"
              />
              <Button
                disabled={!text.trim() || busy}
                onClick={() =>
                  perform(() => openDocument(parseText(text, 'paste', text.trim().slice(0, 24))))
                }
              >
                导入工作台
              </Button>
            </>
          ) : !list.length ? (
            <p className="py-6 text-center text-muted">
              还没有本地文档。上传文件或粘贴文本后，文档会保存在这里。
            </p>
          ) : (
            list.map((d) => (
              <div className="flex gap-2 items-center" key={d.id}>
                <button className="file-row grow" onClick={() => perform(() => load(d.id))}>
                  <FileText />
                  <span>
                    {d.name}
                    <small>
                      {d.blocks.length} 段{d.id === doc.id ? ' · 当前文档' : ''}
                    </small>
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="删除文档"
                  onClick={async () => {
                    if (confirm('从此浏览器中删除该文档和全部版本？')) {
                      await remove(d.id)
                      setList(await library())
                    }
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))
          )}
          <p className="hint">
            文档在此浏览器中解析和保存。只有主动调用模型时才发送相关文本。PDF
            按文本行提取，不支持扫描件识别。
          </p>
        </>
      )}
      {busy && <p>处理中…</p>}
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
    </Modal>
  )
}
