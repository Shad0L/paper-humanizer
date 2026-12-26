import { strategyFor } from '../core/types'
import { localStructure } from '../core/parser'
import type Dexie from 'dexie'
import type { DocumentAST, RewriteTask, Settings } from '../core/types'

export const SESSION_API_KEYS_KEY = 'paper-humanizer:session-api-keys'
export const LEGACY_STORAGE_KEYS = [
  'paper-humanizer-storage',
  'paper-humanizer-state',
  'paper-humanizer-docs',
  'paper-humanizer-settings',
  'paper-humanizer',
] as const

export interface StoredApiKeys {
  rewrite: string
  structure: string
  providerHistory: Record<string, string>
}

export interface MigrationResult {
  migratedDocs: number
  migratedSources: number
  migratedSettings: boolean
}

export function stripApiKeysFromSettings(settings: Settings): Settings {
  const providerHistory = settings.providerHistory
    ? Object.fromEntries(
        Object.entries(settings.providerHistory).map(([k, v]) => [k, { ...v, apiKey: '' }]),
      )
    : undefined
  return {
    ...settings,
    routes: {
      rewrite: { ...settings.routes.rewrite, apiKey: '' },
      structure: { ...settings.routes.structure, apiKey: '' },
    },
    providerHistory,
  }
}

export function extractApiKeys(settings: Settings): StoredApiKeys {
  const providerHistory: Record<string, string> = {}
  if (settings.providerHistory) {
    for (const [k, v] of Object.entries(settings.providerHistory)) {
      if (v.apiKey) providerHistory[k] = v.apiKey
    }
  }
  return {
    rewrite: settings.routes.rewrite.apiKey ?? '',
    structure: settings.routes.structure.apiKey ?? '',
    providerHistory,
  }
}

export function applyApiKeys(settings: Settings, keys: StoredApiKeys): Settings {
  const providerHistory = settings.providerHistory
    ? Object.fromEntries(
        Object.entries(settings.providerHistory).map(([k, v]) => [
          k,
          { ...v, apiKey: keys.providerHistory[k] ?? v.apiKey },
        ]),
      )
    : undefined
  return {
    ...settings,
    routes: {
      rewrite: { ...settings.routes.rewrite, apiKey: keys.rewrite || settings.routes.rewrite.apiKey },
      structure: {
        ...settings.routes.structure,
        apiKey: keys.structure || settings.routes.structure.apiKey,
      },
    },
    providerHistory,
  }
}

export function saveSessionApiKeys(settings: Settings): void {
  try {
    sessionStorage.setItem(SESSION_API_KEYS_KEY, JSON.stringify(extractApiKeys(settings)))
  } catch {
    // Ignore storage unavailability in restricted contexts.
  }
}

export function loadSessionApiKeys(): StoredApiKeys | null {
  try {
    const raw = sessionStorage.getItem(SESSION_API_KEYS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredApiKeys>
    return {
      rewrite: typeof parsed.rewrite === 'string' ? parsed.rewrite : '',
      structure: typeof parsed.structure === 'string' ? parsed.structure : '',
      providerHistory:
        parsed.providerHistory && typeof parsed.providerHistory === 'object'
          ? (parsed.providerHistory as Record<string, string>)
          : {},
    }
  } catch {
    return null
  }
}

export function clearSessionApiKeys(): void {
  try {
    sessionStorage.removeItem(SESSION_API_KEYS_KEY)
  } catch {
    // Ignore storage errors.
  }
}

export function clearLegacyLocalStorageKeys(): void {
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage errors.
  }
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer | null {
  try {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes.buffer
  } catch {
    return null
  }
}

function isValidDoc(raw: unknown): raw is DocumentAST {
  if (!raw || typeof raw !== 'object') return false
  const rec = raw as Record<string, unknown>
  return typeof rec.id === 'string' && rec.id.length > 0 && Array.isArray(rec.blocks)
}

function isValidSettings(raw: unknown): raw is Settings {
  if (!raw || typeof raw !== 'object') return false
  const rec = raw as Record<string, unknown>
  return Boolean(
    rec.routes &&
      typeof rec.routes === 'object' &&
      'rewrite' in rec.routes &&
      'structure' in rec.routes &&
      typeof rec.tolerance === 'number' &&
      typeof rec.concurrency === 'number',
  )
}

interface LegacyPayload {
  currentId?: string
  doc?: DocumentAST
  tasks?: RewriteTask[]
  sessions?: Array<{ doc: DocumentAST; tasks?: RewriteTask[] }>
  documents?: DocumentAST[]
  sources?: Record<string, string>
  settings?: Settings
  state?: LegacyPayload
}

function parseLegacyPayload(raw: string): LegacyPayload | null {
  try {
    const parsed = JSON.parse(raw) as LegacyPayload
    if (!parsed || typeof parsed !== 'object') return null
    return parsed.state && typeof parsed.state === 'object' ? parsed.state : parsed
  } catch {
    return null
  }
}

export async function migrateLegacyLocalStorage(db: Dexie): Promise<MigrationResult> {
  const result: MigrationResult = {
    migratedDocs: 0,
    migratedSources: 0,
    migratedSettings: false,
  }
  let keysToCheck: string[] = []
  try {
    keysToCheck = LEGACY_STORAGE_KEYS.filter((k) => localStorage.getItem(k) !== null)
  } catch {
    return result
  }
  if (!keysToCheck.length) return result

  await db.open()
  const sessionsTable = db.table('sessions')
  const sourcesTable = db.table('sources')
  const prefsTable = db.table('prefs')

  for (const key of keysToCheck) {
    let raw: string | null = null
    try {
      raw = localStorage.getItem(key)
    } catch {
      continue
    }
    if (!raw) continue
    const payload = parseLegacyPayload(raw)
    if (!payload) continue

    const snapshots: Array<{ doc: DocumentAST; tasks: RewriteTask[] }> = []
    if (Array.isArray(payload.sessions)) {
      for (const item of payload.sessions) {
        if (item && isValidDoc(item.doc)) {
          snapshots.push({ doc: item.doc, tasks: Array.isArray(item.tasks) ? item.tasks : [] })
        }
      }
    }
    if (Array.isArray(payload.documents)) {
      for (const doc of payload.documents) {
        if (isValidDoc(doc)) snapshots.push({ doc, tasks: [] })
      }
    }
    if (isValidDoc(payload.doc)) {
      snapshots.push({
        doc: payload.doc,
        tasks: Array.isArray(payload.tasks) ? payload.tasks : [],
      })
    }

    for (const snap of snapshots) {
      const existing = await sessionsTable.get(snap.doc.id)
      if (!existing) {
        await sessionsTable.put(snap)
        result.migratedDocs++
      }
    }

    if (payload.sources && typeof payload.sources === 'object') {
      for (const [docId, encoded] of Object.entries(payload.sources)) {
        if (typeof encoded !== 'string') continue
        const existingSource = await sourcesTable.get(docId)
        if (!existingSource) {
          const buf = decodeBase64ToArrayBuffer(encoded)
          if (buf) {
            await sourcesTable.put(buf, docId)
            result.migratedSources++
          }
        }
      }
    }

    if (isValidSettings(payload.settings)) {
      const existingSettings = await prefsTable.get('settings')
      if (!existingSettings) {
        await prefsTable.put(payload.settings, 'settings')
        result.migratedSettings = true
      }
    }

    if (typeof payload.currentId === 'string' && payload.currentId) {
      const existingCurrent = await prefsTable.get('current')
      if (!existingCurrent) await prefsTable.put(payload.currentId, 'current')
    }

    if (
      result.migratedDocs > 0 ||
      result.migratedSources > 0 ||
      result.migratedSettings ||
      key === 'paper-humanizer-settings'
    ) {
      try {
        localStorage.removeItem(key)
      } catch {
        // Ignore cleanup errors.
      }
    }
  }

  if (result.migratedDocs > 0 || result.migratedSources > 0 || result.migratedSettings) {
    await prefsTable.put(1, 'storageSchemaVersion')
  }

  return result
}

export function readLegacyFallback(): { doc?: DocumentAST; settings?: Settings } {
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const payload = parseLegacyPayload(raw)
      if (!payload) continue
      const doc = isValidDoc(payload.doc)
        ? payload.doc
        : payload.sessions?.find((s) => isValidDoc(s.doc))?.doc
      const settings = isValidSettings(payload.settings) ? payload.settings : undefined
      if (doc || settings) return { doc, settings }
    }
  } catch {
    // Ignore storage errors.
  }
  return {}
}

// Only derive missing metadata. Explicit false survives reload even if the source was a Word heading.
export function normalizeDocument(doc: DocumentAST): DocumentAST {
  if (
    doc.blocks.every(
      (b) =>
        typeof b.isHeading === 'boolean' &&
        (!b.isHeading || b.headingLevel) &&
        strategyFor(b.section) === b.section,
    )
  )
    return doc
  const rows = doc.blocks.map((b) => ({ ...b, style: b.style ?? {} }))
  const inferred = localStructure(rows)
  return {
    ...doc,
    blocks: rows.map((b, i) => {
      const local = inferred[i]
      const isHeading = b.isHeading ?? !!(b.headingLevel ?? local.headingLevel)
      const headingLevel = isHeading ? (b.headingLevel ?? local.headingLevel ?? 1) : undefined
      return { ...b, isHeading, headingLevel, section: strategyFor(b.section ?? local.section) }
    }),
  }
}
