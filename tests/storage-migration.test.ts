import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import Dexie from 'dexie'
import {
  init,
  saveSettings,
  useDesk,
  library,
  sourceData,
} from '../src/store'
import {
  SESSION_API_KEYS_KEY,
  LEGACY_STORAGE_KEYS,
  stripApiKeysFromSettings,
  migrateLegacyLocalStorage,
} from '../src/store/storage'
import { preset } from '../src/core/llm/reasoning'
import { parseText } from '../src/core/parser'
import { profiles } from '../src/prompts'

const db = new Dexie('paper-humanizer-db')

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await init()
  await db.open()
  for (const table of db.tables) await table.clear()
})

describe('session-only API key storage', () => {
  it('stores API keys only in sessionStorage, strips IndexedDB persistence, and clears legacy localStorage keys', async () => {
    localStorage.setItem(
      'paper-humanizer-settings',
      JSON.stringify({
        routes: {
          rewrite: { ...preset('OpenAI'), apiKey: 'sk-old-local' },
          structure: { ...preset('DeepSeek'), apiKey: 'sk-old-struct' },
        },
      }),
    )

    await init()
    saveSettings({
      ...useDesk.getState().settings,
      sessionOnlyApiKeys: true,
      routes: {
        rewrite: { ...preset('OpenAI'), apiKey: 'sk-session-rewrite' },
        structure: { ...preset('DeepSeek'), apiKey: 'sk-session-struct' },
      },
    })

    await new Promise((r) => setTimeout(r, 30))

    // sessionStorage holds the keys
    const sessRaw = sessionStorage.getItem(SESSION_API_KEYS_KEY)
    expect(sessRaw).toContain('sk-session-rewrite')
    expect(sessRaw).toContain('sk-session-struct')

    // IndexedDB settings has API keys stripped
    const storedSettings = await db.table('prefs').get('settings')
    expect(storedSettings.sessionOnlyApiKeys).toBe(true)
    expect(storedSettings.routes.rewrite.apiKey).toBe('')
    expect(storedSettings.routes.structure.apiKey).toBe('')

    // localStorage legacy keys are cleared
    expect(localStorage.getItem('paper-humanizer-settings')).toBeNull()

    // Re-init within same session restores keys from sessionStorage
    await init()
    expect(useDesk.getState().settings.routes.rewrite.apiKey).toBe('sk-session-rewrite')

    // Clearing sessionStorage simulates closing tab -> keys are gone on next init
    sessionStorage.clear()
    await init()
    expect(useDesk.getState().settings.routes.rewrite.apiKey).toBe('')
    expect(stripApiKeysFromSettings(useDesk.getState().settings).routes.rewrite.apiKey).toBe('')
  })
})

describe('legacy localStorage to IndexedDB migration', () => {
  it('migrates legacy documents, versions, base64 DOCX sources, and settings without clobbering existing IndexedDB data', async () => {
    const legacyDoc = {
      ...parseText('旧版缓存论文段落', 'paste', 'legacy.docx'),
      source: 'docx' as const,
    }
    legacyDoc.blocks[0].versions.push({ text: '旧版已改写段落', label: '改写', created: 100 })
    legacyDoc.blocks[0].active = 0

    const bytes = new Uint8Array([80, 75, 3, 4, 1, 2])
    const base64 = btoa(String.fromCharCode(...bytes))

    localStorage.setItem(
      LEGACY_STORAGE_KEYS[0],
      JSON.stringify({
        currentId: legacyDoc.id,
        sessions: [{ doc: legacyDoc, tasks: [] }],
        sources: { [legacyDoc.id]: base64 },
        settings: {
          routes: {
            rewrite: { ...preset('OpenAI'), apiKey: 'sk-migrated' },
            structure: { ...preset('DeepSeek'), apiKey: '' },
          },
          proxy: '',
          tolerance: 9,
          concurrency: 3,
          terms: ['Transformer'],
          prompt: profiles[0],
        },
      }),
    )

    // Pre-existing newer document in IndexedDB should not be overwritten
    const existingDoc = parseText('IndexedDB 中已有的新文档', 'paste', 'newer')
    await db.table('sessions').put({ doc: existingDoc, tasks: [] })

    const result = await migrateLegacyLocalStorage(db)
    expect(result.migratedDocs).toBe(1)
    expect(result.migratedSources).toBe(1)
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS[0])).toBeNull()

    await init()
    const docs = await library()
    expect(docs.map((d) => d.id)).toContain(legacyDoc.id)
    expect(docs.map((d) => d.id)).toContain(existingDoc.id)

    const migratedSource = await sourceData(legacyDoc.id)
    expect(migratedSource).toBeDefined()
    expect(Array.from(new Uint8Array(migratedSource!))).toEqual(Array.from(bytes))
    expect(useDesk.getState().settings.tolerance).toBe(9)
    expect(useDesk.getState().settings.terms).toEqual(['Transformer'])
  })

  it('handles corrupted legacy localStorage JSON safely without throwing', async () => {
    localStorage.setItem(LEGACY_STORAGE_KEYS[0], '{not valid json')
    const result = await migrateLegacyLocalStorage(db)
    expect(result.migratedDocs).toBe(0)
  })
})
