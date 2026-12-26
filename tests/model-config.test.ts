import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import {
  preset,
  presets,
  isStructureReusingRewrite,
  resolveRouteConfig,
  requestFor,
} from '../src/core/llm/reasoning'
import { diagnose, diagnoseDetail, testConnection } from '../src/core/llm/gateway'
import {
  fetchModels,
  parseModelsResponse,
  getCachedModels,
  clearModelsCache,
} from '../src/core/llm/models'
import { profiles } from '../src/prompts'
import type { Provider, Settings } from '../src/core/types'

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    routes: {
      rewrite: { ...preset('OpenAI'), apiKey: 'sk-rewrite-key', model: 'gpt-4o-mini', effort: 'medium' },
      structure: {
        ...preset('DeepSeek'),
        apiKey: 'sk-struct-key',
        model: 'deepseek-chat',
        effort: 'off',
      },
    },
    reuseRewriteForStructure: true,
    proxy: '',
    tolerance: 5,
    concurrency: 2,
    terms: [],
    prompt: profiles[0],
    ...overrides,
  }
}

beforeEach(() => {
  clearModelsCache()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('structure model reuse and empty default Model ID', () => {
  it('defaults to reusing the core rewrite model config when enabled or unspecified', () => {
    const enabled = makeSettings({ reuseRewriteForStructure: true })
    expect(isStructureReusingRewrite(enabled)).toBe(true)
    expect(resolveRouteConfig(enabled, 'structure')).toEqual(enabled.routes.rewrite)

    const unspecified = makeSettings({ reuseRewriteForStructure: undefined })
    expect(isStructureReusingRewrite(unspecified)).toBe(true)
    expect(resolveRouteConfig(unspecified, 'structure')).toEqual(unspecified.routes.rewrite)
  })

  it('restores independent structure model config when reuse is disabled', () => {
    const separate = makeSettings({ reuseRewriteForStructure: false })
    expect(isStructureReusingRewrite(separate)).toBe(false)
    expect(resolveRouteConfig(separate, 'structure')).toEqual(separate.routes.structure)
    expect(resolveRouteConfig(separate, 'rewrite')).toEqual(separate.routes.rewrite)
  })

  it('never pre-fills hardcoded default Model ID for any provider preset', () => {
    const allProviders = Object.keys(presets) as Provider[]
    expect(allProviders.length).toBe(7)
    for (const provider of allProviders) {
      expect(preset(provider).model).toBe('')
    }
  })
})

describe('provider message formats and sampling', () => {
  const pair = { system: '全局指令', user: '正文' }
  const user = { role: 'user', content: pair.user }
  it.each(['OpenAI', 'DeepSeek', 'Grok', 'Kimi', 'Custom'] as const)(
    'sends separate roles and defaults for %s',
    (provider) => {
      const c = { ...preset(provider), model: 'test', baseUrl: 'https://example.org' }
      expect(requestFor(c, pair).body).toMatchObject({
        messages: [{ role: 'system', content: pair.system }, user],
        temperature: 0.9,
        top_p: 0.95,
      })
      expect(requestFor({ ...c, temperature: 0, top_p: 0.75 }, pair.user).body).toMatchObject({
        messages: [user],
        temperature: 0,
        top_p: 0.75,
      })
    },
  )

  it('uses top-level Claude and Gemini instructions only for paired input', () => {
    const claude = { ...preset('Claude'), model: 'claude-sonnet-4-6' }
    expect(requestFor(claude, pair).body).toMatchObject({
      system: pair.system,
      messages: [user],
      temperature: 0.9,
    })
    expect(requestFor(claude, pair.user).body).not.toHaveProperty('system')
    expect(requestFor(claude, pair).body).not.toHaveProperty('top_p')
    expect(requestFor({ ...claude, model: 'claude-haiku-4-5' }, pair).body).toHaveProperty(
      'temperature',
      0.9,
    )
    for (const model of ['claude-opus-4-7', 'claude-sonnet-5', 'claude-mythos-preview']) {
      const { body } = requestFor({ ...claude, model }, pair)
      expect(body).not.toHaveProperty('temperature')
      expect(body).not.toHaveProperty('top_p')
    }
    const gemini = { ...preset('Gemini'), model: 'gemini-2.5-flash' }
    expect(requestFor(gemini, pair).body).toMatchObject({
      systemInstruction: { parts: [{ text: pair.system }] },
      contents: [{ role: 'user', parts: [{ text: pair.user }] }],
      generationConfig: { temperature: 0.9, topP: 0.95 },
    })
    expect(requestFor(gemini, pair.user).body).not.toHaveProperty('systemInstruction')
    const reasoning = requestFor({ ...gemini, effort: 'medium' }, pair)
    expect(reasoning.body).not.toHaveProperty('generationConfig.temperature')
    expect(reasoning.body).not.toHaveProperty('generationConfig.topP')
  })
})

describe('dynamic /models API parsing, caching, and error fallback', () => {
  it('parses OpenAI-compatible, Claude, and Gemini /models responses accurately', () => {
    expect(
      parseModelsResponse('OpenAI', {
        data: [{ id: 'gpt-4o' }, { id: 'gpt-4o-mini' }, { id: 'gpt-4o' }],
      }),
    ).toEqual(['gpt-4o', 'gpt-4o-mini'])

    expect(
      parseModelsResponse('Claude', {
        data: [{ id: 'claude-sonnet-4-6' }, { id: 'claude-3-5-haiku-latest' }],
      }),
    ).toEqual(['claude-3-5-haiku-latest', 'claude-sonnet-4-6'])

    expect(
      parseModelsResponse('Gemini', {
        models: [
          {
            name: 'models/gemini-2.5-flash',
            supportedGenerationMethods: ['generateContent', 'countTokens'],
          },
          {
            name: 'models/text-embedding-004',
            supportedGenerationMethods: ['embedContent'],
          },
          {
            name: 'models/gemini-2.5-pro',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      }),
    ).toEqual(['gemini-2.5-flash', 'gemini-2.5-pro'])
  })

  it('fetches models via provider headers and CORS proxy, and caches by provider + baseUrl', async () => {
    const net = vi.fn(async (_url: string, _init?: RequestInit) => {
      void _url
      void _init
      return Response.json({
        data: [{ id: 'deepseek-reasoner' }, { id: 'deepseek-chat' }],
      })
    })
    vi.stubGlobal('fetch', net)

    const cfg = { ...preset('DeepSeek'), apiKey: 'sk-ds' }
    const res = await fetchModels(cfg, 'https://proxy.example.workers.dev', new AbortController().signal)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.models).toEqual(['deepseek-chat', 'deepseek-reasoner'])
      expect(res.fromCache).toBe(false)
    }
    expect(net).toHaveBeenCalledTimes(1)
    expect(net.mock.calls[0][0]).toBe('https://proxy.example.workers.dev/')
    const init = net.mock.calls[0][1] as RequestInit
    expect(init.method).toBe('GET')
    expect((init.headers as Record<string, string>)['X-Target-URL']).toBe(
      'https://api.deepseek.com/models',
    )
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-ds')

    // Session cache stores the result by provider + baseUrl
    expect(getCachedModels('DeepSeek', cfg.baseUrl)).toEqual(['deepseek-chat', 'deepseek-reasoner'])

    // Gemini uses x-goog-api-key and strips models/
    const gemNet = vi.fn(async (_url: string, _init?: RequestInit) => {
      void _url
      void _init
      return Response.json({
        models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }],
      })
    })
    vi.stubGlobal('fetch', gemNet)
    const gemRes = await fetchModels(
      { ...preset('Gemini'), apiKey: 'gk-123' },
      '',
      new AbortController().signal,
    )
    expect(gemRes.ok).toBe(true)
    if (gemRes.ok) expect(gemRes.models).toEqual(['gemini-2.5-flash'])
    expect((gemNet.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      'x-goog-api-key': 'gk-123',
    })

    // Claude uses x-api-key + anthropic-version
    const claudeNet = vi.fn(async (_url: string, _init?: RequestInit) => {
      void _url
      void _init
      return Response.json({ data: [{ id: 'claude-sonnet-4-6' }] })
    })
    vi.stubGlobal('fetch', claudeNet)
    const claudeRes = await fetchModels(
      { ...preset('Claude'), apiKey: 'ak-123' },
      '',
      new AbortController().signal,
    )
    expect(claudeRes.ok).toBe(true)
    expect((claudeNet.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      'x-api-key': 'ak-123',
      'anthropic-version': '2023-06-01',
    })
  })

  it('classifies /models fetch failures (401, 404, CORS) and guides fallback to manual input', async () => {
    const cfg = { ...preset('OpenAI'), apiKey: 'sk-bad' }

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Unauthorized', { status: 401 })),
    )
    const r401 = await fetchModels(cfg, '', new AbortController().signal)
    expect(r401.ok).toBe(false)
    if (!r401.ok) {
      expect(r401.code).toBe('auth')
      expect(r401.message).toContain('手动输入')
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Not Found', { status: 404 })),
    )
    const r404 = await fetchModels(cfg, '', new AbortController().signal)
    expect(r404.ok).toBe(false)
    if (!r404.ok) {
      expect(r404.code).toBe('not_found')
      expect(r404.message).toContain('/models')
      expect(r404.message).toContain('手动输入')
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    const rCors = await fetchModels(cfg, '', new AbortController().signal)
    expect(rCors.ok).toBe(false)
    if (!rCors.ok) {
      expect(rCors.code).toBe('network')
      expect(rCors.message).toContain('CORS')
      expect(rCors.message).toContain('手动输入')
    }
  })
})

describe('tiered connection diagnostics and empty Model ID validation', () => {
  it('classifies 401/403 auth errors, 404 model/baseUrl errors, 429 rate limits, and network/CORS errors', () => {
    const d401 = diagnoseDetail(401, 'Unauthorized')
    expect(d401.code).toBe('auth')
    expect(d401.message).toMatch(/401|密钥|Key/)

    const d403 = diagnoseDetail(403, 'Forbidden')
    expect(d403.code).toBe('auth')
    expect(d403.message).toMatch(/403|权限/)

    const d404 = diagnoseDetail(404, 'Not Found')
    expect(d404.code).toBe('not_found')
    expect(d404.message).toContain('/v1')
    expect(d404.message).toContain('Model')

    const d429 = diagnoseDetail(429, 'rate limit exceeded')
    expect(d429.code).toBe('rate_limit')
    expect(d429.message).toMatch(/429|限流|额度/)

    const dNet = diagnoseDetail(0, '')
    expect(dNet.code).toBe('network')
    expect(dNet.message).toContain('CORS')
    expect(diagnose(0, '')).toBe(dNet.message)
  })

  it('blocks testConnection immediately when Model ID is empty', async () => {
    const net = vi.fn()
    vi.stubGlobal('fetch', net)
    const cfg = { ...preset('OpenAI'), apiKey: 'sk-test', model: '' }
    const res = await testConnection(cfg, '', new AbortController().signal)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.message).toContain('Model ID')
    expect(net).not.toHaveBeenCalled()
  })

  it('returns immediate structured failure from testConnection on 429 and TypeError without waiting for retries', async () => {
    const cfg = { ...preset('OpenAI'), apiKey: 'sk-test', model: 'gpt-4o-mini' }
    const fetch429 = vi.fn(async () => new Response('quota exceeded', { status: 429 }))
    vi.stubGlobal('fetch', fetch429)
    const r429 = await testConnection(cfg, '', new AbortController().signal)
    expect(r429.ok).toBe(false)
    if (!r429.ok) expect(r429.code).toBe('rate_limit')
    expect(fetch429).toHaveBeenCalledTimes(1)

    const fetchCors = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    vi.stubGlobal('fetch', fetchCors)
    const rCors = await testConnection(cfg, '', new AbortController().signal)
    expect(rCors.ok).toBe(false)
    if (!rCors.ok) {
      expect(rCors.code).toBe('network')
      expect(rCors.message).toContain('CORS')
    }
  })
})
