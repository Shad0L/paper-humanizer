import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { it, expect, vi } from 'vitest'
import { init, openDocument, addVersion, useDesk, recover, library, sourceData } from '../src/store'
import { parseText } from '../src/core/parser'
it('fills missing preference fields while preserving explicit settings and zero temperature', async () => {
  await init()
  const defaults = useDesk.getState().settings
  expect(defaults).toMatchObject({
    settingsVersion: 3,
    tolerance: 15,
    concurrency: 1,
    secondPassAudit: true,
    routes: { rewrite: { temperature: 0.9 } },
  })
  await vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))
  const db = new Dexie('paper-humanizer-db')
  await db.open()
  try {
    const old = structuredClone(defaults)
    delete old.secondPassAudit
    delete old.routes.rewrite.temperature
    old.concurrency = 2
    old.tolerance = 5
    await db.table('prefs').put(old, 'settings')
    await init()
    expect(useDesk.getState().settings).toMatchObject({
      concurrency: 2,
      tolerance: 5,
      secondPassAudit: true,
      routes: { rewrite: { temperature: 0.9 } },
    })
    await vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))
    old.secondPassAudit = false
    old.routes.rewrite.temperature = 0
    await db.table('prefs').put(old, 'settings')
    await init()
    expect(useDesk.getState().settings).toMatchObject(old)
  } finally {
    db.close()
  }
})
it('saves snapshots and source separately and recovers only incomplete work', async () => {
  await init()
  const doc = parseText('原文')
  await openDocument(doc, new Uint8Array([3, 2]).buffer)
  addVersion(doc.blocks[0], '新稿', '改写')
  await vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))
  const stored = (await library()).find((d) => d.id === doc.id)!
  expect(stored.blocks[0].versions[0].text).toBe('新稿')
  expect((await sourceData(doc.id))?.byteLength).toBe(2)
  const state = recover({
    doc: stored,
    tasks: [
      { blockId: 'p0', state: 'running', instruction: '改写' },
      { blockId: 'p1', state: 'done', instruction: '改写' },
    ],
  })
  expect(state.status).toBe('paused')
  expect(state.tasks.map((t) => t.state)).toEqual(['queued', 'done'])
})
