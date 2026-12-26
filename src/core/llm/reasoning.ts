import type { Provider, ProviderConfig, Settings } from '../types'
export type PromptInput = string | { system: string; user: string }
export const DEFAULT_TEMPERATURE = 0.9
export function canSetTemperature(c: ProviderConfig) {
  if (c.effort !== 'off') return false
  const fixedSampling = /mythos|(?:claude|opus|sonnet|haiku)-(?:4[-.](?:[789]|\d{2})|[5-9])\b/i
  return c.provider !== 'Claude' || !fixedSampling.test(c.model)
}
export const presets: Record<Provider, [string, string]> = {
  OpenAI: ['OpenAI', 'https://api.openai.com/v1'],
  Gemini: ['Google (Gemini)', 'https://generativelanguage.googleapis.com/v1beta'],
  Claude: ['Anthropic (Claude)', 'https://api.anthropic.com/v1'],
  DeepSeek: ['DeepSeek', 'https://api.deepseek.com'],
  Grok: ['Grok (xAI)', 'https://api.x.ai/v1'],
  Kimi: ['Kimi (Moonshot)', 'https://api.moonshot.cn/v1'],
  Custom: ['Custom (OpenAI-Compatible)', ''],
}
export function isStructureReusingRewrite(
  settings: Pick<Settings, 'reuseRewriteForStructure'>,
): boolean {
  return settings.reuseRewriteForStructure !== false
}
export function resolveRouteConfig(
  settings: Pick<Settings, 'routes' | 'reuseRewriteForStructure'>,
  role: 'structure' | 'rewrite',
): ProviderConfig {
  if (role === 'structure' && isStructureReusingRewrite(settings)) return settings.routes.rewrite
  return settings.routes[role]
}
export function preset(provider: Provider): ProviderConfig {
  const [, baseUrl] = presets[provider]
  return { provider, baseUrl, model: '', apiKey: '', effort: 'off' }
}
export function reasoning(c: ProviderConfig): Record<string, unknown> {
  const { effort, provider, model } = c
  const budget = { off: 0, low: 1024, medium: 4096, high: 10240 }[effort]
  const on = budget > 0
  const toggle = { thinking: { type: on ? 'enabled' : 'disabled' } }
  if (provider === 'Claude') {
    if (!on) return {}
    if (/-4-(?:[789]|\d{2})/.test(model))
      return { thinking: { type: 'adaptive' }, output_config: { effort } }
    return { thinking: { type: 'enabled', budget_tokens: budget } }
  }
  if (provider === 'Gemini') {
    const config = /gemini-3/.test(model)
      ? {
          thinkingLevel:
            effort === 'off' ? (/pro/.test(model) ? 'LOW' : 'MINIMAL') : effort.toUpperCase(),
        }
      : { thinkingBudget: budget }
    return { thinkingConfig: { ...config, includeThoughts: on } }
  }
  if (provider === 'DeepSeek') {
    if (/^deepseek-(chat|reasoner)$/.test(model))
      return { model: on ? 'deepseek-reasoner' : 'deepseek-chat' }
    return {
      ...toggle,
      ...(on
        ? { reasoning_effort: effort === 'high' ? 'max' : effort === 'medium' ? 'high' : 'low' }
        : {}),
    }
  }
  if (provider === 'Kimi' && /kimi-k2[.]/i.test(model)) return toggle
  if (provider === 'Grok' && /-fast-(non-)?reasoning$/.test(model))
    return { model: model.replace(/(non-)?reasoning$/, on ? 'reasoning' : 'non-reasoning') }
  return on ? { reasoning_effort: effort } : {}
}
function validUrl(str: string) {
  const url = new URL(str)
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    throw Error('请使用 HTTPS 或本机服务')
  return url.href
}
export function modelsRequestFor(c: ProviderConfig, proxy = '') {
  const base = c.baseUrl.trim().replace(/\/+$/, '')
  if (!base) throw Error('请先填写 Base URL')
  const headers: Record<string, string> = {}
  const key = c.apiKey.trim()
  const endpoint = base + '/models'
  if (c.provider === 'Gemini') {
    if (key) headers['x-goog-api-key'] = key
  } else if (c.provider === 'Claude') {
    Object.assign(headers, {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    })
  } else if (key) {
    headers.Authorization = 'Bearer ' + key
  }
  let url = validUrl(endpoint)
  if (proxy.trim()) {
    headers['X-Target-URL'] = url
    url = validUrl(proxy.trim())
  }
  return { url, headers, method: 'GET' as const }
}
export function requestFor(c: ProviderConfig, prompt: PromptInput, proxy = '') {
  const base = c.baseUrl.trim().replace(/\/+$/, '')
  const model = c.model.trim()
  if (!base || !model) throw Error('请填写 Base URL 与 Model ID')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const { system, user } = typeof prompt === 'string' ? { system: undefined, user: prompt } : prompt
  const messages = [{ role: 'user', content: user }]
  const sample = canSetTemperature(c)
  const temperature = c.temperature ?? DEFAULT_TEMPERATURE
  const topP = c.top_p ?? 0.95
  const params = reasoning(c)
  let body: object, endpoint: string
  if (c.provider === 'Gemini') {
    endpoint = base + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse'
    headers['x-goog-api-key'] = c.apiKey
    body = {
      ...(system !== undefined && { systemInstruction: { parts: [{ text: system }] } }),
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { ...(sample && { temperature, topP }), ...params },
    }
  } else if (c.provider === 'Claude') {
    endpoint = base + '/messages'
    Object.assign(headers, {
      'x-api-key': c.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    })
    body = {
      model,
      ...(system !== undefined && { system }),
      messages,
      stream: true,
      max_tokens: 16384,
      // Claude rejects simultaneous temperature and top_p.
      ...(sample && { temperature }),
      ...params,
    }
  } else {
    endpoint = base + '/chat/completions'
    if (system !== undefined) messages.unshift({ role: 'system', content: system })
    if (c.apiKey) headers.Authorization = 'Bearer ' + c.apiKey
    body = { model, messages, stream: true, ...(sample && { temperature, top_p: topP }), ...params }
  }
  let url = validUrl(endpoint)
  if (proxy.trim()) {
    headers['X-Target-URL'] = url
    url = validUrl(proxy.trim())
  }
  return { url, headers, body }
}
