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
  FlaskConical,
  FolderOpen,
} from 'lucide-react'
import { COPY } from '../config/copy'
import { Modal } from './ui/dialog'
import { Button } from './ui/button'
import { parseFile, parseText } from '../core/parser'
import { exportDoc } from '../core/exporter'
import { isSampleDocId, SAMPLE_DOC_IDS } from '../core/samples'
import { derivePasteTitle, formatBytes } from '../core/workflow'
import {
  openDocument,
  libraryWithMeta,
  load,
  loadSample,
  remove,
  sourceData,
  useDesk,
  errorMessage,
  type LibraryEntry,
} from '../store'

export async function importFile(file: File) {
  const { doc, data } = await parseFile(file)
  await openDocument(doc, data)
}

export function Files({
  close,
  mode,
  onOpened,
}: {
  close: () => void
  mode: 'export' | 'library' | 'import' | 'paste'
  onOpened?: () => void
}) {
  const { doc, settings } = useDesk()
  const [tab, setTab] = useState(mode === 'library' ? 2 : mode === 'paste' ? 1 : 0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pasteTitle, setPasteTitle] = useState('')
  const [text, setText] = useState('')
  const [list, setList] = useState<LibraryEntry[]>([])
  const sampleMode = isSampleDocId(doc.id)

  useEffect(() => {
    if (tab === 2)
      libraryWithMeta()
        .then(setList)
        .catch((e) => setError(errorMessage(e)))
  }, [tab])

  async function perform(fn: () => Promise<void>, notifiesOpen = false) {
    setBusy(true)
    setError('')
    try {
      await fn()
      if (notifiesOpen) onOpened?.()
      close()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  function read(file?: File) {
    if (file) void perform(() => importFile(file), true)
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
          {sampleMode && (
            <div className="sample-export-banner">
              <span className="sample-badge">{COPY.samples.exportPreviewBadge}</span>
              <span>{COPY.samples.exportPreviewHint}</span>
            </div>
          )}
          <p className="hint">
            导出当前采用版本。
            {doc.source !== 'docx'
              ? '导入 DOCX 后可使用 Word 原格式与 Word 修订版导出。'
              : 'Word 中的公式与嵌入对象将原位还原为源节点。'}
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
              <span className="min-w-0 flex-1">
                {name}
                {sampleMode && ['track', 'docx'].includes(type) && (
                  <span className="sample-badge ml-2">{COPY.samples.exportPreviewBadge}</span>
                )}
                <small>{desc}</small>
              </span>
              <Download />
            </button>
          ))}
        </>
      ) : (
        <>
          <div className="sample-card">
            <div className="flex items-center gap-2 font-medium text-ink text-sm">
              <FlaskConical className="size-4! text-primary" />
              <span>{COPY.samples.sectionTitle}</span>
            </div>
            <p className="hint mt-1">{COPY.samples.sectionDesc}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={doc.id === SAMPLE_DOC_IDS.zh ? 'secondary' : 'outline'}
                disabled={busy}
                onClick={() => perform(() => loadSample('zh'), true)}
              >
                {doc.id === SAMPLE_DOC_IDS.zh ? COPY.samples.resetZh : COPY.samples.loadZh}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={doc.id === SAMPLE_DOC_IDS.en ? 'secondary' : 'outline'}
                disabled={busy}
                onClick={() => perform(() => loadSample('en'), true)}
              >
                {doc.id === SAMPLE_DOC_IDS.en ? COPY.samples.resetEn : COPY.samples.loadEn}
              </Button>
            </div>
          </div>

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
              <label>
                {COPY.files.pasteTitleLabel}
                <input
                  value={pasteTitle}
                  placeholder={COPY.files.pasteTitlePlaceholder}
                  onChange={(e) => setPasteTitle(e.target.value)}
                />
              </label>
              <textarea
                autoFocus
                aria-label="粘贴文本"
                rows={8}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="粘贴论文内容，按换行分段…"
              />
              <Button
                disabled={!text.trim() || busy}
                onClick={() =>
                  perform(
                    () =>
                      openDocument(parseText(text, 'paste', derivePasteTitle(pasteTitle, text))),
                    true,
                  )
                }
              >
                导入工作台
              </Button>
            </>
          ) : !list.length ? (
            <div className="empty-library">
              <FolderOpen className="size-8! text-muted/70" />
              <div className="font-medium text-ink">{COPY.files.localEmptyTitle}</div>
              <p className="hint">{COPY.files.localEmptyDesc}</p>
              <Button type="button" size="sm" variant="outline" onClick={() => setTab(0)}>
                {COPY.files.localEmptyAction}
              </Button>
            </div>
          ) : (
            list.map(({ doc: d, sizeBytes }) => (
              <div className="flex items-center gap-2" key={d.id}>
                <button
                  className="file-row min-w-0 grow"
                  onClick={() => perform(() => load(d.id), true)}
                >
                  <FileText />
                  <span className="min-w-0 flex-1">
                    {d.name}
                    <small>
                      {d.blocks.length} 段 · {COPY.files.sizePrefix} {formatBytes(sizeBytes)}
                      {d.id === doc.id ? ' · 当前文档' : ''}
                    </small>
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 max-md:size-11"
                  aria-label="删除文档"
                  onClick={async () => {
                    if (confirm('从此浏览器中删除该文档和全部版本？')) {
                      await remove(d.id)
                      setList(await libraryWithMeta())
                    }
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))
          )}
          <p className="hint">
            {COPY.home.privacyNote}
            {COPY.files.pdfTextOnly}
          </p>
        </>
      )}
      {busy && <p>处理中…</p>}
      {error && (
        <p role="alert" className="text-[var(--diag-error-text)]">
          {error}
        </p>
      )}
    </Modal>
  )
}
