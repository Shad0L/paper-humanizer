import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import Dexie from 'dexie'
import { App } from '../src/components/App'
import { COPY } from '../src/config/copy'
import { analyzeDocumentComparison, matchesCompareFilter } from '../src/core/compare'
import { parseText } from '../src/core/parser'
import type { Block } from '../src/core/types'
import { init, openDocument, useDesk } from '../src/store'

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
})

function renderApp() {
  flushSync(() => root!.render(createElement(App)))
}

describe('full-document comparison analytics & workflow', () => {
  it('computes word count totals, delta, rewritten counts, protection anomalies, and overlimit blocks', () => {
    const blocks: Block[] = [
      {
        blockId: 'b0',
        original: '1 引言',
        style: { heading: 1 },
        isHeading: true,
        headingLevel: 1,
        section: 'introduction',
        locked: true,
        selected: false,
        versions: [],
        active: -1,
      },
      {
        blockId: 'b1',
        original: '实验表明模型准确率达到 94.2% [1]，显著优于既有基线方法。',
        style: {},
        isHeading: false,
        section: 'introduction',
        locked: false,
        selected: true,
        versions: [
          {
            text: '测算显示模型准确率达 94.2% [1]，明显胜过既有基线方案。',
            label: '改写',
            created: 1,
          },
        ],
        active: 0,
      },
      {
        blockId: 'b2',
        original: '这是一段很长的原始实验分析段落内容，用来验证字数超限检测逻辑是否精准有效。',
        style: {},
        isHeading: false,
        section: 'results_discussion',
        locked: false,
        selected: true,
        versions: [{ text: '极短改写。', label: '改写', created: 2 }],
        active: 0,
      },
      {
        blockId: 'b3',
        original: '系统在 p < 0.05 条件下收敛稳定。',
        style: {},
        isHeading: false,
        section: 'conclusion',
        locked: false,
        selected: true,
        versions: [{ text: '系统在显著水平下收敛稳定。', label: '手动', created: 3 }],
        active: 0,
      },
    ]

    const summary = analyzeDocumentComparison(blocks, [], 5)
    expect(summary.rewritableCount).toBe(3)
    expect(summary.rewrittenCount).toBe(3)
    expect(summary.keptOriginalCount).toBe(1)
    expect(summary.totalProtectedCount).toBe(4) // 1, 94.2%, [1], p < 0.05
    expect(summary.overlimitIds).toContain('b2')
    expect(summary.protectionIssueIds).toEqual(['b3'])
    expect(summary.after).toBeLessThan(summary.before)
    expect(summary.display).toMatch(/^-/)

    const changedOnly = summary.items.filter((i) => matchesCompareFilter(i, 'changed'))
    expect(changedOnly.map((i) => i.block.blockId)).toEqual(['b1', 'b2', 'b3'])
    const issuesOnly = summary.items.filter((i) => matchesCompareFilter(i, 'issues'))
    expect(issuesOnly.map((i) => i.block.blockId)).toEqual(['b2', 'b3'])
  })

  it('supports workbench -> compare -> 3 view modes -> revert -> jump back -> export modal flow', async () => {
    const doc = parseText(
      '引言\n实验表明模型准确率达到 94.2% [1]，显著优于既有基线方法。\n结论\n研究验证了所提算法在多场景下的稳健性与推广价值。',
      'paste',
      '对比测试论文',
    )
    const introIdx = doc.blocks.findIndex((b) => b.original.includes('94.2%'))
    const conclIdx = doc.blocks.findIndex((b) => b.original.includes('多场景'))
    doc.blocks[introIdx].versions.push({
      text: '实测结果显示模型准确率达 94.2% [1]，优于既有基线方案。',
      label: '改写',
      created: 1,
    })
    doc.blocks[introIdx].active = 0
    doc.blocks[conclIdx].versions.push({
      text: '结果证实所提算法在多类场景下均保持稳健与可推广性。',
      label: '改写',
      created: 2,
    })
    doc.blocks[conclIdx].active = 0

    await openDocument(doc)
    renderApp()

    // Click "下一步：全篇对比" from workbench toolbar
    const nextCompareBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.workspace.nextCompareButton),
    ) as HTMLButtonElement
    expect(nextCompareBtn).toBeTruthy()
    flushSync(() => nextCompareBtn.click())

    // Stepper and summary rendered
    expect(container.textContent).toContain(COPY.compare.step1)
    expect(container.textContent).toContain(COPY.compare.step2)
    expect(container.textContent).toContain(COPY.compare.step3)
    expect(container.querySelector('[data-compare-mode="split"]')).toBeTruthy()
    expect(container.textContent).toContain('2 / 2 段')

    // Switch to Inline Revision mode
    const inlineTab = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes(COPY.compare.modeInline),
    ) as HTMLButtonElement
    flushSync(() => inlineTab.click())
    expect(container.querySelector('[data-compare-mode="inline"]')).toBeTruthy()
    expect(container.querySelectorAll('.inline-del, .inline-ins').length).toBeGreaterThan(0)

    // Switch to Clean Preview mode -> no diff marks
    const cleanTab = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes(COPY.compare.modeClean),
    ) as HTMLButtonElement
    flushSync(() => cleanTab.click())
    expect(container.querySelector('[data-compare-mode="clean"]')).toBeTruthy()
    expect(container.querySelectorAll('.inline-del, .inline-ins, mark.added, mark.removed')).toHaveLength(0)

    // Switch back to Split mode & revert one paragraph to original
    const splitTab = Array.from(container.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes(COPY.compare.modeSplit),
    ) as HTMLButtonElement
    flushSync(() => splitTab.click())

    const revertBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.compare.revertToOriginal),
    ) as HTMLButtonElement
    expect(revertBtn).toBeTruthy()
    flushSync(() => revertBtn.click())

    // Stats updated in real time: 1 / 2 rewritten
    expect(container.textContent).toContain('1 / 2 段')
    expect(useDesk.getState().doc.blocks[introIdx].active).toBe(-1)

    // Clicking "下一步：导出修改后论文" opens the 6-format export modal
    const exportNextBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(COPY.compare.nextExportButton),
    ) as HTMLButtonElement
    expect(exportNextBtn).toBeTruthy()
    flushSync(() => exportNextBtn.click())
    const exportDialog = document.querySelector('[role="dialog"]')
    expect(exportDialog).toBeTruthy()
    expect(exportDialog?.textContent).toContain('Word 原格式')
    expect(exportDialog?.textContent).toContain('Word 修订版')
    expect(exportDialog?.textContent).toContain('双栏对比报告')

    // Close export modal
    const closeExportBtn = exportDialog?.querySelector('button[aria-label="关闭"]') as HTMLButtonElement
    flushSync(() => closeExportBtn.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    // Jump back to workbench on a specific paragraph
    const jumpBtns = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes(COPY.compare.jumpToWorkbench),
    ) as HTMLButtonElement[]
    expect(jumpBtns.length).toBeGreaterThan(0)
    flushSync(() => jumpBtns[jumpBtns.length - 1].click())

    // Back in workbench with highlighted block
    expect(container.textContent).toContain('开始全篇')
    const targetBlockId = doc.blocks[doc.blocks.length - 1].blockId
    expect(container.querySelector(`#block-${targetBlockId}`)?.className).toContain(
      'block-jump-highlight',
    )
  })
})
