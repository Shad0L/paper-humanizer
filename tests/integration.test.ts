import 'fake-indexeddb/auto'
import { it, expect, vi, afterEach } from 'vitest'
import { init, openDocument, pause, start, useDesk, saveSettings, structure } from '../src/store'
import { chosen } from '../src/core/types'
import { parseText } from '../src/core/parser'
import { preset } from '../src/core/llm/reasoning'
import { mask } from '../src/core/mask'
afterEach(() => vi.unstubAllGlobals())
const reply = (content: string) => Response.json({ choices: [{ message: { content } }] })
it('routes structure and rewriting separately with protected content', async () => {
  await init()
  await openDocument(parseText('实验设计\n样本组[1]。'))
  saveSettings({
    ...useDesk.getState().settings,
    reuseRewriteForStructure: false,
    routes: {
      structure: { ...preset('DeepSeek'), model: 'deepseek-chat' },
      rewrite: { ...preset('OpenAI'), model: 'gpt-4o-mini' },
    },
  })
  const network = vi
    .fn()
    .mockResolvedValueOnce(
      reply('{"cover":[],"headings":[{"start":1,"level":1,"section":"methodology"}],"references":[]}'),
    )
    .mockResolvedValueOnce(reply('<rewritten>实验组[[CITE_1]]。</rewritten>'))
    .mockResolvedValueOnce(reply('<rewritten>对照组[[CITE_1]]。</rewritten>'))
  vi.stubGlobal('fetch', network)
  await structure()
  await start(['p1'])
  expect(network.mock.calls[0][0]).toContain('api.deepseek.com')
  expect(network.mock.calls[1][0]).toContain('api.openai.com')
  expect(JSON.parse(network.mock.calls[0][1].body).temperature).toBe(0.1)
  expect(JSON.parse(network.mock.calls[1][1].body).temperature).toBe(0.9)
  expect(network).toHaveBeenCalledTimes(3)
  expect(network.mock.calls[1][1].body).not.toContain('样本组[1]')
  const b = useDesk.getState().doc.blocks[1]
  expect(b.section).toBe('methodology')
  expect(chosen(b)).toBe('对照组[1]。')
})
it('uses the preceding audited result and isolates classification sampling on a shared route', async () => {
  const settings = useDesk.getState().settings
  saveSettings({
    ...settings,
    reuseRewriteForStructure: true,
    routes: { ...settings.routes, rewrite: { ...preset('OpenAI'), model: 'test', temperature: 0.7 } },
  })
  await openDocument(parseText('首段原稿。\n次段原稿。'))
  const network = vi
    .fn()
    .mockResolvedValueOnce(reply('{"cover":[],"headings":[],"references":[]}'))
    .mockResolvedValueOnce(reply('<rewritten>首段初稿。</rewritten>'))
    .mockResolvedValueOnce(reply('<rewritten>首段终稿。</rewritten>'))
    .mockResolvedValueOnce(reply('<rewritten>次段初稿。</rewritten>'))
    .mockResolvedValueOnce(reply('<rewritten>次段终稿。</rewritten>'))
  vi.stubGlobal('fetch', network)
  await structure()
  await start(['p0', 'p1'])
  expect(network.mock.calls.map(([, init]) => JSON.parse(init.body).temperature)).toEqual([
    0.1, 0.7, 0.7, 0.7, 0.7,
  ])
  expect(network.mock.calls[3][1].body).toContain('首段终稿。')
  expect(useDesk.getState().doc.blocks.map(chosen)).toEqual(['首段终稿。', '次段终稿。'])
})
it('resumes aborted tasks without duplicating finished versions', async () => {
  await openDocument(parseText('甲\n乙\n丙'))
  saveSettings({ ...useDesk.getState().settings, concurrency: 1, secondPassAudit: false })
  const network = vi
    .fn()
    .mockResolvedValueOnce(reply('<rewritten>一</rewritten>'))
    .mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_r, reject) => {
          init.signal!.addEventListener('abort', () => reject(Error('abort')))
        }),
    )
    .mockResolvedValueOnce(reply('<rewritten>二</rewritten>'))
    .mockResolvedValueOnce(reply('<rewritten>三</rewritten>'))
  vi.stubGlobal('fetch', network)
  const request = start(['p0', 'p1', 'p2'])
  await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(2))
  pause()
  await request
  expect(useDesk.getState().tasks.map((t) => t.state)).toEqual(['done', 'queued', 'queued'])
  await start()
  expect(useDesk.getState().doc.blocks.map(chosen)).toEqual(['一', '二', '三'])
  expect(useDesk.getState().doc.blocks.every((b) => b.versions.length === 1)).toBe(true)
})
it('protects decimal statistics without swallowing English word endings', () => {
  const m = mask('in 2023, p <= .05 and χ² = 8.10')
  expect(m.entries.map((e) => e.value)).toEqual(['2023', 'p <= .05', 'χ² = 8.10'])
})
