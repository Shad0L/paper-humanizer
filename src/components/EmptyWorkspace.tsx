import { useRef, useState } from 'react'
import {
  BookOpen,
  ClipboardPaste,
  FlaskConical,
  FolderOpen,
  Github,
  LoaderCircle,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { COPY } from '../config/copy'
import { EXTERNAL_LINKS } from '../config/links'
import { errorMessage, loadSample } from '../store'
import { Files, importFile } from './Files'
import { SettingsPanel } from './Settings'
import { Button } from './ui/button'

function PaperIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 152 118">
      <g strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
        <path
          d="M29 33 84 18q5-1 6 4l18 65q1 5-4 6l-55 15q-5 1-6-4L25 39q-1-5 4-6Z"
          fill="#e2e8ff"
          stroke="#acb9fc"
        />
        <g transform="rotate(7 79 61)">
          <path d="M52 13h39l19 19v61q0 6-6 6H52q-6 0-6-6V19q0-6 6-6Z" fill="white" stroke="#6174ee" />
          <path d="M91 13v14q0 5 5 5h14" fill="#e2e8ff" stroke="#6174ee" />
          <path d="M60 38h18" stroke="#6475ec" strokeWidth="4" />
          <path d="M60 52h36M60 63h36M60 74h21" stroke="#c0cbf7" strokeWidth="3" />
        </g>
        <circle cx="107" cy="85" r="21" fill="#485beb" stroke="white" strokeWidth="3" />
        <path d="M107 94V76m-7 7 7-7 7 7" stroke="white" strokeWidth="2.6" fill="none" />
        <path d="M26 10v12m-6-6h12m98 31v9m-4.5-4.5h9" stroke="#8fa1fa" strokeWidth="2.5" />
      </g>
    </svg>
  )
}

export function EmptyWorkspace({ notice }: { notice: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [panel, open] = useState<'settings' | 'library' | 'paste' | ''>('')
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => open('')

  async function read(file?: File) {
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      await importFile(file)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function openSample() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await loadSample('zh')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app welcome">
      <header className="top">
        <div className="brand">
          <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
          Paper Humanizer
        </div>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Button asChild size="icon" variant="ghost" title={COPY.links.docsTitle}>
            <a href={EXTERNAL_LINKS.docs} target="_blank" rel="noopener noreferrer">
              <BookOpen />
            </a>
          </Button>
          <Button asChild size="icon" variant="ghost" title={COPY.links.githubTitle}>
            <a href={EXTERNAL_LINKS.github} target="_blank" rel="noopener noreferrer">
              <Github />
            </a>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => open('library')}
            title="本地文档"
          >
            <FolderOpen />
            本地文档
          </Button>
          <Button
            size="icon"
            variant="ghost"
            disabled={busy}
            onClick={() => open('settings')}
            title="设置中心"
          >
            <Settings />
          </Button>
        </div>
      </header>
      <main className="items-center justify-center px-4 py-10">
        <section
          className="import-zone"
          data-dragging={dragging}
          aria-busy={busy}
          onDragOver={(event) => {
            event.preventDefault()
            if (!busy) setDragging(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void read(event.dataTransfer.files[0])
          }}
        >
          <PaperIcon />
          <h1>{busy ? '正在解析文档…' : dragging ? '松开即可导入文档' : '导入论文，开始改写'}</h1>
          <p className="text-muted">将文档拖到这里，或选择下方的导入方式</p>
          <input
            ref={input}
            hidden
            type="file"
            accept=".docx,.pdf,.md,.txt"
            onChange={(event) => {
              void read(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button className="h-11 px-5 sm:px-7" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Upload />}上传文档
            </Button>
            <Button
              className="h-11 px-5 sm:px-7"
              variant="outline"
              disabled={busy}
              onClick={() => open('paste')}
            >
              <ClipboardPaste />
              粘贴文本
            </Button>
            <Button
              className="h-11 px-5 sm:px-7"
              variant="secondary"
              disabled={busy}
              onClick={() => void openSample()}
            >
              <FlaskConical />
              {COPY.samples.welcomeTrySample}
            </Button>
          </div>
          <p className="mt-5 text-xs tracking-wide text-muted">支持 DOCX、PDF、Markdown 和 TXT</p>
          {(error || notice) && (
            <p className="mt-4 text-sm text-red-600" role="alert">
              {error || notice}
            </p>
          )}
        </section>
        <p className="mt-6 flex items-start gap-2 text-xs leading-5 text-muted">
          <ShieldCheck className="mt-px text-emerald-600" />
          文档仅在本地浏览器解析与保存，仅在你主动调用模型时向所选服务商发送文本。
        </p>
      </main>
      {panel === 'settings' ? (
        <SettingsPanel route="rewrite" close={close} />
      ) : (
        panel && <Files mode={panel} close={close} />
      )}
    </div>
  )
}
