import Dexie, { type Table } from 'dexie'
import { create } from 'zustand'
import { COPY } from '../config/copy'
import { DEFAULT_TEMPERATURE, preset, resolveRouteConfig } from '../core/llm/reasoning'
import { classify, rewrite, schedule } from '../core/llm/scheduler'
import {
  buildSamplePaper,
  hasConfiguredRoute,
  isSampleDocId,
  mockClassify,
  mockRewrite,
  type SampleLang,
} from '../core/samples'
import { profiles } from '../prompts'
import {
  sections,
  type DocumentAST,
  type Block,
  type HeadingLevel,
  type Settings,
  type RewriteTask,
  type PromptProfile,
} from '../core/types'
import {
  applyApiKeys,
  clearLegacyLocalStorageKeys,
  clearSessionApiKeys,
  loadSessionApiKeys,
  migrateLegacyLocalStorage,
  normalizeDocument,
  readLegacyFallback,
  saveSessionApiKeys,
  stripApiKeysFromSettings,
} from './storage'

interface Snapshot {
  doc: DocumentAST
  tasks: RewriteTask[]
}
export interface LibraryEntry {
  doc: DocumentAST
  sizeBytes: number
}
interface State extends Snapshot {
  ready: boolean
  saved: boolean
  settings: Settings
  status: 'idle' | 'running' | 'paused' | 'classifying'
  mockRun: boolean
  thoughts: Record<string, string>
  progress: Record<string, number>
  notice: string
}
const db = new Dexie('paper-humanizer-db') as Dexie & {
  sessions: Table<Snapshot, string>
  sources: Table<ArrayBuffer, string>
  prefs: Table<Settings | string | number, string>
}
db.version(1).stores({ sessions: 'doc.id', sources: '', prefs: '' })
const SETTINGS_VERSION = 3
const defaults: Settings = {
  settingsVersion: SETTINGS_VERSION,
  routes: {
    structure: preset('DeepSeek'),
    rewrite: { ...preset('OpenAI'), temperature: DEFAULT_TEMPERATURE },
  },
  autoStructure: true,
  reuseRewriteForStructure: true,
  sessionOnlyApiKeys: false,
  terms: [],
  proxy: '',
  tolerance: 15,
  concurrency: 1,
  secondPassAudit: true,
  prompt: profiles[0],
}
// The empty view has no document key and is never stored in the library.
function emptyWorkspace(): Snapshot {
  return { doc: { id: '', name: '', source: 'paste', blocks: [] }, tasks: [] }
}
const legacyDemoId = 'demo'
function inLibrary({ doc }: Snapshot) {
  if (isSampleDocId(doc.id)) return false
  return (
    doc.id !== legacyDemoId ||
    doc.blocks.some((block) => block.versions.some((version) => version.label !== '示例改写'))
  )
}
// Length and FNV-1a checksum of each shipped profile (UTF-16 code units).
// Include every section so even a single edited rule under a built-in name is kept.
const legacyProfiles = new Set([
  '5092-781e55b4', '11949-918826d3', '3318-a2f18c99', // c31763b
  '5307-b8b6a58f', '11990-c2db5b64', '3708-5ba1efc', // b01ab73
  '4743-e98688ff', '11062-beea9b94', '3136-d9ea7c1c', // 162075f
  '6658-b2413fb3', '14485-1f3681f', '3177-c7f9874f', // before the NODE ordering rule
  '7321-a6036759', '15527-86f265ee', '4185-49ae5d24', // v2, before semantic and footnote safeguards
])
function migratePrompt(prompt: PromptProfile): PromptProfile {
  const builtin = profiles.find((p) => p.name === prompt.name)
  if (!builtin) return prompt
  const text = JSON.stringify([prompt.name, prompt.global, ...sections.map((k) => prompt.sections?.[k])])
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  const key = text.length + '-' + (hash >>> 0).toString(16)
  return legacyProfiles.has(key) ? builtin : prompt
}
function normalizeSettings(raw?: Settings): Settings {
  if (!raw) return defaults
  const merged: Settings = {
    ...defaults,
    ...raw,
    routes: {
      structure: { ...defaults.routes.structure, ...raw.routes?.structure },
      rewrite: {
        ...defaults.routes.rewrite,
        ...raw.routes?.rewrite,
        temperature: raw.routes?.rewrite?.temperature ?? DEFAULT_TEMPERATURE,
      },
    },
    reuseRewriteForStructure: raw.reuseRewriteForStructure ?? true,
    secondPassAudit: raw.secondPassAudit ?? true,
    sessionOnlyApiKeys: raw.sessionOnlyApiKeys ?? false,
  }
  const version = raw.settingsVersion ?? 1
  if (version < 2) {
    if (raw.tolerance === 5) merged.tolerance = defaults.tolerance
    if (raw.concurrency === 2) merged.concurrency = defaults.concurrency
  }
  if (version < SETTINGS_VERSION) {
    merged.settingsVersion = SETTINGS_VERSION
    merged.prompt = raw.prompt ? migratePrompt(raw.prompt) : defaults.prompt
  }
  if (merged.sessionOnlyApiKeys) {
    const sessionKeys = loadSessionApiKeys()
    return sessionKeys ? applyApiKeys(merged, sessionKeys) : stripApiKeysFromSettings(merged)
  }
  return merged
}
export const useDesk = create<State>(() => ({
  ...emptyWorkspace(),
  settings: defaults,
  status: 'idle',
  mockRun: false,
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
  if (settings.sessionOnlyApiKeys) {
    saveSessionApiKeys(settings)
    clearLegacyLocalStorageKeys()
  } else {
    clearSessionApiKeys()
  }
  set({ settings })
}
export function addProtectedTerm(rawTerm: string) {
  const term = rawTerm.trim()
  if (!term) return false
  const { settings } = get()
  if (settings.terms.includes(term)) return false
  saveSettings({ ...settings, terms: [...settings.terms, term] })
  notify(`${COPY.paragraph.addProtectedTermSuccess}：${term}`)
  return true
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
    if (s.settings !== old.settings) {
      const toPersist = s.settings.sessionOnlyApiKeys
        ? stripApiKeysFromSettings(s.settings)
        : s.settings
      await db.prefs.put(toPersist, 'settings')
    }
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
    doc: normalizeDocument(s.doc),
    tasks,
    status: tasks.some((t) => t.state === 'queued') ? ('paused' as const) : ('idle' as const),
    mockRun: false,
    progress: {},
    thoughts: {},
  }
}
export async function init() {
  try {
    await migrateLegacyLocalStorage(db)
    const rawSettings = (await db.prefs.get('settings')) as Settings | undefined
    const settings = normalizeSettings(rawSettings)
    if (settings.sessionOnlyApiKeys) clearLegacyLocalStorageKeys()
    const current = (await db.prefs.get('current')) as string | undefined
    const snapshot = current && current !== legacyDemoId ? await db.sessions.get(current) : undefined
    set({
      ...recover(snapshot ?? emptyWorkspace()),
      settings,
      ready: true,
    })
  } catch {
    const fallback = readLegacyFallback()
    set({
      ...recover(fallback.doc ? { doc: fallback.doc, tasks: [] } : emptyWorkspace()),
      settings: normalizeSettings(fallback.settings),
      ready: true,
      notice: '本地数据库不可用，请开启 IndexedDB 后刷新。',
    })
  }
}
export async function openDocument(doc: DocumentAST, data?: ArrayBuffer) {
  if (data) await db.sources.put(data, doc.id)
  if (get().status === 'classifying') controller?.abort()
  set(recover({ doc, tasks: [] }))
  const { settings } = get()
  if (
    settings.autoStructure !== false &&
    !isSampleDocId(doc.id) &&
    hasConfiguredRoute(settings, 'structure') &&
    resolveRouteConfig(settings, 'structure').apiKey.trim()
  ) {
    void structure()
  }
}
export async function loadSample(lang: SampleLang) {
  const { doc, data, profileIndex } = await buildSamplePaper(lang)
  await db.sources.put(data, doc.id)
  const { settings } = get()
  const targetProfile = profiles[profileIndex] ?? profiles[0]
  set({
    ...recover({ doc, tasks: [] }),
    settings: { ...settings, prompt: targetProfile },
  })
}
export async function sourceData(id: string) {
  const stored = await db.sources.get(id)
  if (stored) return stored
  if (isSampleDocId(id)) {
    const lang: SampleLang = id === 'sample:en' ? 'en' : 'zh'
    const { data } = await buildSamplePaper(lang)
    await db.sources.put(data, id)
    return data
  }
  return undefined
}
export async function library() {
  return (await db.sessions.toArray()).filter(inLibrary).map((s) => normalizeDocument(s.doc))
}
export async function libraryWithMeta(): Promise<LibraryEntry[]> {
  const encoder = new TextEncoder()
  const snapshots = (await db.sessions.toArray()).filter(inLibrary)
  return Promise.all(
    snapshots.map(async (snap) => {
      const jsonSize = encoder.encode(JSON.stringify(snap)).byteLength
      const sourceSize = (await db.sources.get(snap.doc.id))?.byteLength ?? 0
      return { doc: normalizeDocument(snap.doc), sizeBytes: jsonSize + sourceSize }
    }),
  )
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
  const targets = new Set(ids)
  set({
    doc: {
      ...doc,
      blocks: doc.blocks.map((b) =>
        targets.has(b.blockId) && !b.style.readonlyReason ? { ...b, ...patch } : b,
      ),
    },
  })
}
export function setHeading(id: string, level?: HeadingLevel) {
  modify([id], {
    manualHeading: true,
    isHeading: !!level,
    headingLevel: level,
    locked: !!level,
    selected: !level,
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
  const tasks = s.tasks.map((t) => (t.state === 'running' ? { ...t, state: 'queued' as const } : t))
  const hasQueued = tasks.some((t) => t.state === 'queued')
  set({
    tasks,
    status: s.status === 'classifying' || !hasQueued ? 'idle' : 'paused',
  })
}
export function clearQueue() {
  controller?.abort()
  set({ tasks: [], progress: {}, status: 'idle', mockRun: false })
}
export async function structure(options?: { mock?: boolean; delayMs?: number }) {
  if (get().status !== 'idle') return
  controller = new AbortController()
  const { signal } = controller
  const { doc, settings } = get()
  set({ status: 'classifying' })
  try {
    if (options?.mock) {
      notify(COPY.mock.notice)
      await mockClassify(doc.blocks, signal, options.delayMs)
      return
    }
    const blocks = await classify(doc.blocks, settings, signal)
    if (!signal.aborted && get().doc === doc) set({ doc: { ...doc, blocks } })
  } catch {
    if (!signal.aborted && get().doc === doc) notify(COPY.workspace.structureFallback)
  } finally {
    if (!signal.aborted && controller?.signal === signal && get().status === 'classifying')
      set({ status: 'idle' })
  }
}
export async function start(
  ids?: string[],
  instruction = '改写',
  options?: { mock?: boolean; delayMs?: number },
) {
  if (ids) {
    set({
      tasks: ids.map((blockId) => ({ blockId, state: 'queued', instruction })),
      progress: {},
      mockRun: Boolean(options?.mock),
    })
  }
  const useMock = options?.mock ?? get().mockRun
  const { settings, tasks, doc } = get()
  controller = new AbortController()
  const { signal } = controller
  set({ status: 'running', mockRun: useMock })
  if (useMock) notify(COPY.mock.notice)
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
        const result = useMock
          ? await mockRewrite(
              doc.id,
              block,
              task.instruction,
              settings,
              signal,
              (n) => {
                if (!signal.aborted) set((s) => ({ progress: { ...s.progress, [id]: n } }))
              },
              options?.delayMs,
            )
          : await rewrite(
              block,
              task,
              settings,
              signal,
              (n) => {
                if (!signal.aborted) set((s) => ({ progress: { ...s.progress, [id]: n } }))
              },
              get().doc.blocks,
            )
        if (signal.aborted) return
        const label = useMock && task.instruction === '改写' ? COPY.mock.rewriteLabel : task.instruction
        set((s) => ({
          doc: {
            ...s.doc,
            blocks: s.doc.blocks.map((b) =>
              b.blockId === id
                ? {
                    ...b,
                    active: b.versions.length,
                    versions: [...b.versions, { text: result.text, label, created: Date.now() }],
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
  if (!signal.aborted) set({ status: 'idle', mockRun: false })
}
