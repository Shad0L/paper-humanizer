// Cloudflare Workers ES module. This script uses no storage or logging.
const hosts = new Set([
  'api.openai.com', 'api.anthropic.com', 'generativelanguage.googleapis.com',
  'api.deepseek.com', 'api.x.ai', 'api.moonshot.cn', 'api.moonshot.ai'
])
const forward = ['content-type', 'authorization', 'x-api-key', 'anthropic-version',
  'anthropic-dangerous-direct-browser-access', 'x-goog-api-key']
export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || 'https://shad0l.github.io'
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': [...forward, 'x-target-url'].join(', '),
      'Access-Control-Expose-Headers': 'Retry-After',
      'Cache-Control': 'no-store', 'Vary': 'Origin'
    }
    const reply = (status) => new Response(null, {status, headers: cors})
    if (request.headers.get('Origin') !== origin) return reply(403)
    if (request.method === 'OPTIONS') return reply(204)
    if (request.method !== 'POST' && request.method !== 'GET') return reply(405)
    let target
    try { target = new URL(request.headers.get('X-Target-URL')) }
    catch { return reply(400) }
    if (target.protocol !== 'https:' || target.port || target.username ||
        target.password || !hosts.has(target.hostname)) return reply(403)
    const headers = new Headers()
    for (const key of forward)
      if (request.headers.has(key)) headers.set(key, request.headers.get(key))
    try {
      const upstream = await fetch(target, {
        method: request.method,
        headers,
        ...(request.method === 'POST' ? { body: request.body } : {}),
        redirect: 'error',
      })
      const output = new Headers(cors)
      for (const key of ['content-type', 'retry-after'])
        if (upstream.headers.has(key)) output.set(key, upstream.headers.get(key))
      return new Response(upstream.body, {status: upstream.status, headers: output})
    } catch { return reply(502) }
  }
}
