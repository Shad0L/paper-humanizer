import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import Dexie from 'dexie'
import { App } from '../src/components/App'
import { COPY } from '../src/config/copy'
import { parseText } from '../src/core/parser'
import { preset } from '../src/core/llm/reasoning'
import { init, loadSample, openDocument, saveSettings, start, useDesk } from '../src/store'

const db = new Dexie('paper-humanizer-db')

let container: HTMLDivElement
let root: Root | null = null

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await init()
  await db.open()
  for (const table of db.tables) await table.clear()
  await init()
  container = document.createElement('div')
  document.body.innerHTML = ''
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  root?.unmount()
  root = null
  vi.unstubAllGlobals()
})

function renderApp() {
  flushSync(() => root!.render(createElement(App)))
}

function getLogoButton() {
  return container.querySelector(`button[aria-label="${COPY.home.logoAria}"]`) as HTMLButtonElement | null
}

describe('Home view and return-home guard', () => {
  it('returns directly to Home view on Logo click when idle and clean, and allows resuming or opening recent docs', async () => {
    const doc = parseText('引言\n这是一段本地测试论文正文内容，用于验证最近文档入口。', 'paste', '我的本地论文')
    await openDocument(doc)
    await vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))
    renderApp()

    const logo = getLogoButton()
    expect(logo).toBeTruthy()

    // Idle & clean -> goes directly to home without modal
    flushSync(() => logo!.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(container.textContent).toContain(COPY.home.tagline)
    expect(container.textContent).toContain(COPY.home.trySampleZh)
    expect(container.textContent).toContain(COPY.home.trySampleEn)
    expect(container.textContent).toContain(COPY.home.continueSessionTitle)

    // Wait for recent docs list to populate
    await vi.waitFor(() => expect(container.textContent).toContain('我的本地论文'))

    // Click resume button -> back to workbench
    const resumeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.home.continueSessionAction),
    ) as HTMLButtonElement
    expect(resumeBtn).toBeTruthy()
    flushSync(() => resumeBtn.click())
    expect(container.textContent).toContain('开始全篇')
  })

  it('shows task-interruption modal when a task is running, and aborts via AbortController on confirm', async () => {
    const doc = parseText('第一段需要改写的正文内容。\n第二段需要改写的正文内容。', 'paste', '运行中论文')
    await openDocument(doc)
    saveSettings({
      ...useDesk.getState().settings,
      routes: {
        ...useDesk.getState().settings.routes,
        rewrite: { ...preset('OpenAI'), apiKey: 'sk-test', model: 'gpt-4o-mini' },
      },
    })

    let aborted = false
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, initArg?: RequestInit) =>
          new Promise((_resolve, reject) => {
            initArg?.signal?.addEventListener('abort', () => {
              aborted = true
              reject(new DOMException('Aborted', 'AbortError'))
            })
          }),
      ),
    )

    renderApp()
    const runPromise = start([doc.blocks[0].blockId])
    await vi.waitFor(() => expect(useDesk.getState().status).toBe('running'))

    // beforeunload warns while running
    const unloadEvt = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unloadEvt)
    expect(unloadEvt.defaultPrevented).toBe(true)

    // Clicking Logo opens task guard modal
    const logo = getLogoButton()!
    flushSync(() => logo.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).toBeTruthy()
    expect(dialog?.textContent).toContain(COPY.guard.taskMessage)

    // Clicking Stay keeps running
    const stayBtn = Array.from(dialog!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.guard.stayButton),
    ) as HTMLButtonElement
    flushSync(() => stayBtn.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(useDesk.getState().status).toBe('running')

    // Click Logo again and confirm abort -> aborts fetch, resets status, goes Home
    flushSync(() => logo.click())
    const dialog2 = document.querySelector('[role="dialog"]')!
    const abortBtn = Array.from(dialog2.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.guard.abortAndGoHome),
    ) as HTMLButtonElement
    flushSync(() => abortBtn.click())
    await runPromise

    expect(aborted).toBe(true)
    expect(useDesk.getState().status).toBe('idle')
    expect(container.textContent).toContain(COPY.home.tagline)
  })

  it('shows unsaved-changes guard when inline edit is dirty, supporting continue, discard, and save-and-return', async () => {
    await loadSample('zh')
    renderApp()

    const firstEditBtn = Array.from(
      container.querySelectorAll('button[title="编辑改写稿"]'),
    ).find((b) => !(b as HTMLButtonElement).disabled) as HTMLButtonElement
    expect(firstEditBtn).toBeTruthy()
    flushSync(() => firstEditBtn.click())

    const textarea = container.querySelector('.inline-editor textarea') as HTMLTextAreaElement
    expect(textarea).toBeTruthy()
    const originalDraft = textarea.value
    const modifiedDraft = originalDraft.replace('随着', '伴随')
    expect(modifiedDraft).not.toBe(originalDraft)

    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )!.set!
    flushSync(() => {
      nativeSetter.call(textarea, modifiedDraft)
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })

    // beforeunload warns while inline edit is dirty
    const unloadEvt = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unloadEvt)
    expect(unloadEvt.defaultPrevented).toBe(true)

    // Clicking Logo triggers unsaved changes modal
    const logo = getLogoButton()!
    flushSync(() => logo.click())
    let dialog = document.querySelector('[role="dialog"]')!
    expect(dialog).toBeTruthy()
    expect(dialog.textContent).toContain(COPY.guard.unsavedMessage)

    // 1. Continue editing -> stays on editor
    const continueBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.guard.continueEditing),
    ) as HTMLButtonElement
    flushSync(() => continueBtn.click())
    expect(container.querySelector('.inline-editor textarea')).toBeTruthy()

    // 2. Save and return -> saves new version & navigates to Home
    flushSync(() => logo.click())
    dialog = document.querySelector('[role="dialog"]')!
    const saveReturnBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.guard.saveAndGoHome),
    ) as HTMLButtonElement
    flushSync(() => saveReturnBtn.click())

    expect(container.textContent).toContain(COPY.home.tagline)
    const editedBlock = useDesk
      .getState()
      .doc.blocks.find((b) => b.versions.some((v) => v.text === modifiedDraft))
    expect(editedBlock).toBeTruthy()

    // Resume workbench, edit again, then test Discard and Return
    const resumeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.home.continueSessionAction),
    ) as HTMLButtonElement
    flushSync(() => resumeBtn.click())

    const editBtnAgain = Array.from(
      container.querySelectorAll('button[title="编辑改写稿"]'),
    ).find((b) => !(b as HTMLButtonElement).disabled) as HTMLButtonElement
    flushSync(() => editBtnAgain.click())
    const ta2 = container.querySelector('.inline-editor textarea') as HTMLTextAreaElement
    const discardText = ta2.value + ' 临时未保存草稿'
    flushSync(() => {
      nativeSetter.call(ta2, discardText)
      ta2.dispatchEvent(new Event('input', { bubbles: true }))
    })

    flushSync(() => getLogoButton()!.click())
    dialog = document.querySelector('[role="dialog"]')!
    const discardBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.guard.discardAndGoHome),
    ) as HTMLButtonElement
    flushSync(() => discardBtn.click())

    expect(container.textContent).toContain(COPY.home.tagline)
    expect(
      useDesk.getState().doc.blocks.some((b) => b.versions.some((v) => v.text === discardText)),
    ).toBe(false)
  })
})
