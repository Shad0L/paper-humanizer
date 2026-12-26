import { COPY } from '../../config/copy'
import { requestFor, type PromptInput } from './reasoning'
import type { ProviderConfig } from '../types'
export type Reply = { text: string; thought: string }
export type DiagnosticCode = 'auth' | 'not_found' | 'rate_limit' | 'network' | 'server' | 'unknown'
export interface DiagnosticResult {
  code: DiagnosticCode
  status: number
  message: string
}
export class GatewayError extends Error {
  readonly code: DiagnosticCode
  readonly status: number
  constructor(result: DiagnosticResult) {
    super(result.message)
    this.name = 'GatewayError'
    this.code = result.code
    this.status = result.status
  }
}
export function diagnoseDetail(status: number, detail: string): DiagnosticResult {
  if (status === 401 || /invalid.{0,8}(api.key|key)|API_KEY_INVALID|api key not valid/i.test(detail))
    return { code: 'auth', status, message: COPY.settings.diagAuth401 }
  if (status === 403) return { code: 'auth', status, message: COPY.settings.diagAuth403 }
  if (
    status === 404 ||
    /model.{0,80}(invalid|exist|found|available|support)|model_not_found/i.test(detail)
  )
    return { code: 'not_found', status, message: COPY.settings.diagNotFound404 }
  if (status === 429 || /rate.?limit|insufficient_quota|quota/i.test(detail))
    return { code: 'rate_limit', status, message: COPY.settings.diagRateLimit429 }
  if (status === 0) return { code: 'network', status, message: COPY.settings.diagNetworkCors }
  return {
    code: status >= 500 ? 'server' : 'unknown',
    status,
    message: '服务请求失败（HTTP ' + status + '）。请检查模型参数与服务商当前状态，或稍后重试。',
  }
}
export function diagnose(status: number, detail: string) {
  return diagnoseDetail(status, detail).message
}
export async function parseStream(response: Response, onDelta?: (s: string) => void): Promise<Reply> {
  let text = '',
    thought = ''
  function consume(line: string) {
    const s = line.trim()
    if (!s || s === '[DONE]') return
    const obj = parsePayload(s)
    if (obj.error) throw Error(diagnose(obj.error.code || 500, JSON.stringify(obj.error)))
    const choice = obj.choices?.[0]
    const delta = choice?.delta ?? choice?.message ?? obj.delta
    let add = delta?.content ?? delta?.text ?? ''
    thought += delta?.reasoning_content ?? delta?.thinking ?? delta?.reasoning ?? ''
    for (const part of obj.candidates?.[0]?.content?.parts ?? obj.content ?? []) {
      if (part.thought || part.type === 'thinking') thought += part.thinking ?? part.text ?? ''
      else add += part.text ?? ''
    }
    if (typeof add === 'string' && add) {
      text += add
      onDelta?.(add)
    }
  }
  if (response.headers.get('content-type')?.includes('application/json')) consume(await response.text())
  else {
    if (!response.body) throw Error('服务端没有返回内容')
    const reader = response.body.getReader(),
      decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split(/\r?\n/)
      buffer = done ? '' : lines.pop()!
      for (const line of lines) {
        if (line.startsWith('data:')) consume(line.slice(5))
        else if (line.startsWith('{')) consume(line)
      }
      if (done) break
    }
  }
  text = text.replace(/<(think|thinking)>[\s\S]*?<\/\1>/gi, (s) => {
    thought += s.replace(/<[^>]*>/g, '')
    return ''
  })
  if (!text.trim() || /<\/?think(?:ing)?>/i.test(text)) throw Error('没有收到完整正文，请检查模型输出。')
  return { text, thought }
}
function parsePayload(payload: string) {
  try {
    return JSON.parse(payload)
  } catch {
    // Do not persist excerpts from malformed model output in task errors.
    throw Error('模型返回格式异常，请检查协议或代理的流式输出。')
  }
}
function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const id = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(id)
        reject(signal.reason)
      },
      { once: true },
    )
  })
}
export async function complete(
  c: ProviderConfig,
  prompt: PromptInput,
  proxy: string,
  signal: AbortSignal,
  onDelta?: (s: string) => void,
  maxRetries = 3,
) {
  const { url, headers, body } = requestFor(c, prompt, proxy)
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    let response: Response
    try {
      response = await fetch(url, {
        headers,
        method: 'POST',
        body: JSON.stringify(body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof TypeError) throw new GatewayError(diagnoseDetail(0, ''))
      throw e
    }
    if (response.ok) return parseStream(response, onDelta)
    if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
      await response.body?.cancel()
      await wait(
        Math.max(
          1000 * 2 ** attempt,
          Math.min(60000, (Number(response.headers.get('retry-after')) || 0) * 1000),
        ),
        signal,
      )
    } else throw new GatewayError(diagnoseDetail(response.status, await response.text()))
  }
}
export type ConnectionTestResult =
  | { ok: true; message: string }
  | { ok: false; code: DiagnosticCode; status: number; message: string }
export async function testConnection(
  c: ProviderConfig,
  proxy: string,
  signal: AbortSignal,
): Promise<ConnectionTestResult> {
  if (!c.model.trim()) {
    return { ok: false, code: 'unknown', status: 0, message: COPY.settings.modelRequiredError }
  }
  try {
    await complete(c, 'Reply with OK.', proxy, signal, undefined, 0)
    return { ok: true, message: COPY.settings.testConnectionSuccess }
  } catch (e) {
    if (e instanceof GatewayError)
      return { ok: false, code: e.code, status: e.status, message: e.message }
    if (e instanceof TypeError) {
      const diag = diagnoseDetail(0, '')
      return { ok: false, code: diag.code, status: diag.status, message: diag.message }
    }
    return {
      ok: false,
      code: 'unknown',
      status: 0,
      message: e instanceof Error ? e.message : String(e),
    }
  }
}
export function extract(text: string) {
  const hits = [...text.matchAll(/<rewritten>([\s\S]*?)<\/rewritten>/gi)]
  if (
    hits.length !== 1 ||
    !hits[0][1].trim() ||
    /<\/?(?:think|thinking|reasoning|rewritten)\b/i.test(hits[0][1])
  )
    throw Error('正文标签不完整，请重试。')
  return hits[0][1].trim()
}
