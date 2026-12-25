import type { Provider, ProviderConfig } from '../types'
export const presets: Record<Provider, [string, string, string]> = {
  OpenAI: ['OpenAI', 'https://api.openai.com/v1', 'gpt-5-mini'],
  Gemini: ['Google (Gemini)', 'https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-flash'],
  Claude: ['Anthropic (Claude)', 'https://api.anthropic.com/v1', 'claude-sonnet-4-6'],
  DeepSeek: ['DeepSeek', 'https://api.deepseek.com', 'deepseek-v4-flash'],
  Grok: ['Grok (xAI)', 'https://api.x.ai/v1', 'grok-4-1-fast-non-reasoning'],
  Kimi: ['Kimi (Moonshot)', 'https://api.moonshot.cn/v1', 'kimi-k2.5'],
  Custom: ['Custom (OpenAI-Compatible)', '', ''],
}
export function preset(provider: Provider): ProviderConfig {
  const [, baseUrl, model] = presets[provider]
  return { provider, baseUrl, model, apiKey: '', effort: 'off' }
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
export function requestFor(c: ProviderConfig, prompt: string, proxy = '') {
  const base = c.baseUrl.trim().replace(/\/+$/, '')
  const model = c.model.trim()
  if (!base || !model) throw Error('请填写 Base URL 与 Model ID')
  const valid = (str: string) => {
    const url = new URL(str)
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
      throw Error('请使用 HTTPS 或本机服务')
    return url.href
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const messages = [{ role: 'user', content: prompt }]
  const sampling = c.effort === 'off' ? { temperature: c.temperature, top_p: c.top_p } : {}
  const params = reasoning(c)
  let body: object, endpoint: string
  if (c.provider === 'Gemini') {
    endpoint = base + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse'
    headers['x-goog-api-key'] = c.apiKey
    body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: sampling.temperature, topP: sampling.top_p, ...params },
    }
  } else if (c.provider === 'Claude') {
    endpoint = base + '/messages'
    Object.assign(headers, {
      'x-api-key': c.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    })
    body = { model, messages, stream: true, max_tokens: 16384, ...sampling, ...params }
  } else {
    endpoint = base + '/chat/completions'
    if (c.apiKey) headers.Authorization = 'Bearer ' + c.apiKey
    body = { model, messages, stream: true, ...sampling, ...params }
  }
  let url = valid(endpoint)
  if (proxy.trim()) {
    headers['X-Target-URL'] = url
    url = valid(proxy.trim())
  }
  return { url, headers, body }
}
