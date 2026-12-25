import { useState, useMemo, useEffect, useRef } from 'react'
import {
  PanelLeft,
  ChevronDown,
  ChevronRight,
  Settings2,
  Download,
  Upload,
  ArrowRight,
  FlaskConical,
  Play,
  Pause,
  FileText,
  Sparkles,
  ShieldCheck,
  Cpu,
  ListTree,
  LockKeyhole,
  ScanLine,
  Coins,
  X,
  SlidersHorizontal,
  CircleCheck,
  Settings,
} from 'lucide-react'
import { chosen, sections, type Section, type Block } from '../core/types'
import { Ellipsis } from 'lucide-react'
import { Modal } from './ui/dialog'
import { compare, count } from '../core/length-guard'
import { mask } from '../core/mask'
import { useDesk, modify, start, pause, clearQueue, structure, notify } from '../store'
import { Files } from './Files'
import { EmptyWorkspace } from './EmptyWorkspace'
import { SettingsPanel } from './Settings'
import { Paragraph, type Run } from './Paragraph'
import { Button } from './ui/button'
import { useShallow } from 'zustand/react/shallow'
type Panel = 'export' | 'import' | 'library' | 'settings' | 'rules' | ''
function groupBlocks(blocks: Block[]) {
  const groups: { title: string; list: Block[]; first: number }[] = []
  blocks.forEach((b, i) => {
    if (groups.at(-1)?.title !== b.section || b.style.heading)
      groups.push({ title: b.section, list: [], first: i })
    groups.at(-1)!.list.push(b)
  })
  return groups
}
const fmt = (v: number) => v.toLocaleString('en-US')
export function App() {
  const { doc, settings, status, ready, saved, tasks, notice } = useDesk(
    useShallow(({ doc, settings, status, ready, saved, tasks, notice }) => ({
      doc,
      settings,
      status,
      ready,
      saved,
      tasks,
      notice,
    })),
  )
  const [initialRoute, setRoute] = useState<'structure' | 'rewrite'>('rewrite')
  const [panel, open] = useState<Panel>('')
  const [diff, toggle] = useState(true)
  const [mobile, show] = useState(false)
  const [outlineId, editOutline] = useState('')
  const entry = outlineId ? doc.blocks.find((b) => b.blockId === outlineId) : undefined
  const [expanded, expand] = useState<number[]>([0])
  const [active, activate] = useState(0)
  const viewport = useRef<HTMLDivElement>(null)
  const groups = useMemo(() => groupBlocks(doc.blocks), [doc.blocks])
  const { routes, tolerance, terms } = settings
  const frozen = status !== 'idle'
  const available = doc.blocks.filter((b) => !b.locked)
  const selected = available.filter((b) => b.selected)
  const done = available.filter((b) => b.versions.length).length
  const total = useMemo(() => {
    let before = 0,
      after = 0,
      tokens = 0
    for (const b of doc.blocks) {
      const original = mask(b.original, terms).masked
      before += count(original)
      after += count(mask(chosen(b), terms).masked)
      if (b.selected && !b.locked)
        tokens += Math.ceil(
          (original.length * 2 +
            settings.prompt.global.length +
            settings.prompt.sections[b.section].length +
            120) *
            1.1,
        )
    }
    return { ...compare(before, after, tolerance), tokens }
  }, [doc.blocks, terms, tolerance, settings.prompt])
  useEffect(() => {
    viewport.current?.scrollTo(0, 0)
    activate(0)
    expand([0])
    show(false)
    editOutline('')
    open('')
  }, [doc.id])
  useEffect(() => {
    if (notice) {
      const id = setTimeout(() => notify(''), 5500)
      return () => clearTimeout(id)
    }
  }, [notice])
  if (!ready) return <div className="grid h-dvh place-items-center">正在读取本地工作区…</div>
  if (!doc.id) return <EmptyWorkspace notice={notice} />
  function ensure(role: 'structure' | 'rewrite') {
    const c = routes[role]
    if (c.baseUrl && c.model && (c.apiKey || c.provider === 'Custom')) return true
    setRoute(role)
    open('settings')
    notify(
      '请先配置' + (role === 'structure' ? '结构识别' : '核心改写') + '模型的地址、密钥与 Model ID。',
    )
    return false
  }
  const run: Run = (ids, instruction) => {
    if (!ids.length) {
      notify('请先勾选需要改写的段落。')
      return
    }
    if (ensure('rewrite')) void start(ids, instruction)
  }
  function go(i: number) {
    activate(i)
    document
      .getElementById('block-' + doc.blocks[i].blockId)
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    show(false)
  }
  const close = () => {
    setRoute('rewrite')
    open('')
  }
  const activeGroup = groups.findLastIndex((g) => g.first <= active)
  const failed = tasks.filter((t) => t.state === 'error')
  return (
    <div className="app">
      <header className="top">
        <button className="mobile-menu" title="文档大纲" onClick={() => show(!mobile)}>
          <PanelLeft />
        </button>
        <div className="brand">
          <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
          Paper Humanizer
        </div>
        <button className="document" onClick={() => open('library')} disabled={frozen}>
          <FileText />
          <span className="truncate">{doc.name}</span>
          <ChevronDown />
        </button>
        <div className="head-actions">
          <span className="saved">
            <ShieldCheck />
            {saved ? '已保存至本地' : '未保存'}
          </span>
          <Button
            variant="ghost"
            size="icon"
            title="设置中心"
            onClick={() => open('settings')}
            disabled={status === 'running' || status === 'classifying'}
          >
            <Settings />
          </Button>
          <Button variant="outline" onClick={() => open('import')} disabled={frozen} title="导入文档">
            <Upload />
            <span>导入</span>
          </Button>
          <Button onClick={() => open('export')} title="导出文档">
            <Download />
            <span>导出</span>
            <ChevronDown className="size-3!" />
          </Button>
        </div>
      </header>
      <div className="shell">
        {mobile && <button className="shade" aria-label="关闭大纲" onClick={() => show(false)} />}
        <aside className={mobile ? 'visible' : ''}>
          <div className="outline-heading">
            <ListTree />
            文档大纲
            <Button
              variant="ghost"
              title="识别论文结构"
              size="tiny"
              className="ml-auto text-primary!"
              disabled={frozen}
              onClick={() => {
                if (ensure('structure')) void structure()
              }}
            >
              <ScanLine />
              智能识别
            </Button>
          </div>
          <div className="selection">
            <label>
              <input
                type="checkbox"
                disabled={frozen}
                checked={!!available.length && selected.length === available.length}
                onChange={(e) =>
                  modify(
                    available.map((b) => b.blockId),
                    { selected: e.target.checked },
                  )
                }
              />
              全选
            </label>
            <span>
              已选 {selected.length} / {doc.blocks.length} 段
            </span>
          </div>
          <nav>
            {groups.map(({ title, list, first }, i) => {
              const isOpen = expanded.includes(first)
              return (
                <div key={first}>
                  <button
                    className={'chapter ' + (i === activeGroup ? 'current' : '')}
                    title={list[0].style.heading ? list[0].original : title}
                    onClick={() => {
                      expand(isOpen ? expanded.filter((f) => f !== first) : [...expanded, first])
                      if (!isOpen || activeGroup !== i) go(first)
                    }}
                  >
                    {isOpen ? <ChevronDown /> : <ChevronRight />}
                    <span>{title}</span>
                    {list.every((b) => b.locked) && <LockKeyhole />}
                    <small>{list.length}</small>
                  </button>
                  {isOpen && (
                    <div className="children">
                      {list.map((b, j) => (
                        <div
                          key={b.blockId}
                          className={'child ' + (active === first + j ? 'focused' : '')}
                        >
                          <input
                            aria-label={'选择段落 ' + (first + j + 1)}
                            type="checkbox"
                            checked={b.selected}
                            disabled={frozen || b.locked}
                            onChange={(e) => modify([b.blockId], { selected: e.target.checked })}
                          />
                          <button title={b.original} onClick={() => go(first + j)}>
                            段落 {String(first + j + 1).padStart(2, '0')}
                          </button>
                          <button
                            className="entry-settings"
                            disabled={frozen || !!b.style.readonlyReason}
                            title={b.style.readonlyReason ?? '分类与锁定'}
                            onClick={() => editOutline(b.blockId)}
                          >
                            <Ellipsis />
                          </button>
                          {b.locked ? (
                            <LockKeyhole />
                          ) : b.versions.length ? (
                            <CircleCheck className="text-emerald-500" />
                          ) : (
                            <i />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </nav>
          <div className="aside-footer">
            <div className="flex justify-between">
              改写进度{' '}
              <b>
                {done} / {available.length} 段
              </b>
            </div>
            <div className="progress">
              <div style={{ width: (100 * done) / Math.max(1, available.length) + '%' }} />
            </div>
            <button
              onClick={() => open('settings')}
              disabled={status === 'running' || status === 'classifying'}
            >
              <Cpu />
              <span className="truncate">{routes.rewrite.model || '选择改写模型'}</span>
              <Settings2 className="ml-auto" />
            </button>
          </div>
        </aside>
        <main>
          <div className="command">
            <div className="metrics">
              <div>
                原文 <b>{fmt(total.before)}</b> 字
              </div>
              <ArrowRight />
              <div>
                改写后 <b>{fmt(total.after)}</b> 字
              </div>
              <span className={'badge ' + total.level}>{total.display}</span>
              <div className="tokens" title="按勾选段落及提示词长度粗估，不含重试、推理和额外修复">
                <Coins /> 预估 {fmt(total.tokens)} Token
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <Button
                variant="outline"
                size="icon"
                title="字数容差与保护词表"
                onClick={() => open('rules')}
                disabled={status === 'running' || status === 'classifying'}
              >
                <SlidersHorizontal />
              </Button>
              {!frozen ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => run(selected.slice(0, 2).map((b) => b.blockId))}
                  >
                    <FlaskConical />
                    先试跑 2 段
                  </Button>
                  <Button onClick={() => run(selected.map((b) => b.blockId))}>
                    <Play className="fill-current size-3.5!" />
                    开始全篇
                  </Button>
                </>
              ) : (
                <>
                  <span>
                    {status === 'classifying'
                      ? '正在识别'
                      : tasks.filter((t) => t.state === 'done').length + ' / ' + tasks.length + ' 段'}
                  </span>
                  {status === 'paused' ? (
                    <>
                      <Button variant="outline" onClick={clearQueue}>
                        结束任务
                      </Button>
                      <Button
                        onClick={() => {
                          if (ensure('rewrite')) void start()
                        }}
                      >
                        <Play />
                        继续
                      </Button>
                    </>
                  ) : (
                    <Button onClick={pause}>
                      <Pause />
                      {status === 'classifying' ? '取消' : '暂停'}
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
          {!!failed.length && !frozen && (
            <div className="failed">
              <span>
                {failed.length} 段未完成 · {failed[0].error}
              </span>
              <button onClick={() => run(failed.map((t) => t.blockId))}>重试</button>
              <button onClick={clearQueue}>
                <X />
              </button>
            </div>
          )}
          <div className="columns">
            <div>
              <FileText />
              原文
            </div>
            <div>
              <Sparkles />
              改写稿
              <button role="switch" aria-checked={diff} onClick={() => toggle(!diff)}>
                差异高亮
                <span className={diff ? 'on' : ''} />
              </button>
            </div>
          </div>
          <div
            className="viewport"
            ref={viewport}
            onScroll={(e) => {
              const el = e.currentTarget,
                top = el.getBoundingClientRect().top
              const next = Array.from(el.children).findIndex(
                (node) => node.getBoundingClientRect().bottom > top + 50,
              )
              if (next !== -1) activate(next)
            }}
          >
            {doc.blocks.map((b, i) => (
              <Paragraph key={doc.id + b.blockId} b={b} n={i + 1} diff={diff} run={run} />
            ))}
          </div>
        </main>
      </div>
      {panel === 'rules' || panel === 'settings' ? (
        <SettingsPanel route={initialRoute} initial={panel === 'rules' ? 1 : 0} close={close} />
      ) : (
        panel && <Files mode={panel} close={close} />
      )}
      {entry && (
        <Modal title="分类与锁定" close={() => editOutline('')}>
          <p className="line-clamp-4 text-muted">{entry.original}</p>
          <label>
            章节分类
            <select
              value={entry.section}
              onChange={(e) => modify([entry.blockId], { section: e.target.value as Section })}
            >
              {sections.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <Button
            variant="outline"
            onClick={() => modify([entry.blockId], { locked: !entry.locked, selected: entry.locked })}
          >
            <LockKeyhole />
            {entry.locked ? '解除锁定' : '锁定段落'}
          </Button>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="alert">
          {notice}
          <button onClick={() => notify('')}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
