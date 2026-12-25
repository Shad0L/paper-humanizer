export const sections = [
  '摘要',
  '引言',
  '文献综述',
  '方法',
  '结果与讨论',
  '结论',
  '参考文献',
  '其他',
] as const
export type Section = (typeof sections)[number]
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
    heading?: number
    headingTitle?: string
    page?: number
    readonlyReason?: string
    prefix?: string
  }
  section: Section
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
  routes: Record<'structure' | 'rewrite', ProviderConfig>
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
