import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import Dexie from 'dexie'
import { App } from '../src/components/App'
import { SettingsPanel } from '../src/components/Settings'
import { COPY } from '../src/config/copy'
import { initTheme, useThemeStore } from '../src/core/theme'
import { parseText } from '../src/core/parser'
import { init, loadSample, openDocument, useDesk } from '../src/store'

const db = new Dexie('paper-humanizer-db')

let container: HTMLDivElement
let root: Root | null = null
let disposeTheme: (() => void) | null = null

function mockViewportWidth(width: number, dark = false) {
  const matchQuery = (query: string): boolean => {
    const maxMatch = query.match(/\(max-width:\s*(\d+)px\)/)
    if (maxMatch) return width <= Number(maxMatch[1])
    const minMatch = query.match(/\(min-width:\s*(\d+)px\)/)
    if (minMatch) return width >= Number(minMatch[1])
    if (query.includes('prefers-color-scheme: dark')) return dark
    return false
  }

  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      media: query,
      matches: matchQuery(query),
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  )
}

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  document.head.innerHTML = '<meta name="theme-color" content="#f6f8fc" />'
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
  disposeTheme?.()
  disposeTheme = null
  vi.unstubAllGlobals()
})

function renderApp() {
  flushSync(() => root!.render(createElement(App)))
}

describe('mobile responsive adaptation (375px-430px vs desktop >= 1024px)', () => {
  it('collapses outline by default on mobile, opens as overlay drawer with shade, and closes on paragraph click / Esc / shade click', async () => {
    mockViewportWidth(390)
    await loadSample('zh')
    renderApp()

    const aside = container.querySelector('aside')!
    expect(aside).toBeTruthy()
    expect(aside.getAttribute('data-drawer')).toBe('true')
    expect(aside.getAttribute('data-open')).toBe('false')
    expect(aside.className).toContain('fixed')
    expect(aside.className).toContain('w-[min(300px,85vw)]')
    expect(container.querySelector('.shade')).toBeNull()

    // Open outline drawer via header toggle
    const toggleBtn = container.querySelector(
      `button[aria-label="${COPY.mobile.openOutlineAria}"]`,
    ) as HTMLButtonElement
    expect(toggleBtn).toBeTruthy()
    flushSync(() => toggleBtn.click())

    expect(aside.getAttribute('data-open')).toBe('true')
    expect(aside.className).toContain('visible')
    const shade = container.querySelector('.shade') as HTMLButtonElement
    expect(shade).toBeTruthy()

    // Click a paragraph item inside the drawer -> auto-closes drawer
    const firstParagraphBtn = aside.querySelector('.children .child button') as HTMLButtonElement
    expect(firstParagraphBtn).toBeTruthy()
    flushSync(() => firstParagraphBtn.click())
    expect(aside.getAttribute('data-open')).toBe('false')
    expect(container.querySelector('.shade')).toBeNull()

    // Reopen and close via Escape key
    flushSync(() => toggleBtn.click())
    expect(aside.getAttribute('data-open')).toBe('true')
    flushSync(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(aside.getAttribute('data-open')).toBe('false')

    // Reopen and close via backdrop shade click
    flushSync(() => toggleBtn.click())
    const shadeAgain = container.querySelector('.shade') as HTMLButtonElement
    expect(shadeAgain).toBeTruthy()
    flushSync(() => shadeAgain.click())
    expect(aside.getAttribute('data-open')).toBe('false')
  })

  it('streamlines mobile top header and opens More menu to trigger Import, Export, Theme switch, and About', async () => {
    mockViewportWidth(375)
    disposeTheme = initTheme()
    await loadSample('zh')
    await vi.waitFor(() => expect(useDesk.getState().saved).toBe(true))
    renderApp()

    // Desktop-only header buttons (e.g., direct export button) are moved into More menu
    expect(container.querySelector('header.top button[title="导出文档"]')).toBeNull()
    expect(container.querySelector('header.top button[title="关于与帮助"]')).toBeNull()

    const moreBtn = container.querySelector(
      `button[aria-label="${COPY.mobile.moreMenuAria}"]`,
    ) as HTMLButtonElement
    expect(moreBtn).toBeTruthy()

    // Open More menu -> verify saved status & links
    flushSync(() => moreBtn.click())
    let menu = container.querySelector('[role="menu"]')!
    expect(menu).toBeTruthy()
    expect(menu.textContent).toContain(COPY.mobile.savedToLocal)
    expect(menu.querySelectorAll('a[target="_blank"]').length).toBe(2)

    // Switch theme to Dark from inside More menu (no redundant check icon inside theme buttons)
    const themeBtns = Array.from(menu.querySelectorAll('[role="menuitemradio"]')) as HTMLButtonElement[]
    expect(themeBtns).toHaveLength(3)
    for (const btn of themeBtns) {
      expect(btn.querySelectorAll('svg').length).toBe(1)
    }
    const darkThemeBtn = themeBtns.find((el) =>
      el.textContent?.includes(COPY.theme.dark),
    ) as HTMLButtonElement
    expect(darkThemeBtn).toBeTruthy()
    flushSync(() => darkThemeBtn.click())
    expect(useThemeStore.getState().mode).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(container.querySelector('[role="menu"]')).toBeNull()

    // Reopen and trigger Import modal
    flushSync(() => moreBtn.click())
    menu = container.querySelector('[role="menu"]')!
    const importItem = Array.from(menu.querySelectorAll('[role="menuitem"]')).find((el) =>
      el.textContent?.includes(COPY.mobile.importDoc),
    ) as HTMLButtonElement
    flushSync(() => importItem.click())
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('我的文档')
    flushSync(() =>
      (document.querySelector('[role="dialog"] button[aria-label="关闭"]') as HTMLButtonElement).click(),
    )

    // Reopen and trigger Export modal
    flushSync(() => moreBtn.click())
    menu = container.querySelector('[role="menu"]')!
    const exportItem = Array.from(menu.querySelectorAll('[role="menuitem"]')).find((el) =>
      el.textContent?.includes(COPY.mobile.exportDoc),
    ) as HTMLButtonElement
    flushSync(() => exportItem.click())
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('导出文档')
    flushSync(() =>
      (document.querySelector('[role="dialog"] button[aria-label="关闭"]') as HTMLButtonElement).click(),
    )

    // Reopen and trigger About modal
    flushSync(() => moreBtn.click())
    menu = container.querySelector('[role="menu"]')!
    const aboutItem = Array.from(menu.querySelectorAll('[role="menuitem"]')).find((el) =>
      el.textContent?.includes(COPY.mobile.aboutHelp),
    ) as HTMLButtonElement
    flushSync(() => aboutItem.click())
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('关于与帮助')
    flushSync(() =>
      (document.querySelector('[role="dialog"] button[aria-label="关闭"]') as HTMLButtonElement).click(),
    )

    // Reopen and close via Escape
    flushSync(() => moreBtn.click())
    expect(container.querySelector('[role="menu"]')).toBeTruthy()
    flushSync(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(container.querySelector('[role="menu"]')).toBeNull()

    // Reopen and close via outside click
    flushSync(() => moreBtn.click())
    expect(container.querySelector('[role="menu"]')).toBeTruthy()
    flushSync(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(container.querySelector('[role="menu"]')).toBeNull()
  })

  it('defaults CompareView to inline revision mode on mobile and split mode on desktop', async () => {
    const doc = parseText(
      '引言\n实验表明模型准确率达到 94.2% [1]，显著优于既有基线方法。',
      'paste',
      '移动端对比测试',
    )
    const bodyIdx = doc.blocks.findIndex((b) => !b.isHeading)
    doc.blocks[bodyIdx].versions.push({
      text: '实验证实模型准确率达到 94.2% [1]，明显优于既有基线方法。',
      label: '改写',
      created: 1,
    })
    doc.blocks[bodyIdx].active = 0
    await openDocument(doc)

    // Mobile viewport (< 768px) -> defaults to inline mode
    mockViewportWidth(390)
    renderApp()
    const nextCompareBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.workspace.nextCompareButton),
    ) as HTMLButtonElement
    flushSync(() => nextCompareBtn.click())
    expect(container.querySelector('[data-compare-mode="inline"]')).toBeTruthy()

    // User can still switch manually to split mode
    const splitTab = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes(COPY.compare.modeSplit),
    ) as HTMLButtonElement
    flushSync(() => splitTab.click())
    expect(container.querySelector('[data-compare-mode="split"]')).toBeTruthy()

    // Desktop viewport (1280px) -> defaults to split mode
    root!.unmount()
    root = createRoot(container)
    mockViewportWidth(1280)
    renderApp()
    const nextCompareDesktop = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.workspace.nextCompareButton),
    ) as HTMLButtonElement
    flushSync(() => nextCompareDesktop.click())
    expect(container.querySelector('[data-compare-mode="split"]')).toBeTruthy()
  })

  it('renders tweak menu as mobile Bottom Sheet on < 640px and submits quick and custom tweaks', async () => {
    mockViewportWidth(375)
    await loadSample('zh')
    renderApp()

    const firstTweakBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('微调') && !b.disabled,
    ) as HTMLButtonElement
    expect(firstTweakBtn).toBeTruthy()

    // Open mobile bottom sheet
    flushSync(() => firstTweakBtn.click())
    const sheet = container.querySelector('.tweak-popover.tweak-sheet') as HTMLDivElement
    expect(sheet).toBeTruthy()
    expect(sheet.getAttribute('data-tweak-layout')).toBe('sheet')
    expect(container.querySelector('.tweak-backdrop')).toBeTruthy()
    expect(sheet.querySelectorAll('.tweak-chip').length).toBe(4)

    // Submit a quick chip tweak (uses mock mode on sample doc)
    const quickChip = sheet.querySelector('.tweak-chip') as HTMLButtonElement
    flushSync(() => quickChip.click())
    expect(container.querySelector('.tweak-popover')).toBeNull()
    await vi.waitFor(() => expect(useDesk.getState().status).toBe('idle'))
    expect(
      useDesk.getState().doc.blocks.some((b) => b.versions.some((v) => v.label.includes('打散长句'))),
    ).toBe(true)

    // Reopen sheet and submit a custom tweak instruction
    flushSync(() => firstTweakBtn.click())
    const sheet2 = container.querySelector('.tweak-popover.tweak-sheet') as HTMLDivElement
    const input = sheet2.querySelector('input') as HTMLInputElement
    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )!.set!
    flushSync(() => {
      nativeSetter.call(input, '更学术化一点')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const form = sheet2.querySelector('form.tweak-form') as HTMLFormElement
    flushSync(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.querySelector('.tweak-popover')).toBeNull()
    await vi.waitFor(() => expect(useDesk.getState().status).toBe('idle'))
    expect(
      useDesk
        .getState()
        .doc.blocks.some((b) => b.versions.some((v) => v.label.includes('更学术化一点'))),
    ).toBe(true)
  })

  it('uses responsive 1-col to 2fr_1fr grid for Model ID and effort in SettingsPanel', async () => {
    mockViewportWidth(375)
    await loadSample('zh')
    flushSync(() =>
      root!.render(
        createElement(SettingsPanel, {
          close: vi.fn(),
          route: 'rewrite',
        }),
      ),
    )

    const dialog = document.querySelector('[role="dialog"]')!
    const responsiveGrid = dialog.querySelector('.grid-cols-1.sm\\:grid-cols-\\[2fr_1fr\\]')
    expect(responsiveGrid).toBeTruthy()
  })
})
