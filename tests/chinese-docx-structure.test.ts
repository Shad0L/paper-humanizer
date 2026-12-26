import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import Dexie from 'dexie'
import JSZip from 'jszip'
import { App } from '../src/components/App'
import { COPY } from '../src/config/copy'
import { parseDocx, parseText } from '../src/core/parser'
import { W, path as DOC_PATH } from '../src/core/parser/word'
import { countNarrativeHeadings, groupOutlineBlocks } from '../src/core/workflow'
import { init, openDocument, useDesk } from '../src/store'

const db = new Dexie('paper-humanizer-db')

const escapeXml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')

interface DocxParaSpec {
  text: string
  styleId?: string
  outlineLvl?: number
}

async function buildDocxBuffer(paragraphs: DocxParaSpec[], stylesXml?: string): Promise<ArrayBuffer> {
  const body = paragraphs
    .map(({ text, styleId, outlineLvl }) => {
      const pPrParts: string[] = []
      if (styleId) pPrParts.push(`<w:pStyle w:val="${escapeXml(styleId)}"/>`)
      if (outlineLvl !== undefined) pPrParts.push(`<w:outlineLvl w:val="${outlineLvl}"/>`)
      const pPr = pPrParts.length ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : ''
      return `<w:p>${pPr}<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
    })
    .join('')

  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body>${body}<w:sectPr/></w:body></w:document>`

  const zip = new JSZip()
  zip.file(DOC_PATH, docXml)
  if (stylesXml) zip.file('word/styles.xml', stylesXml)
  return zip.generateAsync({ type: 'arraybuffer' })
}

const CHINESE_WORD_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}">
  <w:style w:type="paragraph" w:default="1" w:styleId="1">
    <w:name w:val="Normal"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="2">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="1"/>
    <w:pPr><w:outlineLvl w:val="0"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="3">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="1"/>
    <w:pPr><w:outlineLvl w:val="1"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="CustomSubH1">
    <w:name w:val="自定义章标题"/>
    <w:basedOn w:val="2"/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ZhHeading3">
    <w:name w:val="标题 3"/>
    <w:basedOn w:val="1"/>
  </w:style>
</w:styles>`

const COURSE_ESSAY_PARAS: DocxParaSpec[] = [
  { text: '论青年自我认同的叙事建构', styleId: '1' },
  { text: '——基于一次思想史阅读的个人反思', styleId: '1' },
  { text: '姓　　名：张三', styleId: '1' },
  { text: '学　　号：20230001', styleId: '1' },
  { text: '院系专业：哲学与社会发展学院', styleId: '1' },
  { text: '任课教师：李四', styleId: '1' },
  { text: '2026 年 12 月', styleId: '1' },
  {
    text: '摘要：本文结合大学阶段的阅读与生活经验，回顾个人在不同阶段对自我认同的理解流变，并尝试在日常实践与经典文本的对话中重新审视主体性问题。',
    styleId: '1',
  },
  { text: '关键词：自我认同；思想史；主体性；日常经验', styleId: '1' },
  { text: '一、曾经的我：被外部坐标定义的阶段', styleId: '2' },
  {
    text: '在进入大学之前，我对自我的理解很大程度上依附于成绩排名与他者评价，很少追问这些标准背后的价值前提。',
    styleId: '1',
  },
  { text: '二、被忽略的面貌：日常经验中的裂隙', styleId: '2' },
  { text: '（一）经典阅读带来的认知冲击', styleId: '3' },
  {
    text: '第一次真正意识到自我并非既定实体，是在反复阅读现代性批判文献并对照校园生活细节之后。',
    styleId: '1',
  },
  { text: '三、今天的回答：在对话中重新定位', styleId: '2' },
  {
    text: '经过这一学期的研讨与写作训练，我逐渐能够将个人困惑放入更广阔的社会历史语境中加以理解。',
    styleId: '1',
  },
  { text: '四、结语', styleId: '2' },
  {
    text: '总而言之，自我认同不是一次性的静态结论，而是在不断阅读、反思与公共对话中持续生成的开放过程。',
    styleId: '1',
  },
  { text: '参考文献', styleId: '2' },
  { text: '[1] 吉登斯. 现代性与自我认同[M]. 北京: 三联书店, 1998.', styleId: '1' },
  { text: '[2] 泰勒. 自我的根源[M]. 南京: 译林出版社, 2001.', styleId: '1' },
  { text: '[3] 费孝通. 乡土中国[M]. 北京: 北京大学出版社, 2012.', styleId: '1' },
  { text: '[4] 项飙. 把自己作为方法[M]. 上海: 上海文艺出版社, 2020.', styleId: '1' },
]

describe('Chinese / non-standard DOCX parsing & section classification regression', () => {
  it('resolves word/styles.xml numeric styleIds, locks cover metadata, exits abstract at keywords, and classifies narrative Chinese essay accurately', async () => {
    const data = await buildDocxBuffer(COURSE_ESSAY_PARAS, CHINESE_WORD_STYLES_XML)
    const doc = await parseDocx(data, '自我认同课程论文.docx')

    const byText = (fragment: string) => {
      const found = doc.blocks.find((b) => b.original.includes(fragment))
      expect(found, `Expected block containing "${fragment}"`).toBeTruthy()
      return found!
    }

    // 1. Cover metadata & title/subtitle locked and NOT classified as 摘要
    for (const coverText of [
      '论青年自我认同的叙事建构',
      '——基于一次思想史阅读的个人反思',
      '姓　　名：张三',
      '学　　号：20230001',
      '院系专业：哲学与社会发展学院',
      '任课教师：李四',
      '2026 年 12 月',
    ]) {
      const b = byText(coverText)
      expect(b.section).toBe('other')
      expect(b.locked).toBe(true)
      expect(b.selected).toBe(false)
    }
    expect(byText('2026 年 12 月').headingLevel).toBeUndefined()

    // 2. Abstract & keywords
    const abstractBlock = byText('摘要：本文结合大学阶段')
    expect(abstractBlock.section).toBe('abstract')
    expect(abstractBlock.locked).toBe(false)

    const keywordsBlock = byText('关键词：自我认同')
    expect(keywordsBlock.locked).toBe(true)
    expect(keywordsBlock.selected).toBe(false)

    // 3. styleId="2" / "3" resolved via styles.xml to heading 1 / 2
    const h1a = byText('一、曾经的我：被外部坐标定义的阶段')
    const h1b = byText('二、被忽略的面貌：日常经验中的裂隙')
    const h2 = byText('（一）经典阅读带来的认知冲击')
    const h1c = byText('三、今天的回答：在对话中重新定位')
    const hConcl = byText('四、结语')
    const hRef = byText('参考文献')

    expect(h1a.headingLevel).toBe(1)
    expect(h1b.headingLevel).toBe(1)
    expect(h2.headingLevel).toBe(2)
    expect(h1c.headingLevel).toBe(1)
    expect(hConcl.headingLevel).toBe(1)
    expect(hRef.headingLevel).toBe(1)

    // 4. Body paragraphs after 摘要/关键词 MUST NOT stay in 摘要
    const body1 = byText('在进入大学之前')
    const body2 = byText('第一次真正意识到自我并非既定实体')
    const body3 = byText('经过这一学期的研讨与写作训练')
    for (const body of [body1, body2, body3]) {
      expect(body.section).toBe('other')
      expect(body.section).not.toBe('abstract')
      expect(body.locked).toBe(false)
      expect(body.selected).toBe(true)
    }

    // 5. 四、结语 -> 结论; 参考文献 + [1]-[4] -> 参考文献 & locked
    expect(hConcl.section).toBe('conclusion')
    expect(hConcl.locked).toBe(true)
    const conclBody = byText('自我认同不是一次性的静态结论')
    expect(conclBody.section).toBe('conclusion')
    expect(conclBody.locked).toBe(false)

    expect(hRef.section).toBe('references')
    expect(hRef.locked).toBe(true)
    for (const refMarker of ['[1] 吉登斯', '[2] 泰勒', '[3] 费孝通', '[4] 项飙']) {
      const refBlock = byText(refMarker)
      expect(refBlock.section).toBe('references')
      expect(refBlock.locked).toBe(true)
      expect(refBlock.selected).toBe(false)
    }
  })

  it('supports inherited outlineLvl via basedOn, Chinese style name 标题 3, and paragraph-level w:outlineLvl', async () => {
    const data = await buildDocxBuffer(
      [
        { text: '继承的一级章标题', styleId: 'CustomSubH1' },
        { text: '正文内容一。', styleId: '1' },
        { text: '中文三级小节标题', styleId: 'ZhHeading3' },
        { text: '正文内容二。', styleId: '1' },
        { text: '段落自带大纲级别标题', styleId: '1', outlineLvl: 1 },
        { text: '正文内容三。', styleId: '1' },
      ],
      CHINESE_WORD_STYLES_XML,
    )
    const doc = await parseDocx(data, 'inheritance.docx')
    expect(doc.blocks[0].headingLevel).toBe(1)
    expect(doc.blocks[2].headingLevel).toBe(3)
    expect(doc.blocks[4].headingLevel).toBe(2)
    // Normal styleId="1" MUST NOT be misclassified as heading 1
    expect(doc.blocks[1].headingLevel).toBeUndefined()
    expect(doc.blocks[1].locked).toBe(false)
  })

  it('exits abstract even when Keywords line is missing (on new heading or safety valve)', async () => {
    // Case A: Missing Keywords, followed directly by a new narrative heading
    const noKwWithHeading = await buildDocxBuffer(
      [
        { text: '摘要：这是一段没有关键词行的简短摘要内容。', styleId: '1' },
        { text: '一、问题的缘起与叙事背景', styleId: '2' },
        { text: '这段正文绝不应该被归类到摘要之中。', styleId: '1' },
      ],
      CHINESE_WORD_STYLES_XML,
    )
    const docA = await parseDocx(noKwWithHeading, 'no-kw-heading.docx')
    expect(docA.blocks[0].section).toBe('abstract')
    expect(docA.blocks[1].headingLevel).toBe(1)
    expect(docA.blocks[1].section).toBe('other')
    expect(docA.blocks[2].section).toBe('other')
    expect(docA.blocks[2].locked).toBe(false)

    // Case B: Missing Keywords and no headings -> > 2 paragraphs trips safety valve
    const docB = parseText(
      [
        '摘要',
        '第一段摘要简要说明了研究背景与核心论点。',
        '第二段摘要进一步概述了研究路径与主要发现。',
        '第三段已经是正式展开的正文论述，不应继续停留在摘要状态。',
      ].join('\n'),
      'paste',
    )
    expect(docB.blocks[1].section).toBe('abstract')
    expect(docB.blocks[2].section).toBe('abstract')
    expect(docB.blocks[3].section).toBe('other')

    // Case C: Missing Keywords and no headings -> > 800 chars trips safety valve
    const longAbstract = '摘要：' + '这是一段用于测试摘要安全阀机制的长文本内容。'.repeat(45)
    const docC = parseText(
      [longAbstract, '紧随超长摘要之后的独立正文段落应当自动退出摘要。'].join('\n'),
      'paste',
    )
    expect(docC.blocks[0].section).toBe('abstract')
    expect(docC.blocks[1].section).toBe('other')
  })

  it('recognizes fallback Chinese numbering headings and expanded academic section keywords in plain text', () => {
    const doc = parseText(
      [
        '一、问题的提出',
        '背景段落内容。',
        '二、相关研究',
        '理论与文献回顾内容。',
        '（一）早期流派梳理',
        '细分文献内容。',
        '三、讨论与结语',
        '总结全文并展望未来。',
      ].join('\n'),
      'paste',
    )
    expect(doc.blocks[0].headingLevel).toBe(1)
    expect(doc.blocks[0].section).toBe('introduction')
    expect(doc.blocks[1].section).toBe('introduction')

    expect(doc.blocks[2].headingLevel).toBe(1)
    expect(doc.blocks[2].section).toBe('literature_review')
    expect(doc.blocks[3].section).toBe('literature_review')
    expect(doc.blocks[4].headingLevel).toBe(2)
    expect(doc.blocks[4].section).toBe('literature_review')
    expect(doc.blocks[5].section).toBe('literature_review')

    expect(doc.blocks[6].headingLevel).toBe(1)
    expect(doc.blocks[6].section).toBe('conclusion')
    expect(doc.blocks[7].section).toBe('conclusion')
  })

  it('groups narrative chapters by real heading title in outline and counts narrative headings', async () => {
    const data = await buildDocxBuffer(COURSE_ESSAY_PARAS, CHINESE_WORD_STYLES_XML)
    const doc = await parseDocx(data, '自我认同课程论文.docx')
    const groups = groupOutlineBlocks(doc.blocks)

    const titles = groups.map((g) => g.title)
    expect(titles).toContain('一、曾经的我：被外部坐标定义的阶段')
    expect(titles).toContain('二、被忽略的面貌：日常经验中的裂隙')
    expect(titles).toContain('三、今天的回答：在对话中重新定位')
    expect(titles).toContain('四、结语')
    expect(groups.find((g) => g.first === 11)?.children[0].title).toBe('（一）经典阅读带来的认知冲击')
    expect(titles).toContain('参考文献')
    expect(countNarrativeHeadings(doc.blocks)).toBe(3)
  })
})

describe('Outline real titles, chapter-level batch reclassification, and narrative hint UI', () => {
  let container: HTMLDivElement
  let root: Root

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
    root.unmount()
  })

  it('renders real chapter titles, allows one-click batch reclassification of unlocked blocks in a chapter, and shows dismissible narrative hint', async () => {
    const data = await buildDocxBuffer(COURSE_ESSAY_PARAS, CHINESE_WORD_STYLES_XML)
    const doc = await parseDocx(data, '自我认同课程论文.docx')
    await openDocument(doc, data)

    flushSync(() => root.render(createElement(App)))

    const aside = container.querySelector('aside')!
    expect(aside.textContent).toContain('一、曾经的我：被外部坐标定义的阶段')
    expect(aside.textContent).toContain('二、被忽略的面貌：日常经验中的裂隙')
    expect(aside.textContent).toContain('三、今天的回答：在对话中重新定位')

    // Lightweight narrative hint with COPY text is visible and dismissible
    expect(aside.textContent).toContain(COPY.workspace.narrativeOutlineHint)

    // Batch-reclassify chapter 二、被忽略的面貌：日常经验中的裂隙 -> 文献综述
    const batchSelect = aside.querySelector(
      `select[aria-label="${COPY.workspace.chapterBatchClassifyAriaPrefix}二、被忽略的面貌：日常经验中的裂隙"]`,
    ) as HTMLSelectElement
    expect(batchSelect).toBeTruthy()
    flushSync(() => {
      batchSelect.value = 'literature_review'
      batchSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const updatedBlocks = useDesk.getState().doc.blocks
    const body2 = updatedBlocks.find((b) => b.original.includes('第一次真正意识到自我并非既定实体'))!
    const h1b = updatedBlocks.find((b) => b.original.includes('二、被忽略的面貌'))!
    const h2 = updatedBlocks.find((b) => b.original.includes('（一）经典阅读'))!
    expect(body2.section).toBe('literature_review')
    // Locked headings remain locked
    expect(h1b.locked).toBe(true)
    expect(h2.locked).toBe(true)

    expect(aside.textContent).toContain('四、结语')
    expect(aside.textContent).toContain('（一）经典阅读带来的认知冲击')
    const titles = () =>
      Array.from(aside.querySelectorAll('.chapter-toggle')).map((el) => el.textContent)
    const before = titles()
    const chapter = batchSelect.closest('.chapter')!
    const toggle = () =>
      flushSync(() => chapter.querySelector<HTMLButtonElement>('.chapter-lock')!.click())
    toggle()
    expect(useDesk.getState().doc.blocks[13].locked).toBe(true)
    expect(useDesk.getState().doc.blocks[15].locked).toBe(false)
    toggle()
    expect(useDesk.getState().doc.blocks[13].locked).toBe(false)
    expect(useDesk.getState().doc.blocks[12].locked).toBe(true)
    const heading = container.querySelector<HTMLSelectElement>('#block-p13 .heading-select')!
    function changeLevel(value: string) {
      flushSync(() => {
        heading.value = value
        heading.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    changeLevel('2')
    expect(titles()).toContain(body2.original)
    expect(useDesk.getState().doc.blocks[13].locked).toBe(true)
    changeLevel('')
    expect(titles()).toEqual(before)
    expect(useDesk.getState().doc.blocks[13].section).toBe('literature_review')

    // Dismiss narrative hint
    const dismissBtn = aside.querySelector(
      `button[aria-label="${COPY.workspace.narrativeOutlineHintDismiss}"]`,
    ) as HTMLButtonElement
    expect(dismissBtn).toBeTruthy()
    flushSync(() => dismissBtn.click())
    expect(aside.textContent).not.toContain(COPY.workspace.narrativeOutlineHint)
  })
})
