import { it, expect, vi, afterEach } from 'vitest'
import { preset, reasoning, requestFor } from '../src/core/llm/reasoning'
import { complete, parseStream, extract, diagnose } from '../src/core/llm/gateway'
import { rewrite, schedule } from '../src/core/llm/scheduler'
import { parseText } from '../src/core/parser'
import { profiles } from '../src/prompts'
const signal = new AbortController().signal
const c = { ...preset('OpenAI'), model: 'gpt-5-mini' }
const settings = {
  routes: { structure: c, rewrite: c },
  proxy: '',
  concurrency: 2,
  terms: [],
  prompt: profiles[0],
  tolerance: 5,
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('maps reasoning without unsafe sampling parameters', () => {
  expect(requestFor({ ...c, effort: 'high', temperature: 1, top_p: 0.5 }, '').body).toMatchObject({
    reasoning_effort: 'high',
  })
  expect(requestFor({ ...c, effort: 'high', temperature: 1 }, '').body).not.toHaveProperty('temperature')
  const claude = requestFor({ ...preset('Claude'), model: 'claude-sonnet-4-6', effort: 'medium' }, 'test')
  expect(claude.headers['anthropic-dangerous-direct-browser-access']).toBe('true')
  expect(claude.body).toMatchObject({ thinking: { type: 'enabled', budget_tokens: 4096 } })
  expect(reasoning({ ...preset('Gemini'), model: 'gemini-2.5-flash' })).toMatchObject({
    thinkingConfig: { thinkingBudget: 0 },
  })
  expect(reasoning({ ...preset('DeepSeek'), model: 'deepseek-chat', effort: 'low' })).toEqual({
    model: 'deepseek-reasoner',
  })
  expect(reasoning({ ...preset('Kimi'), model: 'kimi-k2.5', effort: 'medium' })).toMatchObject({
    thinking: { type: 'enabled' },
  })
  expect(
    reasoning({ ...preset('Grok'), model: 'grok-4-1-fast-non-reasoning', effort: 'low' }),
  ).toMatchObject({
    model: 'grok-4-1-fast-reasoning',
  })
  expect(requestFor({ ...c, apiKey: 's' }, '', 'https://example.org').headers['X-Target-URL']).toMatch(
    /chat\/completions/,
  )
})
it('decodes byte-fragmented SSE and keeps all reasoning separate', async () => {
  const lines = [
    { choices: [{ delta: { reasoning_content: '思', content: '<rewritten>正' } }] },
    { delta: { type: 'thinking_delta', thinking: '考' } },
    {
      candidates: [
        { content: { parts: [{ thought: true, text: '过程' }, { text: '文</rewritten>' }] } },
      ],
    },
  ]
  const bytes = new TextEncoder().encode(
    lines.map((obj) => 'data: ' + JSON.stringify(obj) + '\r\n\r\n').join('') + 'data: [DONE]',
  )
  const body = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(new Uint8Array([byte]))
      controller.close()
    },
  })
  const result = await parseStream(new Response(body))
  expect(extract(result.text)).toBe('正文')
  expect(result.thought).toBe('思考过程')
  expect(() => extract('未完成')).toThrow()
})
function response(text: string) {
  return Response.json({ choices: [{ message: { content: '<rewritten>' + text + '</rewritten>' } }] })
}
it('requests a single repair even if still out of range', async () => {
  const fetcher = vi.fn(async () => response('短'))
  vi.stubGlobal('fetch', fetcher)
  const block = parseText('这是一段需要改写的正文。').blocks[0]
  const result = await rewrite(
    block,
    { blockId: block.blockId, state: 'running', instruction: '改写' },
    settings,
    signal,
    () => {},
  )
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(JSON.stringify(fetcher.mock.calls[1])).toContain('扩写')
  expect(result.text).toBe('短')
})
it('retries 429 and 5xx with exponential delays', async () => {
  vi.useFakeTimers()
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 429 }))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(response('成功'))
  vi.stubGlobal('fetch', fetcher)
  const req = complete(c, 'test', '', signal)
  await vi.advanceTimersByTimeAsync(2999)
  expect(fetcher).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect((await req).text).toContain('成功')
})
it('distinguishes credential, model and network failures', () => {
  expect(diagnose(400, 'API_KEY_INVALID')).toContain('Key')
  expect(diagnose(404, '')).toContain('Model')
  expect(diagnose(0, '')).toContain('CORS')
})
it('respects concurrency and stops dispatching after pause', async () => {
  let running = 0,
    peak = 0,
    calls = 0
  const stop = new AbortController()
  await schedule([1, 2, 3, 4], 2, stop.signal, async () => {
    peak = Math.max(peak, ++running)
    calls++
    await Promise.resolve()
    stop.abort()
    running--
  })
  expect([peak, calls]).toEqual([2, 2])
})
