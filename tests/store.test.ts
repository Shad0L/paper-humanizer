import 'fake-indexeddb/auto'
import { it, expect, vi } from 'vitest'
import { init, openDocument, addVersion, useDesk, recover, library, sourceData } from '../src/store'
import { parseText } from '../src/core/parser'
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
