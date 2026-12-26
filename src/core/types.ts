// Prompt profiles keep their original keys, including custom profiles in IndexedDB.
export const promptKeys = {
  abstract: '摘要',
  introduction: '引言',
  literature_review: '文献综述',
  methodology: '方法',
  results_discussion: '结果与讨论',
  conclusion: '结论',
  references: '参考文献',
  other: '其他',
} as const
export const sections = Object.values(promptKeys)
export type Section = (typeof sections)[number]
export type Strategy = keyof typeof promptKeys
export const strategies = Object.keys(promptKeys) as Strategy[]
export function strategyFor(value: unknown): Strategy {
  return strategies.find((key) => value === key || value === promptKeys[key]) ?? 'other'
}
export type HeadingLevel = 1 | 2 | 3
export type Source = 'docx' | 'pdf' | 'txt' | 'md' | 'paste'
export interface Version {
  text: string
  created: number
  label: string
}
export interface Block {
  blockId: string
  original: string
  style: {
    name?: string
    heading?: number // Source style only. Use isHeading and headingLevel for the editable outline.
    outlineLvl?: number
    fontSize?: number
    boldRatio?: number
    jc?: string
    spacing?: { before?: number }
    page?: number
    readonlyReason?: string
    prefix?: string
  }
  isHeading: boolean
  headingLevel?: HeadingLevel
  manualHeading?: boolean
  section: Strategy
  locked: boolean
  selected: boolean
  versions: Version[]
  active: number // -1 selects the original
}
export interface DocumentAST {
  id: string
  name: string
  source: Source
  blocks: Block[]
}
export type Provider = 'OpenAI' | 'Gemini' | 'Claude' | 'DeepSeek' | 'Grok' | 'Kimi' | 'Custom'
export type Effort = 'off' | 'low' | 'medium' | 'high'
export interface ProviderConfig {
  provider: Provider
  baseUrl: string
  apiKey: string
  model: string
  effort: Effort
  temperature?: number
  top_p?: number
}
export interface RewriteTask {
  blockId: string
  instruction: string
  state: 'queued' | 'running' | 'done' | 'error'
  error?: string
}
export interface PromptProfile {
  name: string
  global: string
  sections: Record<Section, string>
}
export interface Settings {
  settingsVersion?: number
  routes: Record<'structure' | 'rewrite', ProviderConfig>
  secondPassAudit?: boolean
  autoStructure?: boolean
  reuseRewriteForStructure?: boolean
  sessionOnlyApiKeys?: boolean
  providerHistory?: Record<string, ProviderConfig>
  proxy: string
  tolerance: number
  concurrency: number
  terms: string[]
  prompt: PromptProfile
}
export function chosen(block: Block) {
  return block.versions[block.active]?.text ?? block.original
}
