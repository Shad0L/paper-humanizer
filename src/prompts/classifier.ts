import {
  SECTION_KEYS,
  type SectionKey,
  type StructureBlockSummary,
  type StructureClassificationItem,
} from './types'

export const STRUCTURE_CLASSIFIER_SYSTEM_PROMPT = `你是学术论文结构解析引擎，熟悉中文核心期刊/硕博学位论文（GB/T 7713）以及英文 SCI/SSCI/IEEE/APA 论文的章节组织规律。

你的唯一任务：根据输入的段落摘要列表（JSON 数组），将每个 blockId 准确归类到以下 7 个标签之一：
- "abstract"：中文或英文摘要正文（不含“摘要/Abstract”标题本身，不含“关键词/Keywords”行）。
- "introduction"：引言/绪论正文（研究背景、问题提出、研究意义、创新点、全文结构安排）。
- "literature_review"：文献综述/相关研究/理论基础/研究假设推导正文（梳理前人研究、评述流派、提出理论框架或假设）。
- "methodology"：研究方法/材料与方法/实验设计/模型构建/数据来源与变量说明/算法流程正文。
- "results_discussion"：实验结果/实证分析/案例分析/稳健性检验/异质性分析/结果讨论/机理分析正文。
- "conclusion"：结论/研究结论与启示/政策建议/局限与未来展望正文。
- "skip"：所有不应改写的内容块，包括：
  1. 各级标题、副标题、论文题目、作者/单位/基金脚注；
  2. 关键词行（“关键词：…” / “Keywords: …”）；
  3. 图题、表题、表注、图例、数据来源行（如“图1 …”“Table 2 …”“注：…”）；
  4. 参考文献条目、参考文献标题；
  5. 致谢、利益冲突声明、作者贡献声明、伦理声明、数据可用性声明；
  6. 独立公式块、纯代码/伪代码块、附录编号与目录页；
  7. 极短的页眉、页脚、页码或孤立符号。

判断规则（按优先级执行）：
1. 若 isHeading 为 true，或 styleName 明确表示标题/题注/参考文献/页眉页脚，直接归类为 "skip"。
2. 结合上下文顺序做章节延续推断：出现一级/二级标题后（该标题本身标为 "skip"），其后的正文段落应归属该标题对应的章节，直到遇到下一个切换章节的标题。
3. 当文章没有显式“文献综述”独立章节、但引言中某几段密集引用文献并梳理前人工作时，将其归为 "literature_review"；若只是引出问题的背景段落，仍归为 "introduction"。
4. 当“结果”与“讨论”分开成章时，两者均归为 "results_discussion"。
5. 遇到“结论与展望”“结论与建议”“总结与讨论（位于文末总结全文贡献与不足）”时，归为 "conclusion"。
6. 置信度 confidence 取值范围为 [0, 1] 之间的两位小数：特征明确给 0.90–0.99，依赖上下文推断给 0.70–0.89，边界模糊给 0.50–0.69。

严格输出规范：
- 只输出一个合法的 JSON 数组，数组元素顺序与数量必须与输入完全一致，严禁遗漏或新增任何 blockId。
- 每个元素只允许包含以下 3 个字段：{"blockId": string, "section": SectionKey, "confidence": number}。
- 禁止输出 Markdown 代码块标记（不要写 \`\`\`json）、禁止输出任何解释、前言或总结文字。`

export const STRUCTURE_CLASSIFIER_PROMPT = `请对以下论文段落摘要列表进行章节结构分类，并严格按系统要求返回纯 JSON 数组。

输入段落摘要列表（JSON）：
{{blocks_json}}`

const VALID_SECTION_SET = new Set<string>(SECTION_KEYS)

export function formatStructureClassifierUserPrompt(blocks: readonly StructureBlockSummary[]): string {
  const serialized = JSON.stringify(blocks, null, 2)
  return STRUCTURE_CLASSIFIER_PROMPT.replace('{{blocks_json}}', serialized)
}

function stripOptionalCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fenceMatch ? fenceMatch[1].trim() : trimmed
}

export function parseStructureClassifierOutput(
  rawOutput: string,
  expectedBlockIds?: readonly string[],
): StructureClassificationItem[] {
  const cleaned = stripOptionalCodeFence(rawOutput)
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    throw new Error(`结构识别结果不是合法 JSON：${message}`)
  }

  if (!Array.isArray(parsed)) {
    throw new Error('结构识别结果必须是 JSON 数组。')
  }

  const results: StructureClassificationItem[] = []
  const seenIds = new Set<string>()

  for (let i = 0; i < parsed.length; i++) {
    const entry = parsed[i]
    if (!entry || typeof entry !== 'object') {
      throw new Error(`结构识别结果第 ${i + 1} 项不是对象。`)
    }
    const record = entry as Record<string, unknown>
    const blockId = record.blockId
    const section = record.section
    const confidence = record.confidence

    if (typeof blockId !== 'string' || !blockId.trim()) {
      throw new Error(`结构识别结果第 ${i + 1} 项缺少有效的 blockId。`)
    }
    if (seenIds.has(blockId)) {
      throw new Error(`结构识别结果中存在重复的 blockId：${blockId}`)
    }
    seenIds.add(blockId)

    if (typeof section !== 'string' || !VALID_SECTION_SET.has(section)) {
      throw new Error(`blockId=${blockId} 的 section 非法：${String(section)}`)
    }

    if (
      typeof confidence !== 'number' ||
      !Number.isFinite(confidence) ||
      confidence < 0 ||
      confidence > 1
    ) {
      throw new Error(`blockId=${blockId} 的 confidence 必须是 [0, 1] 之间的数字。`)
    }

    results.push({
      blockId,
      section: section as SectionKey,
      confidence: Math.round(confidence * 100) / 100,
    })
  }

  if (expectedBlockIds) {
    const missing = expectedBlockIds.filter((id) => !seenIds.has(id))
    const expectedSet = new Set(expectedBlockIds)
    const unexpected = results.map((item) => item.blockId).filter((id) => !expectedSet.has(id))

    if (missing.length > 0 || unexpected.length > 0) {
      const parts: string[] = []
      if (missing.length > 0) parts.push(`缺失 blockId: ${missing.join(', ')}`)
      if (unexpected.length > 0) parts.push(`多余 blockId: ${unexpected.join(', ')}`)
      throw new Error(`结构识别结果与输入段落不匹配（${parts.join('；')}）。`)
    }
  }

  return results
}
