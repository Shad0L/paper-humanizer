import { useMemo, useState } from 'react'
import {
  ChevronDown,
  RefreshCw,
  LockKeyhole,
  LockKeyholeOpen,
  History,
  Check,
  Brain,
  ShieldCheck,
  PencilLine,
  WandSparkles,
} from 'lucide-react'
import { sections, chosen, type Block, type Section } from '../core/types'
import { changes } from '../core/diff'
import { mask } from '../core/mask'
import { measure } from '../core/length-guard'
import { modify, addVersion, useDesk, errorMessage } from '../store'
import { Button } from './ui/button'
import { Modal } from './ui/dialog'
export type Run = (ids: string[], instruction?: string) => void
export function Paragraph({ b, n, diff, run }: { b: Block; n: number; diff: boolean; run: Run }) {
  const settings = useDesk((s) => s.settings)
  const status = useDesk((s) => s.status)
  const progress = useDesk((s) => s.progress[b.blockId])
  const thought = useDesk((s) => s.thoughts[b.blockId])
  const [modal, open] = useState('')
  const [draft, edit] = useState('')
  const [error, setError] = useState('')
  const { original, blockId: id, locked, versions, active } = b
  const task = useDesk((s) => s.tasks.find((t) => t.blockId === id))
  const busy = task?.state === 'running' || task?.state === 'queued'
  const frozen = status !== 'idle'
  const candidate = active === -1 ? versions.at(-1)?.text : chosen(b)
  const stats = useMemo(
    () => measure(original, candidate ?? original, settings.terms, settings.tolerance),
    [original, candidate, settings],
  )
  const parts = useMemo(() => changes(original, candidate ?? original), [original, candidate])
  const protectedText = useMemo(() => mask(original, settings.terms), [original, settings.terms])
  const showSide = (dir: number) =>
    parts.map(([op, s], i) =>
      op === 0 ? (
        s
      ) : op === dir ? (
        <mark key={i} className={dir === 1 ? 'added' : 'removed'}>
          {s}
        </mark>
      ) : null,
    )
  const close = () => open('')
  function begin() {
    if (locked || frozen) return
    edit(candidate ?? original)
    setError('')
    open('编辑改写稿')
  }
  return (
    <article className="pair" id={'block-' + id}>
      <section className="side left-side">
        <header>
          <span className="idx">{String(n).padStart(2, '0')}</span>
          <label className="category">
            {b.section}
            <ChevronDown />
            <select
              aria-label={'段落 ' + n + ' 分类'}
              disabled={frozen || !!b.style.readonlyReason}
              value={b.section}
              onChange={(e) => modify([id], { section: e.target.value as Section })}
            >
              {sections.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            title={b.style.readonlyReason ?? (locked ? '解锁段落' : '锁定段落')}
            disabled={frozen || !!b.style.readonlyReason}
            onClick={() => modify([id], { locked: !locked, selected: locked })}
          >
            {locked ? <LockKeyhole /> : <LockKeyholeOpen />}
          </Button>
        </header>
        <div className="copy">{diff && candidate ? showSide(-1) : original}</div>
        <footer>
          <span>{stats.before} 字</span>
          {!!protectedText.entries.length && (
            <button className="protection" onClick={() => open('保护内容')}>
              <ShieldCheck />
              {protectedText.entries.length} 处保护
            </button>
          )}
          {locked && <span>{b.style.readonlyReason ?? '已锁定'}</span>}
        </footer>
      </section>
      <section className="side right-side">
        <header>
          {candidate ? (
            <>
              <span className={'badge ' + stats.level} title={'允许偏差 ±' + settings.tolerance + '%'}>
                {stats.display}
              </span>
              <span className="sub">{stats.after} 字</span>
            </>
          ) : (
            <span className="sub">{locked ? '保留原文' : busy ? '处理中' : '待改写'}</span>
          )}
          <div className="ml-auto flex">
            <Button variant="ghost" size="icon" title="查看思考过程" onClick={() => open('思考过程')}>
              <Brain />
            </Button>
            <Button title="版本历史" variant="ghost" size="icon" onClick={() => open('版本历史')}>
              <History />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="编辑改写稿"
              disabled={locked || frozen}
              onClick={begin}
            >
              <PencilLine />
            </Button>
          </div>
        </header>
        <div
          className={'copy ' + (locked || frozen ? '' : 'editable')}
          title={locked ? '' : '点击编辑改写稿'}
          onClick={begin}
        >
          {task?.state === 'running' ? (
            <span className="text-primary">正在生成 · 已接收 {progress ?? 0} 字符…</span>
          ) : candidate ? (
            diff ? (
              showSide(1)
            ) : (
              candidate
            )
          ) : locked ? (
            original
          ) : (
            <span className="placeholder">{busy ? '排队中…' : '点击输入改写内容，或使用模型改写'}</span>
          )}
        </div>
        {task?.error && <p className="text-xs text-red-600 pb-2">{task.error}</p>}
        <footer>
          <Button variant="ghost" size="tiny" disabled={locked || frozen} onClick={() => run([id])}>
            <RefreshCw />
            {candidate ? '重写' : '改写'}
          </Button>
          <Button
            variant="ghost"
            size="tiny"
            disabled={locked || frozen}
            onClick={() => open('快捷微调')}
          >
            <WandSparkles />
            微调
            <ChevronDown className="size-3!" />
          </Button>
          {candidate && (
            <div className="adopt">
              {['原文', '改写'].map((t, i) => {
                const on = !!i === active >= 0
                return (
                  <button
                    key={t}
                    disabled={locked || frozen}
                    title={'采用' + t}
                    className={on ? 'picked' : ''}
                    onClick={() =>
                      modify([id], { active: i ? (active < 0 ? versions.length - 1 : active) : -1 })
                    }
                  >
                    {on && <Check />}
                    {t}
                  </button>
                )
              })}
            </div>
          )}
        </footer>
      </section>
      {modal && (
        <Modal title={modal} close={close} drawer={modal === '思考过程'}>
          {modal === '编辑改写稿' ? (
            <>
              <p className="hint">
                保存为新版本 · 原文 {stats.before} 字 · 当前{' '}
                {measure(original, draft, settings.terms, settings.tolerance).after} 字
              </p>
              <textarea
                rows={9}
                value={draft}
                aria-label="编辑改写稿"
                onChange={(e) => edit(e.target.value)}
              />
              {error && <p className="text-sm text-red-600">{error}</p>}
              <Button
                onClick={() => {
                  try {
                    const result = draft.trim()
                    protectedText.validate(result)
                    if (result !== candidate) addVersion(b, result, '手动编辑')
                    close()
                  } catch (e) {
                    setError(errorMessage(e))
                  }
                }}
              >
                保存并采用
              </Button>
            </>
          ) : modal === '版本历史' ? (
            <>
              {!versions.length && <p>暂无改写版本</p>}
              {versions
                .map((v, i) => (
                  <button
                    key={i}
                    className="file-row"
                    disabled={locked || frozen}
                    onClick={() => {
                      modify([id], { active: i })
                      close()
                    }}
                  >
                    <span>
                      v{i + 1} · {v.label} · {new Date(v.created).toLocaleString()}{' '}
                      {active === i ? ' · 已采用' : ''}
                      <small>{v.text}</small>
                    </span>
                  </button>
                ))
                .reverse()}
            </>
          ) : modal === '快捷微调' ? (
            ['打散长句', '精准压缩', '精准扩写', '更自然'].map((t) => (
              <button
                key={t}
                className="file-row"
                onClick={() => {
                  close()
                  run([id], t)
                }}
              >
                <WandSparkles />
                {t}
              </button>
            ))
          ) : modal === '思考过程' ? (
            <p className="whitespace-pre-wrap break-words">
              {thought || '暂无可展示的模型思考摘要，仅在本次会话中保留。'}
            </p>
          ) : (
            protectedText.entries.map((e) => (
              <div key={e.token} className="text-sm break-words">
                <code className="text-primary">{e.token}</code> {e.value}
              </div>
            ))
          )}
        </Modal>
      )}
    </article>
  )
}
