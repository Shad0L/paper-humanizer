import { afterEach, expect, it, vi } from 'vitest'
const path = '../worker/cors-proxy.js'
const proxy = (await import(path)).default as {
  fetch: (request: Request, env: Record<string, string>) => Promise<Response>
}
const origin = 'https://shad0l.github.io'
const target = 'https://api.openai.com/v1/chat/completions'
function call(url = target, method = 'POST') {
  return proxy.fetch(
    new Request('https://proxy.example', {
      method,
      headers: { Origin: origin, 'X-Target-URL': url, Authorization: 'Bearer test', Cookie: 'bogus' },
    }),
    {},
  )
}
afterEach(() => vi.unstubAllGlobals())
it('handles CORS preflight and blocks destinations outside the allowlist', async () => {
  const net = vi.fn()
  vi.stubGlobal('fetch', net)
  const preflight = await call(target, 'OPTIONS')
  expect(preflight.status).toBe(204)
  expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin)
  expect((await call('https://example.org/')).status).toBe(403)
  expect(net).not.toHaveBeenCalled()
})
it('forwards the response stream and status, omitting browser cookies', async () => {
  const net = vi
    .fn()
    .mockResolvedValue(
      new Response('data: test', { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    )
  vi.stubGlobal('fetch', net)
  const res = await call()
  expect(net.mock.calls[0][0].href).toBe(target)
  expect(net.mock.calls[0][1].headers.get('Cookie')).toBe(null)
  expect(net.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer test')
  expect(res.headers.get('content-type')).toBe('text/event-stream')
  expect(await res.text()).toBe('data: test')
})
it('forwards GET /models requests through the allowlisted proxy without cookies', async () => {
  const modelsTarget = 'https://api.openai.com/v1/models'
  const net = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'gpt-4o-mini' }] }))
  vi.stubGlobal('fetch', net)
  const res = await call(modelsTarget, 'GET')
  expect(res.status).toBe(200)
  expect(net.mock.calls[0][0].href).toBe(modelsTarget)
  expect(net.mock.calls[0][1].method).toBe('GET')
  expect(net.mock.calls[0][1].body).toBeUndefined()
  expect(net.mock.calls[0][1].headers.get('Cookie')).toBe(null)
})
