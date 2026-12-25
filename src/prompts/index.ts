export {
  REWRITABLE_SECTION_KEYS,
  SECTION_KEYS,
  SECTION_KEY_TO_CORE_SECTION,
  CORE_SECTION_TO_KEY,
  SECTION_LABELS_ZH,
  SECTION_LABELS_EN,
  type RewritableSectionKey,
  type SectionKey,
  type RewriteIntensity,
  type PromptLanguage,
  type StructureBlockSummary,
  type StructureClassificationItem,
  type PromptProfile,
  type RepairPromptKey,
  type QuickActionKey,
  type QuickActionPrompt,
  type PromptTemplateVariables,
  type RenderTemplateOptions,
  type PromptExportSchema,
  type ValidationResult,
  type RenderedPromptPair,
} from './types'

export {
  STRUCTURE_CLASSIFIER_SYSTEM_PROMPT,
  STRUCTURE_CLASSIFIER_PROMPT,
  formatStructureClassifierUserPrompt,
  parseStructureClassifierOutput,
} from './classifier'

export {
  BUILTIN_PROMPT_PROFILES,
  DEFAULT_PROFILE_ID,
  getBuiltinProfileById,
} from './profiles'

export {
  REPAIR_PROMPTS,
  QUICK_ACTION_PROMPTS,
  QUICK_TWEAK_INSTRUCTIONS,
  SECOND_PASS_AUDIT_PROMPT,
  type QuickTweakLabel,
} from './repair'

export {
  TEMPLATE_VARIABLE_DEFS,
  LEGACY_TO_NATURAL_VARIABLE,
  NATURAL_TO_LEGACY_VARIABLE,
  TEMPLATE_TOKEN_PATTERN,
  resolveTemplateVariableKey,
  type LegacyTemplateVariable,
  type NaturalTemplateVariable,
  type TemplateVariableMeta,
} from './variables'

export {
  PROMPT_EXPORT_APP,
  PROMPT_EXPORT_SCHEMA_VERSION,
  renderPromptTemplate,
  buildRewriteMessages,
  extractRewrittenTag,
  exportPromptProfilesToJson,
  validatePromptExportPayload,
  importPromptProfilesFromJson,
  variables,
  profiles,
  toCorePromptProfile,
  render,
  importProfile,
  type CoreRenderInput,
} from './renderer'
