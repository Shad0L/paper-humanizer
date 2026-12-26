import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import JSZip from 'jszip'
import { afterEach, expect, it, vi } from 'vitest'
import { localStructure, parseDocx, parseFile, parseText } from '../src/core/parser'
import { W } from '../src/core/parser/word'
import { groupOutlineBlocks } from '../src/core/workflow'
import { applyStructure, buildSkeleton } from '../src/core/llm/skeleton'
import { chosen } from '../src/core/types'
import {
  init,
  load,
  openDocument,
  pause,
  saveSettings,
  setHeading,
  structure,
  useDesk,
} from '../src/store'
import { COPY } from '../src/config/copy'

const lines = [
  ['姓名：李明', 18],
  ['2025-06-01', 18],
  ['旧日时光', 18],
  ['第一段正文。', 12],
  ['重新出发', 14],
  ['第二段正文。', 12],
  ['第三段正文。', 12],
  ['第四段正文。', 12],
  ['长段正文'.repeat(20), 18],
  ['[1] Chen, 2020', 18],
  ['这是一句话。', 18],
] as const

it.each(['docx', 'pdf'])('detects styled chapters without heading styles in %s', async (source) => {
  const zip = new JSZip()
  const xml = lines
    .map(
      ([text, size]) =>
        '<w:p><w:pPr>' +
        (size > 12 ? '<w:jc w:val="center"/><w:spacing w:before="240"/>' : '') +
        '</w:pPr><w:r><w:rPr><w:sz w:val="' +
        size * 2 +
        '"/>' +
        (size > 12 ? '<w:b/>' : '') +
        '</w:rPr><w:t>' +
        text +
        '</w:t></w:r></w:p>',
    )
    .join('')
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="' + W + '"><w:body>' + xml + '</w:body></w:document>',
  )
  const items = lines.map(([str, height]) => ({
    str,
    height,
    transform: [height, 0, 0, height, 0, 0],
    fontName: height > 12 ? 'SimHei' : 'Song',
    hasEOL: true,
  }))
  vi.doMock('pdfjs-dist', () => ({
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({ getTextContent: async () => ({ items, styles: {} }) }),
        destroy: vi.fn(),
      }),
    }),
  }))
  const { blocks } =
    source === 'docx'
      ? await parseDocx(await zip.generateAsync({ type: 'arraybuffer' }), 'x.docx')
      : (await parseFile({ name: 'x.pdf', arrayBuffer: async () => new ArrayBuffer(1) } as File)).doc
  expect(blocks.filter((b) => b.isHeading).map((b) => [b.original, b.headingLevel])).toEqual([
    ['旧日时光', 1],
    ['重新出发', 2],
  ])
  expect(blocks[4].style).toMatchObject({ fontSize: 14, boldRatio: 1 })
  if (source === 'docx')
    expect(blocks[2].style).toMatchObject({ jc: 'center', spacing: { before: 240 } })
  for (const i of [0, 1, 9]) expect(blocks[i]).toMatchObject({ locked: true, selected: false })
  expect(blocks[8].locked).toBe(false)
})

it('keeps repeated titles separate, uses heading levels and exits abstract at keywords', () => {
  const doc = parseText(
    '摘要：测试。\n【关键词】数学\n这里是正文。\n一、曾经的我\n（一）斐波那契数列\n内容。\n（一）斐波那契数列\n四、结语',
  )
  expect(doc.blocks[2].section).toBe('other')
  const roots = groupOutlineBlocks(doc.blocks)
  expect(roots.slice(1).map((g) => g.title)).toEqual(['一、曾经的我', '四、结语'])
  expect(roots[1].children.map((g) => g.first)).toEqual([4, 6])
  expect(roots[1].list).toHaveLength(4)
  expect(roots[2].section).toBe('conclusion')
})

it('restores legacy IndexedDB data, persists manual splits and merges without reviving old headings', async () => {
  await init()
  const db = new Dexie('paper-humanizer-db')
  await db.open()
  const doc = {
    id: 'legacy',
    name: 'old',
    source: 'paste',
    blocks: ['一、开篇', '中间段。', '尾声', '后文。'].map((original, i) => ({
      blockId: 'p' + i,
      original,
      section: '方法',
      style: i ? { headingTitle: '一、开篇' } : { heading: 1 },
      locked: !i,
      selected: !!i,
      versions: [{ text: '已改写', created: 1, label: '手动' }],
      active: 0,
    })),
  }
  await db.table('sessions').put({ doc, tasks: [] })
  await load(doc.id)
  const blocks = () => useDesk.getState().doc.blocks
  const refresh = async () => {
    await vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))
    await init()
  }
  expect(blocks()[0]).toMatchObject({ isHeading: true, headingLevel: 1, section: 'methodology' })
  setHeading('p2', 2)
  await refresh()
  expect(groupOutlineBlocks(blocks())[0].children[0].title).toBe('尾声')
  expect(blocks()[2]).toMatchObject({ locked: true, selected: false })
  setHeading('p2', undefined)
  await refresh()
  expect(groupOutlineBlocks(blocks())[0].children).toHaveLength(0)
  expect(blocks()[2]).toMatchObject({ isHeading: false, locked: false, selected: true })
  setHeading('p0', undefined)
  await refresh()
  expect(blocks()[0].isHeading).toBe(false)
  expect(blocks().map(chosen)).toEqual(Array(4).fill('已改写'))
  expect(blocks().every((b) => b.section === 'methodology')).toBe(true)
  db.close()
})

const plan = {
  cover: [1],
  headings: [
    { start: 2, level: 1, section: 'introduction' },
    { start: 4, level: 2, section: 'methodology' },
  ],
  references: [5],
}
const reply = (data: unknown) =>
  Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock('pdfjs-dist')
})

it('sends one numbered preview per nonempty paragraph once, maps sparse source IDs, and never resends on reload', async () => {
  await init()
  const settings = useDesk.getState().settings
  const network = vi.fn().mockResolvedValueOnce(reply(plan))
  vi.stubGlobal('fetch', network)
  const doc = parseText(
    [
      '论文题目',
      '',
      '起点',
      '🧪'.repeat(50) + '不要发送'.repeat(150),
      '路径',
      '资料',
      ...Array(60).fill('正文。'.repeat(160)),
    ].join('\n'),
  )
  saveSettings({
    ...settings,
    autoStructure: true,
    reuseRewriteForStructure: true,
    routes: {
      ...settings.routes,
      rewrite: { ...settings.routes.rewrite, apiKey: 'test', model: 'test' },
    },
  })
  await openDocument(doc)
  await vi.waitFor(() => expect(useDesk.getState().status).toBe('idle'))
  expect(network).toHaveBeenCalledTimes(1)
  const body = network.mock.calls[0][1].body
  expect(body).toContain('[65]')
  expect(body).toContain('🧪'.repeat(50))
  expect(body).not.toContain('不要发送')
  expect(body.length).toBeLessThan(JSON.stringify(doc.blocks.map((b) => b.original)).length / 3)
  const { blocks } = useDesk.getState().doc
  expect(blocks[0].locked).toBe(true)
  expect(blocks[1]).toMatchObject({ blockId: 'p2', isHeading: true, headingLevel: 1, locked: true })
  expect(blocks[2].section).toBe('introduction')
  expect(blocks[3]).toMatchObject({ isHeading: true, headingLevel: 2, section: 'methodology' })
  expect(blocks[4]).toMatchObject({ section: 'references', locked: true, selected: false })
  await vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))
  await load(doc.id)
  saveSettings({ ...useDesk.getState().settings, autoStructure: false })
  await openDocument(parseText('不发送。'))
  expect(network).toHaveBeenCalledTimes(1)
  saveSettings(settings)
})

it('rejects malformed, ambiguous or out-of-range responses atomically and handles cancellation', async () => {
  const doc = parseText('一、开篇\n这里是正文。\n结语\n最后一段。\n[1] Li, 2020')
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  await openDocument(doc)
  expect(network).not.toHaveBeenCalled()
  const settings = useDesk.getState().settings
  saveSettings({
    ...settings,
    reuseRewriteForStructure: false,
    routes: { ...settings.routes, structure: { ...settings.routes.structure, model: 'test' } },
  })
  let requests = 0
  for (const data of [
    null,
    { ...plan, cover: [0] },
    { ...plan, cover: [6] },
    { ...plan, cover: [2] },
    { ...plan, extra: true },
    { ...plan, headings: [{ start: 1, level: 4, section: 'other' }] },
    { ...plan, headings: [{ start: 1, level: 1, section: 'invalid' }] },
    { ...plan, headings: [{ start: 6, level: 1, section: 'other' }] },
    'bad',
  ]) {
    network.mockResolvedValueOnce(
      data === 'bad' ? Response.json({ choices: [{ message: { content: '{' } }] }) : reply(data),
    )
    await structure()
    expect(network).toHaveBeenCalledTimes(++requests)
    expect(useDesk.getState().doc.blocks).toEqual(doc.blocks)
    expect(useDesk.getState().notice).toBe(COPY.workspace.structureFallback)
  }
  network.mockRejectedValueOnce(new TypeError('offline'))
  await structure()
  expect(useDesk.getState().doc.blocks).toEqual(doc.blocks)
  expect(network).toHaveBeenCalledTimes(++requests)
  network.mockResolvedValueOnce(reply(plan))
  const pending = structure()
  expect(network).toHaveBeenCalledTimes(++requests)
  pause()
  expect(network.mock.calls.at(-1)![1].signal.aborted).toBe(true)
  await pending
  saveSettings(settings)
  expect(useDesk.getState().doc.blocks).toEqual(doc.blocks)
})

it('uses relative display sizes for small body fonts and rejects numbered prose', () => {
  const structure = localStructure(
    [
      ['卷首', 18],
      ['正文内容。', 10.5],
      ['转折', 14],
      ['仍是正文。', 10.5],
      ['1. 引言部分的第一段正文。', 18],
    ].map(([text, size]) => ({
      original: String(text),
      style: {
        fontSize: Number(size),
        boldRatio: size === 10.5 ? 0 : 1,
        jc: size === 10.5 ? 'left' : 'center',
      },
    })),
  )
  expect(structure.map((b) => b.headingLevel)).toEqual([1, undefined, 2, undefined, undefined])
})

it('recognizes multi-level numbering and preserves explicit Markdown headings', () => {
  const { blocks } = parseText('第一章 起点\n1.出发\n1.1路线\n1.1.1细节\n## 为什么选择这条路？', 'md')
  expect(blocks.map((b) => b.headingLevel)).toEqual([1, 1, 2, 3, 2])
})

it('applies keyword and abstract limits to local and model classifications', () => {
  const { blocks } = parseText('摘要\n简短摘要内容。关键词：算法\n这是普通正文。\n引言\n下文。')
  const model = applyStructure(
    blocks,
    JSON.stringify({
      cover: [],
      references: [],
      headings: [
        { start: 1, section: 'abstract', level: 1 },
        { start: 4, section: 'introduction', level: 1 },
      ],
    }),
  )
  for (const list of [blocks, model]) expect(list[2].section).toBe('other')
  const preview = buildSkeleton([
    { ...blocks[0], style: { fontSize: 14, boldRatio: 1, jc: 'center' } },
    { ...blocks[2], original: 'Title\nnext ' + '1 '.repeat(50) },
  ])
  expect(preview.split('\n')).toHaveLength(2)
  expect(preview).toContain('[1] (H1/14pt/加粗/居中) 摘要')
  expect(Array.from(preview.split('\n')[1].slice(4)).length).toBeLessThanOrEqual(50)
})

it('keeps local structure on empty model output and respects explicit corrections', () => {
  const { blocks } = parseText('# 概述\n正文。\n另起一节\n内容。', 'md')
  expect(() =>
    applyStructure(blocks, JSON.stringify({ headings: [], cover: [], references: [] })),
  ).toThrow()
  blocks[2] = {
    ...blocks[2],
    manualHeading: true,
    isHeading: true,
    headingLevel: 2,
    locked: true,
    selected: false,
  }
  const updated = applyStructure(
    blocks,
    JSON.stringify({
      cover: [],
      references: [],
      headings: [{ start: 1, level: 1, section: 'methodology' }],
    }),
  )
  expect(updated[2]).toEqual(blocks[2])
  expect(updated[1].section).toBe('methodology')
})
