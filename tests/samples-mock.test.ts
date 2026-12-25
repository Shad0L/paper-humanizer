import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, beforeEach } from 'vitest'
import Dexie from 'dexie'
import {
  isSampleDocId,
  buildSamplePaper,
  shouldUseMockMode,
  mockRewrite,
  mockClassify,
} from '../src/core/samples'
import { exportWord } from '../src/core/exporter/word'
import { parseDocx } from '../src/core/parser'
import { mask } from '../src/core/mask'
import { preset } from '../src/core/llm/reasoning'
import { profiles } from '../src/prompts'
import {
  init,
  openDocument,
  loadSample,
  library,
  start,
  pause,
  structure,
  useDesk,
  saveSettings,
} from '../src/store'
import { parseText } from '../src/core/parser'
import type { Settings } from '../src/core/types'

const db = new Dexie('paper-humanizer-db')

function baseSettings(apiKey = '', model = 'gpt-4o-mini'): Settings {
  return {
    routes: {
      rewrite: { ...preset('OpenAI'), apiKey, model },
      structure: { ...preset('DeepSeek'), apiKey, model: model ? 'deepseek-chat' : '' },
    },
    reuseRewriteForStructure: true,
    proxy: '',
    tolerance: 8,
    concurrency: 2,
    terms: [],
    prompt: profiles[0],
  }
}

beforeEach(async () => {
  await init()
  await db.open()
  for (const table of db.tables) await table.clear()
  await init()
})

describe('built-in sample papers and DOCX export unlock', () => {
  it('builds valid ZH and EN sample papers backed by real DOCX bytes that round-trip with exportWord', async () => {
    for (const lang of ['zh', 'en'] as const) {
      const { doc, data } = await buildSamplePaper(lang)
      expect(isSampleDocId(doc.id)).toBe(true)
      expect(doc.source).toBe('docx')
      expect(data.byteLength).toBeGreaterThan(500)

      const reparsed = await parseDocx(data, doc.name)
      expect(reparsed.blocks.length).toBe(doc.blocks.length)

      const editable = doc.blocks.find((b) => !b.locked)!
      expect(editable).toBeTruthy()
      const mock = await mockRewrite(
        doc.id,
        editable,
        '改写',
        baseSettings(),
        new AbortController().signal,
        () => {},
        0,
      )
      expect(mock.text).not.toBe(editable.original)
      expect(mock.thought.length).toBeGreaterThan(0)
      expect(() => mask(editable.original).validate(mock.text)).not.toThrow()

      editable.versions.push({ text: mock.text, label: '模拟改写', created: 1 })
      editable.active = 0

      const cleanDocx = await exportWord(data, doc, false)
      expect(cleanDocx.byteLength).toBeGreaterThan(500)
      const trackDocx = await exportWord(data, doc, true)
      expect(trackDocx.byteLength).toBeGreaterThan(500)
    }
  })

  it('auto-switches prompt profiles for ZH/EN samples without overwriting user local documents', async () => {
    const userDoc = parseText('这是用户自己的论文段落。', 'paste', '我的论文')
    await openDocument(userDoc)
    expect((await library()).map((d) => d.id)).toEqual([userDoc.id])

    await loadSample('en')
    expect(useDesk.getState().doc.id).toBe('sample:en')
    expect(useDesk.getState().settings.prompt.name).toBe(profiles[1].name)
    expect((await library()).map((d) => d.id)).toEqual([userDoc.id])

    await loadSample('zh')
    expect(useDesk.getState().doc.id).toBe('sample:zh')
    expect(useDesk.getState().settings.prompt.name).toBe(profiles[0].name)
    expect((await library()).map((d) => d.id)).toEqual([userDoc.id])
  })
})

describe('mock trial mode branching and execution', () => {
  it('enables mock mode only for sample papers without API key on allowed actions', () => {
    const noKey = baseSettings('')
    const withKey = baseSettings('sk-real-key')

    expect(shouldUseMockMode('sample:zh', noKey, 'trial2')).toBe(true)
    expect(shouldUseMockMode('sample:en', noKey, 'single')).toBe(true)
    expect(shouldUseMockMode('sample:zh', noKey, 'tweak')).toBe(true)
    expect(shouldUseMockMode('sample:zh', noKey, 'structure')).toBe(true)

    expect(shouldUseMockMode('sample:zh', noKey, 'full')).toBe(false)
    expect(shouldUseMockMode('user-doc-123', noKey, 'trial2')).toBe(false)
    expect(shouldUseMockMode('user-doc-123', noKey, 'single')).toBe(false)
    expect(shouldUseMockMode('sample:zh', withKey, 'trial2')).toBe(false)
    expect(shouldUseMockMode('sample:zh', withKey, 'structure')).toBe(false)
  })

  it('streams mock rewrite and mock structure classification in store with notice', async () => {
    saveSettings(baseSettings(''))
    await loadSample('zh')
    const blocks = useDesk.getState().doc.blocks
    const firstEditable = blocks.find((b) => !b.locked)!

    await structure({ mock: true, delayMs: 0 })
    expect(useDesk.getState().status).toBe('idle')
    expect(useDesk.getState().notice).toContain('模拟')

    const classified = await mockClassify(useDesk.getState().doc.blocks, new AbortController().signal, 0)
    expect(classified.size).toBe(blocks.length)

    await start([firstEditable.blockId], '改写', { mock: true, delayMs: 0 })
    const updated = useDesk.getState().doc.blocks.find((b) => b.blockId === firstEditable.blockId)!
    expect(updated.versions.length).toBe(1)
    expect(useDesk.getState().thoughts[firstEditable.blockId]).toBeTruthy()
    expect(useDesk.getState().notice).toContain('API Key')
  })

  it('validates committed public/samples/*.docx assets and supports mock batch pause/resume', async () => {
    for (const file of ['sample-zh.docx', 'sample-en.docx']) {
      const raw = readFileSync(resolve('public/samples', file))
      const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
      const doc = await parseDocx(buf, file)
      expect(doc.blocks.length).toBeGreaterThanOrEqual(6)
      const editable = doc.blocks.find((b) => !b.locked)!
      const mock = await mockRewrite(
        file.includes('en') ? 'sample:en' : 'sample:zh',
        editable,
        '改写',
        baseSettings(),
        new AbortController().signal,
        () => {},
        0,
      )
      editable.versions.push({ text: mock.text, label: '模拟改写', created: 1 })
      editable.active = 0
      const trackOut = await exportWord(buf, doc, true)
      expect(trackOut.byteLength).toBeGreaterThan(500)
    }

    saveSettings({ ...baseSettings(''), concurrency: 1 })
    await loadSample('zh')
    const editableIds = useDesk
      .getState()
      .doc.blocks.filter((b) => !b.locked)
      .slice(0, 2)
      .map((b) => b.blockId)

    const runPromise = start(editableIds, '改写', { mock: true, delayMs: 30 })
    await new Promise((r) => setTimeout(r, 15))
    pause()
    await runPromise
    expect(useDesk.getState().status).toBe('paused')
    expect(useDesk.getState().mockRun).toBe(true)

    await start(undefined, undefined, { mock: true, delayMs: 0 })
    expect(useDesk.getState().status).toBe('idle')
    for (const id of editableIds) {
      const b = useDesk.getState().doc.blocks.find((item) => item.blockId === id)!
      expect(b.versions.length).toBe(1)
    }
  })
})
