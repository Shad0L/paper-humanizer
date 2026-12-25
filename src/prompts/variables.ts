export type LegacyTemplateVariable =
  | 'section_type'
  | 'orig_count'
  | 'min_count'
  | 'max_count'
  | 'prev_paragraph'
  | 'protected_terms'
  | 'banned_words'
  | 'text'
  | 'target'
  | 'section'
  | 'instruction'
  | 'tolerance'

export type NaturalTemplateVariable =
  | '章节类型'
  | '原文字数'
  | '最少字数'
  | '最多字数'
  | '上一段内容'
  | '保护词表'
  | '禁用词表'
  | '待改写原文'
  | '目标字数'
  | '所属章节'
  | '微调要求'
  | '字数容差'

export interface TemplateVariableMeta {
  key: LegacyTemplateVariable
  label: NaturalTemplateVariable
  description: string
  example: string
}

export const TEMPLATE_VARIABLE_DEFS: readonly TemplateVariableMeta[] = [
  {
    key: 'section_type',
    label: '章节类型',
    description: '当前段落所属的论文章节类型，用于匹配对应章节的学术改写风格。',
    example: '引言',
  },
  {
    key: 'orig_count',
    label: '原文字数',
    description: '待改写原文的基准字数（自动排除保护占位符）。',
    example: '128',
  },
  {
    key: 'min_count',
    label: '最少字数',
    description: '根据原文字数与容差计算出的最低允许字数。',
    example: '122',
  },
  {
    key: 'max_count',
    label: '最多字数',
    description: '根据原文字数与容差计算出的最高允许字数。',
    example: '134',
  },
  {
    key: 'prev_paragraph',
    label: '上一段内容',
    description: '同章节上一段已采用的正文，用于衔接上下文并避免段首句式雷同。',
    example: '既有研究多聚焦于静态调度场景下的吞吐量优化……',
  },
  {
    key: 'protected_terms',
    label: '保护词表',
    description: '设置中配置的专有名词保护列表，改写时严禁替换或改动。',
    example: 'Transformer、LoRA',
  },
  {
    key: 'banned_words',
    label: '禁用词表',
    description: '当前预设包禁止出现的 AI 高频套话与机械衔接词列表。',
    example: '综上所述、值得注意的是',
  },
  {
    key: 'text',
    label: '待改写原文',
    description: '已将公式、引用、数值替换为保护占位符的当前段落正文。',
    example: '实验结果表明模型准确率达到 [[STAT_1]] [[CITE_2]]。',
  },
  {
    key: 'target',
    label: '目标字数',
    description: '本次改写锚定的基准目标字数（与原文字数一致）。',
    example: '128',
  },
  {
    key: 'section',
    label: '所属章节',
    description: '当前段落在文档大纲中归属的章节分类名称。',
    example: '方法',
  },
  {
    key: 'instruction',
    label: '微调要求',
    description: '本次执行的改写指令、快捷微调模板或自定义微调说明。',
    example: '打散长句',
  },
  {
    key: 'tolerance',
    label: '字数容差',
    description: '允许的字数浮动百分比数值（如 5 代表 ±5%）。',
    example: '5',
  },
] as const

export const LEGACY_TO_NATURAL_VARIABLE: Record<LegacyTemplateVariable, NaturalTemplateVariable> =
  Object.fromEntries(TEMPLATE_VARIABLE_DEFS.map((item) => [item.key, item.label])) as Record<
    LegacyTemplateVariable,
    NaturalTemplateVariable
  >

export const NATURAL_TO_LEGACY_VARIABLE: Record<NaturalTemplateVariable, LegacyTemplateVariable> =
  Object.fromEntries(TEMPLATE_VARIABLE_DEFS.map((item) => [item.label, item.key])) as Record<
    NaturalTemplateVariable,
    LegacyTemplateVariable
  >

/** Matches both legacy ASCII keys (`{{orig_count}}`) and Chinese natural-language keys (`{{原文字数}}`). */
export const TEMPLATE_TOKEN_PATTERN = /\{\{\s*([a-zA-Z0-9_\u4e00-\u9fa5]+)\s*\}\}/g

export function resolveTemplateVariableKey(rawKey: string): string {
  return (NATURAL_TO_LEGACY_VARIABLE as Record<string, string>)[rawKey] ?? rawKey
}
