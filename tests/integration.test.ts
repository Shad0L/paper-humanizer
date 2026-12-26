import 'fake-indexeddb/auto'
import { it, expect, vi, afterEach } from 'vitest'
import { init, openDocument, pause, start, useDesk, saveSettings, structure } from '../src/store'
import { chosen } from '../src/core/types'
import { parseText } from '../src/core/parser'
import { preset } from '../src/core/llm/reasoning'
import { rewrite } from '../src/core/llm/scheduler'
import { mask } from '../src/core/mask'
import { profiles } from '../src/prompts'
afterEach(() => vi.unstubAllGlobals())
const reply = (content: string) => Response.json({ choices: [{ message: { content } }] })

function mockRewrite(original: string, outputs: string[], profile = profiles[0]) {
  const block = parseText(original).blocks[0]
  const network = vi.fn()
  for (const output of outputs)
    network.mockResolvedValueOnce(reply('<rewritten>' + output + '</rewritten>'))
  vi.stubGlobal('fetch', network)
  const route = { ...preset('OpenAI'), model: 'test' }
  const result = rewrite(
    block,
    { blockId: block.blockId, instruction: '改写', state: 'running' },
    {
      ...useDesk.getState().settings,
      routes: { rewrite: route, structure: route },
      prompt: profile,
      terms: [],
      secondPassAudit: true,
    },
    new AbortController().signal,
    () => {},
  )
  return { block, network, result }
}

it.each([
  ['摘要：', '数学与审美[2]。', '审美与数学[[CITE_1]]。'],
  ['摘 要 ：  ', '数学与审美[2]。', '审美与数学[[CITE_1]]。'],
  ['Abstract: ', 'We measured 8 states.', 'We assessed [[STAT_1]] states.'],
])('restores %s exactly once across both passes', async (prefix, body, draft) => {
  const { block, network, result } = mockRewrite(prefix + body, [draft, prefix + draft])
  const { text } = await result
  expect(text).toBe(prefix + draft.replace('[[CITE_1]]', '[2]').replace('[[STAT_1]]', '8'))
  expect(block.original).toBe(prefix + body)
  mask(block.original).validate(text)
  expect(network).toHaveBeenCalledTimes(2)
  for (const [, init] of network.mock.calls) {
    const user = JSON.parse(init.body).messages[1].content
    expect(user).not.toContain(prefix + mask(body).masked)
    expect(user).not.toContain(prefix + draft)
  }
})

it('retries a node subject once with a correction, then discards an invalid audit', async () => {
  const { network, result } = mockRewrite('群的不变量[[OBJECT_1]]。', [
    '[[NODE_1]]群的不变量。',
    '保留不变量[[NODE_1]]。',
    '前文。[[NODE_1]] 给出。',
  ])
  expect((await result).text).toBe('保留不变量[[OBJECT_1]]。')
  expect(network).toHaveBeenCalledTimes(3)
  expect(JSON.parse(network.mock.calls[1][1].body).messages[1].content).toContain('误作主语')
  expect(JSON.parse(network.mock.calls[2][1].body).messages[1].content).toContain('【待检段落】')
})
it('stops after a second invalid node placement', async () => {
  const invalid = '[[NODE_1]]移到了段首。'
  const { network, result } = mockRewrite('群的不变量[[OBJECT_1]]。', [invalid, invalid])
  await expect(result).rejects.toThrow(/误作主语/)
  expect(network).toHaveBeenCalledTimes(2)
})

it.each([
  ['实验支持假设。', '数据支持推断。', '综上所述成立。', 0],
  ['实验支持假设。', '由此支持推断。', '由此由此推断。', 0],
  ['实验支持假设。', '数据印证推断。', '实验支持假设。', 0],
  ['Tests support this.', 'Data suggest this.', 'Moreover, results agree.', 1],
])(
  'keeps a better first draft when the audit regresses to %s / %s / %s',
  async (source, draft, audit, index) => {
    const { network, result } = mockRewrite(source, [draft, audit], profiles[index])
    expect((await result).text).toBe(draft)
    expect(network).toHaveBeenCalledTimes(2)
  },
)
it('allows an audit closer to the original when it removes a banned phrase', async () => {
  const source = '实验支持假设。'
  const { result } = mockRewrite(source, ['由此支持推断。', source])
  expect((await result).text).toBe(source)
})
it('does not match a banned English word inside another word', async () => {
  const audit = 'Findings underscored discrepancies.'
  const { result } = mockRewrite(
    'We tracked errors.',
    ['They measured differences.', audit],
    profiles[1],
  )
  expect((await result).text).toBe(audit)
})
it.each([
  ['abczyxwvutsrqponmlkjihgfed', false],
  ['abzyxwvutsrqponmlkjihgfedc', true],
] as const)('applies the inclusive 8-point Dice threshold to %s', async (audit, accepted) => {
  // 25 unique pairs each. The draft shares none, the audits share 2 and 1 respectively.
  const draft = 'zyxwvutsrqponmlkjihgfedcba'
  const { result } = mockRewrite('abcdefghijklmnopqrstuvwxyz', [draft, audit])
  expect((await result).text).toBe(accepted ? audit : draft)
})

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
