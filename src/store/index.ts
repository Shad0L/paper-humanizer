import Dexie, { type Table } from 'dexie'
import { create } from 'zustand'
import { preset } from '../core/llm/reasoning'
import { classify, rewrite, schedule } from '../core/llm/scheduler'
import { profiles } from '../prompts'
import type { DocumentAST, Block, Settings, RewriteTask } from '../core/types'
interface Snapshot {
  doc: DocumentAST
  tasks: RewriteTask[]
}
interface State extends Snapshot {
  ready: boolean
  saved: boolean
  settings: Settings
  status: 'idle' | 'running' | 'paused' | 'classifying'
  thoughts: Record<string, string>
  progress: Record<string, number>
  notice: string
}
const db = new Dexie('paper-humanizer-db') as Dexie & {
  sessions: Table<Snapshot, string>
  sources: Table<ArrayBuffer, string>
  prefs: Table<Settings | string, string>
}
db.version(1).stores({ sessions: 'doc.id', sources: '', prefs: '' })
const defaults: Settings = {
  routes: { structure: preset('DeepSeek'), rewrite: preset('OpenAI') },
  terms: [],
  proxy: '',
  tolerance: 5,
  concurrency: 2,
  prompt: profiles[0],
}
// The empty view has no document key and is never stored in the library.
function emptyWorkspace(): Snapshot {
  return { doc: { id: '', name: '', source: 'paste', blocks: [] }, tasks: [] }
}
const legacyDemoId = 'demo'
function inLibrary({ doc }: Snapshot) {
  return (
    doc.id !== legacyDemoId ||
    doc.blocks.some((block) => block.versions.some((version) => version.label !== '示例改写'))
  )
}
export const useDesk = create<State>(() => ({
  ...emptyWorkspace(),
  settings: defaults,
  status: 'idle',
  thoughts: {},
  progress: {},
  ready: false,
  saved: false,
  notice: '',
}))
const { getState: get, setState: set } = useDesk
export function notify(message: string) {
  set({ notice: message })
}
export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))
export function saveSettings(settings: Settings) {
  set({ settings })
}
let revision = 0
useDesk.subscribe((s, old) => {
  if (!s.ready || (s.doc === old.doc && s.tasks === old.tasks && s.settings === old.settings)) return
  const current = ++revision
  set({ saved: false })
  db.transaction('rw', db.sessions, db.prefs, async () => {
    if (s.doc !== old.doc || s.tasks !== old.tasks) {
      if (s.doc.id) {
        await db.sessions.put({ doc: s.doc, tasks: s.tasks })
        await db.prefs.put(s.doc.id, 'current')
      } else {
        await db.prefs.delete('current')
      }
    }
    if (s.settings !== old.settings) await db.prefs.put(s.settings, 'settings')
  })
    .then(() => {
      if (current === revision) set({ saved: true })
    })
    .catch(() => notify('本地保存失败，请检查浏览器存储空间并导出备份。'))
})
export function recover(s: Snapshot) {
  const tasks = s.tasks.map((t) => (t.state === 'running' ? { ...t, state: 'queued' as const } : t))
  return {
    ...s,
    tasks,
    status: tasks.some((t) => t.state === 'queued') ? ('paused' as const) : ('idle' as const),
    progress: {},
    thoughts: {},
  }
}
export async function init() {
  try {
    const settings = (await db.prefs.get('settings')) as Settings | undefined
    const current = (await db.prefs.get('current')) as string | undefined
    const snapshot = current && current !== legacyDemoId ? await db.sessions.get(current) : undefined
    set({
      ...recover(snapshot ?? emptyWorkspace()),
      settings: settings ?? defaults,
      ready: true,
    })
  } catch {
    set({ ready: true, notice: '本地数据库不可用，请开启 IndexedDB 后刷新。' })
  }
}
export async function openDocument(doc: DocumentAST, data?: ArrayBuffer) {
  if (data) await db.sources.put(data, doc.id)
  set(recover({ doc, tasks: [] }))
}
export const sourceData = (id: string) => db.sources.get(id)
export async function library() {
  return (await db.sessions.toArray()).filter(inLibrary).map((s) => s.doc)
}
export async function load(id: string) {
  const snapshot = await db.sessions.get(id)
  if (snapshot && inLibrary(snapshot)) set(recover(snapshot))
}
export async function remove(id: string) {
  await db.transaction('rw', db.sources, db.sessions, async () => {
    await db.sources.delete(id)
    await db.sessions.delete(id)
  })
  if (get().doc.id === id) set(recover(emptyWorkspace()))
}
export function modify(ids: string[], patch: Partial<Block>) {
  const { doc } = get()
  set({
    doc: {
      ...doc,
      blocks: doc.blocks.map((b) =>
        ids.includes(b.blockId) && !b.style.readonlyReason ? { ...b, ...patch } : b,
      ),
    },
  })
}
export function addVersion(b: Block, text: string, label: string) {
  modify([b.blockId], {
    active: b.versions.length,
    versions: [...b.versions, { text, label, created: Date.now() }],
  })
}
let controller: AbortController | undefined
export function pause() {
  controller?.abort()
  const s = get()
  set({
    tasks: s.tasks.map((t) => (t.state === 'running' ? { ...t, state: 'queued' } : t)),
    status: s.status === 'classifying' ? 'idle' : 'paused',
  })
}
export function clearQueue() {
  controller?.abort()
  set({ tasks: [], progress: {}, status: 'idle' })
}
export async function structure() {
  controller = new AbortController()
  const { signal } = controller
  const { doc, settings } = get()
  set({ status: 'classifying' })
  try {
    const labels = await classify(doc.blocks, settings, signal)
    if (!signal.aborted)
      set({
        doc: {
          ...doc,
          blocks: doc.blocks.map((b) => {
            const section = labels.get(b.blockId)!
            return {
              ...b,
              section,
              ...(section === '参考文献' ? { locked: true, selected: false } : {}),
            }
          }),
        },
      })
  } catch (e) {
    if (!signal.aborted) notify(errorMessage(e))
  } finally {
    if (!signal.aborted) set({ status: 'idle' })
  }
}
export async function start(ids?: string[], instruction = '改写') {
  if (ids)
    set({ tasks: ids.map((blockId) => ({ blockId, state: 'queued', instruction })), progress: {} })
  const { settings, tasks } = get()
  controller = new AbortController()
  const { signal } = controller
  set({ status: 'running' })
  await schedule(
    tasks.filter((t) => t.state === 'queued'),
    settings.concurrency,
    signal,
    async (task) => {
      const id = task.blockId
      const update = (patch: Partial<RewriteTask>) =>
        set((s) => ({ tasks: s.tasks.map((t) => (t.blockId === id ? { ...t, ...patch } : t)) }))
      const block = get().doc.blocks.find((b) => b.blockId === id)!
      if (block.locked) {
        update({ state: 'error', error: '该段已锁定' })
        return
      }
      update({ state: 'running' })
      try {
        const result = await rewrite(block, task, settings, signal, (n) => {
          if (!signal.aborted) set((s) => ({ progress: { ...s.progress, [id]: n } }))
        })
        if (signal.aborted) return
        const { doc } = get()
        set((s) => ({
          doc: {
            ...doc,
            blocks: doc.blocks.map((b) =>
              b.blockId === id
                ? {
                    ...b,
                    active: b.versions.length,
                    versions: [
                      ...b.versions,
                      { text: result.text, label: task.instruction, created: Date.now() },
                    ],
                  }
                : b,
            ),
          },
          tasks: s.tasks.map((t) => (t.blockId === id ? { ...t, state: 'done' } : t)),
          thoughts: { ...s.thoughts, [id]: result.thought },
        }))
      } catch (e) {
        if (!signal.aborted) update({ state: 'error', error: errorMessage(e) })
      }
    },
  )
  if (!signal.aborted) set({ status: 'idle' })
}
