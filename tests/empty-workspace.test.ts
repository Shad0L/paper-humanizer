import 'fake-indexeddb/auto'
import { beforeEach, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import Dexie from 'dexie'
import { App } from '../src/components/App'
import { parseText } from '../src/core/parser'
import { init, useDesk, library, load, remove, openDocument, saveSettings } from '../src/store'

const db = new Dexie('paper-humanizer-db')
const saved = () => vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))

beforeEach(async () => {
  await init()
  await saved()
  await db.open()
  for (const table of db.tables) await table.clear()
})

it('offers upload and paste on first launch without persisting an empty document', async () => {
  await init()
  const container = document.createElement('div')
  const root = createRoot(container)
  flushSync(() => root.render(createElement(App)))
  expect(container.textContent).toContain('上传文档')
  expect(container.textContent).toContain('粘贴文本')
  expect(container.textContent).not.toContain('开始全篇')
  root.unmount()
  saveSettings({ ...useDesk.getState().settings, tolerance: 8 })
  await saved()
  expect(await db.table('sessions').count()).toBe(0)
  expect(await db.table('prefs').get('current')).toBeUndefined()
  expect((await db.table('prefs').get('settings')).tolerance).toBe(8)
})

it('restores real work and returns to an empty workspace after deleting the last document', async () => {
  const doc = parseText('用户正文')
  await openDocument(doc)
  await saved()
  await init()
  expect(useDesk.getState().doc).toEqual(doc)
  await remove(doc.id)
  await saved()
  await init()
  expect(useDesk.getState().doc.blocks).toEqual([])
  expect(await library()).toEqual([])
})

it('skips the old built-in document without losing other local documents or user edits', async () => {
  const doc = parseText('用户正文')
  const legacy = { ...parseText('旧版内容'), id: 'demo' }
  legacy.blocks[0].versions.push({ text: '旧版改写', label: '示例改写', created: 1 })
  await db.table('sessions').bulkPut([
    { doc, tasks: [] },
    { doc: legacy, tasks: [] },
  ])
  await db.table('prefs').put(legacy.id, 'current')
  await init()
  await saved()
  expect(useDesk.getState().doc.blocks).toEqual([])
  expect(await library()).toEqual([doc])
  legacy.blocks[0].versions.push({ text: '我的改写', label: '手动编辑', created: 2 })
  await db.table('sessions').put({ doc: legacy, tasks: [] })
  expect(await library()).toContainEqual(legacy)
  await load(legacy.id)
  expect(useDesk.getState().doc.blocks[0].versions.at(-1)?.text).toBe('我的改写')
})
