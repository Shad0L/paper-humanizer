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
    .mockResolvedValueOnce(reply('{"cover":[],"headings":[{"start":1,"level":1,"section":"methodology"}],"references":[]}'))
    .mockResolvedValueOnce(reply('<rewritten>实验组[[CITE_1]]。</rewritten>'))
  vi.stubGlobal('fetch', network)
  await structure()
  await start(['p1'])
  expect(network.mock.calls[0][0]).toContain('api.deepseek.com')
  expect(network.mock.calls[1][0]).toContain('api.openai.com')
  expect(network.mock.calls[1][1].body).not.toContain('样本组[1]')
  const b = useDesk.getState().doc.blocks[1]
  expect(b.section).toBe('methodology')
  expect(chosen(b)).toBe('实验组[1]。')
})
it('resumes aborted tasks without duplicating finished versions', async () => {
  await openDocument(parseText('甲\n乙\n丙'))
  saveSettings({ ...useDesk.getState().settings, concurrency: 1 })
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
