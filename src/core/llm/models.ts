import { COPY } from '../../config/copy'
import type { Provider, ProviderConfig } from '../types'
import { diagnoseDetail, type DiagnosticCode } from './gateway'
import { modelsRequestFor } from './reasoning'

export type FetchModelsResult =
  | { ok: true; models: string[]; fromCache: boolean }
  | { ok: false; code: DiagnosticCode; status: number; message: string }

const sessionCache = new Map<string, string[]>()

function cacheKey(provider: Provider, baseUrl: string): string {
  return `${provider}::${baseUrl.trim().replace(/\/+$/, '')}`
}

export function getCachedModels(provider: Provider, baseUrl: string): string[] {
  const key = cacheKey(provider, baseUrl)
  const hit = sessionCache.get(key)
  return hit ? [...hit] : []
}

export function setCachedModels(provider: Provider, baseUrl: string, models: string[]): void {
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '')
  if (!normalizedBase) return
  sessionCache.set(cacheKey(provider, normalizedBase), [...models])
}

export function clearModelsCache(): void {
  sessionCache.clear()
}

function sortModels(ids: string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
  )
}

interface RawGeminiModel {
  name?: unknown
  supportedGenerationMethods?: unknown
}

export function parseModelsResponse(provider: Provider, payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>

  if (provider === 'Gemini') {
    const rawList = Array.isArray(record.models) ? (record.models as RawGeminiModel[]) : []
    const withMethods = rawList.filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof item.name === 'string' &&
        Array.isArray(item.supportedGenerationMethods),
    )
    const source = withMethods.length
      ? withMethods.filter((item) =>
          (item.supportedGenerationMethods as unknown[]).includes('generateContent'),
        )
      : rawList
    const ids = source
      .map((item) => (typeof item?.name === 'string' ? item.name.replace(/^models\//, '') : ''))
      .filter(Boolean)
    return sortModels(ids)
  }

  const dataList = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : []

  const ids = dataList
    .map((item) => {
      if (typeof item === 'string') return item
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>
        if (typeof obj.id === 'string') return obj.id
        if (typeof obj.name === 'string') return obj.name.replace(/^models\//, '')
      }
      return ''
    })
    .filter(Boolean)

  return sortModels(ids)
}

function formatFetchError(status: number, detail: string): {
  code: DiagnosticCode
  status: number
  message: string
} {
  const diag = diagnoseDetail(status, detail)
  if (diag.code === 'not_found') {
    return { code: 'not_found', status, message: COPY.settings.fetchModelsNotFound404 }
  }
  if (diag.code === 'network') {
    return { code: 'network', status, message: COPY.settings.fetchModelsNetworkCors }
  }
  return {
    code: diag.code,
    status,
    message: `${diag.message} ${COPY.settings.fetchModelsManualFallback}`,
  }
}

export async function fetchModels(
  c: ProviderConfig,
  proxy: string,
  signal: AbortSignal,
): Promise<FetchModelsResult> {
  let req: ReturnType<typeof modelsRequestFor>
  try {
    req = modelsRequestFor(c, proxy)
  } catch (e) {
    return {
      ok: false,
      code: 'unknown',
      status: 0,
      message: `${e instanceof Error ? e.message : String(e)}。${COPY.settings.fetchModelsManualFallback}`,
    }
  }

  let response: Response
  try {
    response = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch (e) {
    signal.throwIfAborted()
    if (e instanceof TypeError) {
      return { ok: false, ...formatFetchError(0, '') }
    }
    return {
      ok: false,
      code: 'unknown',
      status: 0,
      message: `${e instanceof Error ? e.message : String(e)} ${COPY.settings.fetchModelsManualFallback}`,
    }
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    return { ok: false, ...formatFetchError(response.status, text) }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return {
      ok: false,
      code: 'unknown',
      status: response.status,
      message: `模型列表响应格式异常。${COPY.settings.fetchModelsManualFallback}`,
    }
  }

  const models = parseModelsResponse(c.provider, payload)
  setCachedModels(c.provider, c.baseUrl, models)
  return { ok: true, models, fromCache: false }
}
