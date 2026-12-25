import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import Dexie from 'dexie'
import { App } from '../src/components/App'
import { SettingsPanel } from '../src/components/Settings'
import { COPY } from '../src/config/copy'
import { parseText } from '../src/core/parser'
import { clearModelsCache } from '../src/core/llm/models'
import { init, loadSample, openDocument, useDesk } from '../src/store'

const db = new Dexie('paper-humanizer-db')

let container: HTMLDivElement
let root: Root

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  clearModelsCache()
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
  root.unmount()
  vi.unstubAllGlobals()
})

function renderApp() {
  flushSync(() => root.render(createElement(App)))
}

describe('P0/P1/P2 UI interactions', () => {
  it('removes dropdown chevron on Export, renders protected spans, supports inline edit & tweak popover & outline collapse', async () => {
    await loadSample('zh')
    renderApp()

    // Export button has only 1 svg (Download), no ChevronDown
    const exportBtn = Array.from(container.querySelectorAll('button')).find(
      (btn) => btn.getAttribute('title') === '导出文档',
    )!
    expect(exportBtn).toBeTruthy()
    expect(exportBtn.querySelectorAll('svg').length).toBe(1)

    // Protected spans are highlighted on the left original pane with data-token
    const protectedSpans = container.querySelectorAll('.protected-span')
    expect(protectedSpans.length).toBeGreaterThan(0)
    expect(protectedSpans[0].getAttribute('data-token')).toMatch(/^\[\[[A-Z]+_\d+\]\]$/)

    // Outline collapse & expand
    const collapseBtn = container.querySelector('button[aria-label="折叠大纲"]') as HTMLButtonElement
    expect(collapseBtn).toBeTruthy()
    flushSync(() => collapseBtn.click())
    expect(container.querySelector('.shell')?.className).toContain('outline-collapsed')
    const expandBtn = container.querySelector('button[aria-label="展开大纲"]') as HTMLButtonElement
    expect(expandBtn).toBeTruthy()
    flushSync(() => expandBtn.click())
    expect(container.querySelector('.shell')?.className).not.toContain('outline-collapsed')

    // Filter tabs filter visible paragraphs
    const lockedTab = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('已锁定'),
    ) as HTMLButtonElement
    const allCount = container.querySelectorAll('article.pair').length
    flushSync(() => lockedTab.click())
    const lockedCount = container.querySelectorAll('article.pair').length
    expect(lockedCount).toBeGreaterThan(0)
    expect(lockedCount).toBeLessThan(allCount)

    // Reset back to all
    const allTab = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes('全部'),
    ) as HTMLButtonElement
    flushSync(() => allTab.click())

    // Inline editing on first editable paragraph (no modal opened)
    const editButtons = Array.from(
      container.querySelectorAll('button[title="编辑改写稿"]'),
    ) as HTMLButtonElement[]
    const firstEnabledEdit = editButtons.find((b) => !b.disabled)!
    flushSync(() => firstEnabledEdit.click())
    expect(container.querySelector('.inline-editor textarea')).toBeTruthy()
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    // Esc closes inline editor
    const textarea = container.querySelector('.inline-editor textarea') as HTMLTextAreaElement
    flushSync(() => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(container.querySelector('.inline-editor')).toBeNull()

    // Tweak button opens in-place Popover (not Radix modal) with 4 quick chips + input
    const tweakBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('微调') && !b.disabled,
    ) as HTMLButtonElement
    flushSync(() => tweakBtn.click())
    const popover = container.querySelector('.tweak-popover')
    expect(popover).toBeTruthy()
    expect(popover?.querySelectorAll('.tweak-chip').length).toBe(4)
    expect(popover?.querySelector('input')).toBeTruthy()

    // Esc closes tweak popover
    flushSync(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(container.querySelector('.tweak-popover')).toBeNull()

    // Version history & thought process share right drawer with dual tabs
    const historyBtn = container.querySelector('button[title="版本历史"]') as HTMLButtonElement
    flushSync(() => historyBtn.click())
    const drawerDialog = document.querySelector('[role="dialog"]')
    expect(drawerDialog).toBeTruthy()
    expect(drawerDialog?.textContent).toContain('版本历史')
    expect(drawerDialog?.textContent).toContain('思考过程')

    root.unmount()
  })

  it('supports structure model reuse switch, Model ID combobox, prompt variable chips, and rendered prompt preview in Settings', async () => {
    await loadSample('zh')
    flushSync(() =>
      root.render(
        createElement(SettingsPanel, {
          close: vi.fn(),
          route: 'structure',
          activeBlockIndex: 2,
        }),
      ),
    )

    const dialog = document.querySelector('[role="dialog"]')!
    // Default structure reuse is ON -> combobox hidden
    expect(dialog.textContent).toContain('复用核心改写模型配置')
    expect(dialog.querySelector('input[role="combobox"]')).toBeNull()

    // Toggle reuse OFF -> independent form with Model ID combobox appears and has empty default Model ID
    const checkboxes = Array.from(dialog.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
    flushSync(() => checkboxes[0].click())
    const comboInput = dialog.querySelector('input[role="combobox"]') as HTMLInputElement
    expect(comboInput).toBeTruthy()
    expect(comboInput.value).toBe('')

    // Clicking Test Connection with empty Model ID blocks immediately with validation notice
    const testBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('测试连接'),
    ) as HTMLButtonElement
    flushSync(() => testBtn.click())
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain('Model ID')

    // Fetch models dynamically, auto-open dropdown, select a model, then switch provider -> clears unsaved model
    const mockFetch = vi.fn(async () =>
      Response.json({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }),
    )
    vi.stubGlobal('fetch', mockFetch)
    const fetchBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('获取模型'),
    ) as HTMLButtonElement
    fetchBtn.click()
    await vi.waitFor(() => expect(dialog.querySelectorAll('[role="option"]').length).toBe(2))
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain('2')

    // Select first fetched model
    const firstOptionBtn = dialog.querySelector('[role="option"] button') as HTMLButtonElement
    flushSync(() => {
      firstOptionBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect((dialog.querySelector('input[role="combobox"]') as HTMLInputElement).value).toBe(
      'deepseek-chat',
    )

    // Switch provider to Gemini without saving -> clears unsaved Model ID & stale list
    const providerSelect = dialog.querySelector('select') as HTMLSelectElement
    flushSync(() => {
      providerSelect.value = 'Gemini'
      providerSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect((dialog.querySelector('input[role="combobox"]') as HTMLInputElement).value).toBe('')
    expect(dialog.querySelectorAll('[role="option"]').length).toBe(0)

    // Switch to Prompt template tab -> 12 Chinese natural-language variable chips + tooltips + preview button
    const promptTab = Array.from(dialog.querySelectorAll('.tabs button')).find((b) =>
      b.textContent?.includes('提示词模板'),
    ) as HTMLButtonElement
    flushSync(() => promptTab.click())
    const chips = Array.from(dialog.querySelectorAll('.var-chip')) as HTMLButtonElement[]
    expect(chips.length).toBe(12)
    expect(chips.map((c) => c.textContent)).toContain('原文字数')
    expect(chips.map((c) => c.textContent)).toContain('保护词表')
    expect(chips.map((c) => c.textContent)).toContain('待改写原文')
    expect(chips[0].getAttribute('title')).toContain('示例：')

    // Clicking a natural-language chip inserts {{原文字数}} at the cursor position
    const origCountChip = chips.find((c) => c.textContent === '原文字数')!
    const sectionTextarea = dialog.querySelector('textarea[aria-label="章节规则"]') as HTMLTextAreaElement
    const prevValue = sectionTextarea.value
    sectionTextarea.setSelectionRange(prevValue.length, prevValue.length)
    flushSync(() => origCountChip.click())
    expect(sectionTextarea.value).toBe(prevValue + '{{原文字数}}')

    // Toggle prompt preview
    const previewBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('预览当前段落渲染后 Prompt'),
    ) as HTMLButtonElement
    flushSync(() => previewBtn.click())
    const previewPre = dialog.querySelector('.prompt-preview pre')
    expect(previewPre?.textContent).toContain('[[STAT_')
    expect(previewPre?.textContent).not.toContain('（未额外指定禁用词）')
    expect(useDesk.getState().doc.id).toBe('sample:zh')

    root.unmount()
  })

  it('shows dismissible sample guide banner only on sample docs and supports About/Help modal with Esc close', async () => {
    await loadSample('zh')
    renderApp()

    // Sample top guide banner renders COPY.samples.topGuideBanner + mock badge
    const banner = container.querySelector('.sample-guide-banner')
    expect(banner).toBeTruthy()
    expect(banner?.textContent).toContain(COPY.samples.topGuideBanner)
    expect(banner?.textContent).toContain(COPY.mock.bannerLabel)

    // Dismissing the banner hides it
    const closeBannerBtn = banner?.querySelector('button[aria-label="关闭示例引导"]') as HTMLButtonElement
    expect(closeBannerBtn).toBeTruthy()
    flushSync(() => closeBannerBtn.click())
    expect(container.querySelector('.sample-guide-banner')).toBeNull()

    // Switching to a user's own document keeps banner hidden
    await openDocument(parseText('这是用户自有论文正文段落。', 'paste', '自有论文'))
    renderApp()
    expect(container.querySelector('.sample-guide-banner')).toBeNull()

    // Opening in-app About/Help modal from header button
    const helpBtn = container.querySelector('button[title="关于与帮助"]') as HTMLButtonElement
    expect(helpBtn).toBeTruthy()
    flushSync(() => helpBtn.click())
    const aboutDialog = document.querySelector('[role="dialog"]')
    expect(aboutDialog).toBeTruthy()
    expect(aboutDialog?.textContent).toContain(COPY.samples.topGuideBanner)
    expect(aboutDialog?.textContent).toContain(COPY.settings.diagNetworkCors)
    expect(aboutDialog?.querySelectorAll('a[target="_blank"]').length).toBeGreaterThanOrEqual(3)

    // Esc closes About/Help modal
    flushSync(() => {
      aboutDialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    root.unmount()
  })
})
