import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  RotateCcw,
  Radio,
  Eye,
  EyeOff,
  ExternalLink,
  Code2,
  RefreshCw,
  LoaderCircle,
} from 'lucide-react'
import { COPY } from '../config/copy'
import { EXTERNAL_LINKS } from '../config/links'
import {
  type Settings,
  type Provider,
  type ProviderConfig,
  type Effort,
  strategyFor,
  sections,
} from '../core/types'
import { useDesk, saveSettings, errorMessage } from '../store'
import {
  DEFAULT_TEMPERATURE,
  canSetTemperature,
  presets,
  preset,
  isStructureReusingRewrite,
  resolveRouteConfig,
} from '../core/llm/reasoning'
import { testConnection, type DiagnosticCode } from '../core/llm/gateway'
import { fetchModels, getCachedModels } from '../core/llm/models'
import { buildRewritePrompt } from '../core/llm/scheduler'
import { download } from '../core/exporter'
import { insertAtCursor } from '../core/workflow'
import {
  profiles,
  TEMPLATE_VARIABLE_DEFS,
  importProfile,
  QUICK_TWEAK_INSTRUCTIONS,
} from '../prompts'
import { Modal } from './ui/dialog'
import { Button } from './ui/button'
import { Combobox } from './ui/combobox'

type Route = keyof Settings['routes']
type StatusTone = 'info' | 'ok' | 'error'

const EFFORT_LABELS: Record<Effort, string> = {
  off: '关闭',
  low: '低',
  medium: '中',
  high: '高',
}

const DIAG_BADGE: Partial<Record<DiagnosticCode, string>> = {
  auth: '认证/权限',
  not_found: '404 路径/模型',
  rate_limit: '429 限流/额度',
  network: '网络/CORS',
  server: '服务端错误',
}

export function SettingsPanel({
  close,
  initial = 0,
  route,
  activeBlockIndex = 0,
}: {
  close: () => void
  initial?: number
  route: Route
  activeBlockIndex?: number
}) {
  const initialSettings = useMemo(() => useDesk.getState().settings, [])
  const [s, update] = useState(initialSettings)
  const [tab, setTab] = useState(initial)
  const [role, setRole] = useState<Route>(route)
  const [visible, show] = useState(false)
  const [message, setMessage] = useState<{ text: string; tone: StatusTone; badge?: string } | null>(
    null,
  )
  const [pending, setPending] = useState(false)
  const [fetchingModels, setFetchingModels] = useState(false)
  const [modelOpenSignal, setModelOpenSignal] = useState(0)
  const [section, select] = useState<(typeof sections)[number]>('摘要')
  const [terms, setTerms] = useState(s.terms.join('\n'))
  const [savedHistory] = useState(() => {
    const map = new Map<string, ProviderConfig>(Object.entries(initialSettings.providerHistory ?? {}))
    for (const r of ['rewrite', 'structure'] as const) {
      const cfg = initialSettings.routes[r]
      if (cfg.model.trim() || cfg.apiKey.trim()) map.set(r + cfg.provider, cfg)
    }
    return map
  })
  const [focusedEditor, setFocusedEditor] = useState<'global' | 'section'>('section')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewInstruction, setPreviewInstruction] = useState('改写')
  const globalRef = useRef<HTMLTextAreaElement>(null)
  const sectionRef = useRef<HTMLTextAreaElement>(null)

  const reusing = isStructureReusingRewrite(s)
  const structureDisabled = role === 'structure' && reusing
  const c = s.routes[role]
  const effectiveConfig = resolveRouteConfig(s, role)
  const p = s.prompt
  const doc = useDesk((state) => state.doc)

  const [models, setModels] = useState<string[]>(() => getCachedModels(c.provider, c.baseUrl))

  useEffect(() => {
    setModels(getCachedModels(c.provider, c.baseUrl))
  }, [role, c.provider, c.baseUrl])

  const parsedTerms = useMemo(
    () =>
      terms
        .split('\n')
        .map((t) => t.trim())
        .filter(Boolean),
    [terms],
  )

  const previewTarget = useMemo(() => {
    const blocks = doc.blocks
    const current = blocks[activeBlockIndex]
    const targetBlock =
      (current && !current.locked ? current : blocks.find((b) => !b.locked)) ?? blocks[0]
    if (!targetBlock) {
      const fallbackBlock = {
        blockId: 'preview',
        original: '实验结果表明，模型准确率达到 94.2%（p < 0.01）[1]，显著优于既有基线方法。',
        style: {},
        section: strategyFor(section),
        isHeading: false,
        locked: false,
        selected: true,
        versions: [],
        active: -1,
      }
      return {
        label: COPY.settings.promptPreviewFallbackName,
        block: fallbackBlock,
        blocks: [fallbackBlock],
      }
    }
    const idx = blocks.indexOf(targetBlock)
    return {
      label: `段落 ${String(idx + 1).padStart(2, '0')} · ${COPY.strategy[targetBlock.section]}`,
      block: targetBlock,
      blocks,
    }
  }, [doc.blocks, activeBlockIndex, section])

  const renderedPreview = useMemo(() => {
    if (!previewOpen) return ''
    return buildRewritePrompt(
      previewTarget.block,
      previewInstruction,
      { prompt: p, terms: parsedTerms, tolerance: s.tolerance },
      previewTarget.blocks,
    )
  }, [previewOpen, previewTarget, previewInstruction, parsedTerms, p, s.tolerance])

  function config(patch: Partial<ProviderConfig>) {
    setMessage(null)
    update({ ...s, routes: { ...s.routes, [role]: { ...c, ...patch } } })
  }

  function change(provider: Provider) {
    show(false)
    const restored = savedHistory.get(role + provider)
    const nextConfig = restored ? { ...restored } : preset(provider)
    update({ ...s, routes: { ...s.routes, [role]: nextConfig } })
    setModels(getCachedModels(nextConfig.provider, nextConfig.baseUrl))
    setMessage(null)
  }

  async function loadModelsList() {
    setFetchingModels(true)
    setMessage({ text: COPY.settings.fetchModelsPending, tone: 'info' })
    try {
      const result = await fetchModels(c, s.proxy, AbortSignal.timeout(30000))
      if (result.ok) {
        setModels(result.models)
        if (result.models.length) {
          setModelOpenSignal((n) => n + 1)
          setMessage({
            text: `${COPY.settings.fetchModelsSuccessPrefix} ${result.models.length} ${COPY.settings.fetchModelsSuccessSuffix}`,
            tone: 'ok',
          })
        } else {
          setMessage({ text: COPY.settings.fetchModelsEmptyResult, tone: 'error' })
        }
      } else {
        setMessage({
          text: result.message,
          tone: 'error',
          badge: DIAG_BADGE[result.code],
        })
      }
    } catch (e) {
      setMessage({ text: errorMessage(e), tone: 'error' })
    } finally {
      setFetchingModels(false)
    }
  }

  async function test() {
    if (!effectiveConfig.model.trim()) {
      setMessage({ text: COPY.settings.modelRequiredError, tone: 'error' })
      return
    }
    setPending(true)
    setMessage({ text: COPY.settings.testConnectionPending, tone: 'info' })
    try {
      const result = await testConnection(effectiveConfig, s.proxy, AbortSignal.timeout(30000))
      if (result.ok) {
        setMessage({ text: result.message, tone: 'ok' })
      } else {
        setMessage({
          text: result.message,
          tone: 'error',
          badge: DIAG_BADGE[result.code],
        })
      }
    } catch (e) {
      setMessage({ text: errorMessage(e), tone: 'error' })
    } finally {
      setPending(false)
    }
  }

  function insertVariable(variable: string) {
    const token = `{{${variable}}}`
    const targetRef = focusedEditor === 'global' ? globalRef.current : sectionRef.current
    const currentText = focusedEditor === 'global' ? p.global : p.sections[section]
    const start = targetRef?.selectionStart ?? currentText.length
    const end = targetRef?.selectionEnd ?? currentText.length
    const { value, cursor } = insertAtCursor(currentText, token, start, end)
    if (focusedEditor === 'global') {
      update({ ...s, prompt: { ...p, global: value } })
    } else {
      update({ ...s, prompt: { ...p, sections: { ...p.sections, [section]: value } } })
    }
    requestAnimationFrame(() => {
      targetRef?.focus()
      targetRef?.setSelectionRange(cursor, cursor)
    })
  }

  const busy = pending || fetchingModels

  return (
    <Modal title="设置中心" close={close}>
      <div className="tabs">
        {['模型网关', '改写与保护', '提示词模板'].map((t, i) => (
          <button
            key={t}
            className={i === tab ? 'active' : ''}
            onClick={() => {
              setTab(i)
              setMessage(null)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {!tab ? (
        <fieldset disabled={busy} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['rewrite', 'structure'] as const).map((r) => (
              <Button
                key={r}
                size="sm"
                variant={role === r ? 'secondary' : 'ghost'}
                onClick={() => {
                  setRole(r)
                  setMessage(null)
                  show(false)
                }}
              >
                {r === 'rewrite' ? '核心改写模型' : '结构识别模型'}
              </Button>
            ))}
          </div>

          {role === 'structure' && (
            <div className="reuse-box">
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={reusing}
                  onChange={(e) => {
                    setMessage(null)
                    update({ ...s, reuseRewriteForStructure: e.target.checked })
                  }}
                />
                <span>{COPY.settings.reuseStructureLabel}</span>
              </label>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={s.autoStructure !== false}
                  onChange={(e) => update({ ...s, autoStructure: e.target.checked })}
                />
                <span>{COPY.settings.autoStructure}</span>
              </label>
              <p className="hint">{COPY.settings.autoStructureHint}</p>
              {reusing && (
                <div className="reuse-summary">
                  <div className="text-xs font-medium text-ink">
                    {COPY.settings.reuseSummaryTitle}
                  </div>
                  <p className="hint mt-1">{COPY.settings.reuseStructureHint}</p>
                  <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-2">
                    <span className="min-w-0 truncate">服务商：{presets[s.routes.rewrite.provider][0]}</span>
                    <span className="min-w-0 truncate">
                      Model ID：{s.routes.rewrite.model || COPY.settings.unselectedModel}
                    </span>
                    <span className="min-w-0 truncate">Base URL：{s.routes.rewrite.baseUrl || '未填写'}</span>
                    <span className="min-w-0 truncate">
                      推理：{EFFORT_LABELS[s.routes.rewrite.effort]} ·{' '}
                      {s.routes.rewrite.apiKey
                        ? COPY.settings.reuseSummaryHasKey
                        : COPY.settings.reuseSummaryNoKey}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {!structureDisabled && (
            <>
              <label>
                服务商
                <select value={c.provider} onChange={(e) => change(e.target.value as Provider)}>
                  {Object.entries(presets).map(([k, [name]]) => (
                    <option key={k} value={k}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Base URL
                <input value={c.baseUrl} onChange={(e) => config({ baseUrl: e.target.value })} />
              </label>
              <label>
                API Key
                <div className="relative mt-1.5">
                  <input
                    className="mt-0! pr-11!"
                    type={visible ? 'text' : 'password'}
                    autoComplete="off"
                    value={c.apiKey}
                    placeholder="仅存于当前浏览器本地"
                    onChange={(e) => config({ apiKey: e.target.value.trim() })}
                  />
                  <Button
                    className="absolute right-1 top-1/2 -translate-y-1/2"
                    variant="ghost"
                    size="icon"
                    type="button"
                    aria-label="切换密钥可见性"
                    onClick={() => show(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </Button>
                </div>
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
                <div className="min-w-0">
                  <div className="flex min-h-5 items-center justify-between gap-2">
                    <span className="text-[13px] font-medium">Model ID</span>
                    <Button
                      type="button"
                      size="tiny"
                      variant="ghost"
                      className="h-5 shrink-0 px-1.5 text-primary!"
                      disabled={busy || !c.baseUrl.trim()}
                      onClick={loadModelsList}
                    >
                      {fetchingModels ? (
                        <LoaderCircle className="size-3.5! animate-spin" />
                      ) : (
                        <RefreshCw className="size-3.5!" />
                      )}
                      {fetchingModels
                        ? COPY.settings.fetchingModelsButton
                        : models.length
                          ? COPY.settings.refreshModelsButton
                          : COPY.settings.fetchModelsButton}
                    </Button>
                  </div>
                  <Combobox
                    ariaLabel="Model ID"
                    value={c.model}
                    suggestions={models}
                    openSignal={modelOpenSignal}
                    onChange={(model) => config({ model })}
                  />
                </div>
                <label>
                  推理等级
                  <select
                    value={c.effort}
                    onChange={(e) => config({ effort: e.target.value as Effort })}
                  >
                    {(['off', 'low', 'medium', 'high'] as const).map((v) => (
                      <option key={v} value={v}>
                        {EFFORT_LABELS[v]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {role === 'rewrite' && (
                <label>
                  改写温度 · {c.temperature ?? DEFAULT_TEMPERATURE}
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={c.temperature ?? DEFAULT_TEMPERATURE}
                    disabled={!canSetTemperature(c)}
                    onChange={(e) => config({ temperature: +e.target.value })}
                  />
                  <span className="hint">
                    {canSetTemperature(c)
                      ? '温度越高，措辞变化通常越大。结构识别单独使用低温度。'
                      : '当前模型或推理设置下不发送采样参数。'}
                  </span>
                </label>
              )}
            </>
          )}

          <label className="inline-check pt-1">
            <input
              type="checkbox"
              checked={Boolean(s.sessionOnlyApiKeys)}
              onChange={(e) => update({ ...s, sessionOnlyApiKeys: e.target.checked })}
            />
            <span>{COPY.settings.sessionOnlyKeysLabel}</span>
          </label>
          {s.sessionOnlyApiKeys && <p className="hint">{COPY.settings.sessionOnlyKeysHint}</p>}

          <label>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span>全局 CORS Proxy URL（可选）</span>
              <a
                className="ext-link"
                href={EXTERNAL_LINKS.corsProxyGuide}
                target="_blank"
                rel="noopener noreferrer"
                title={COPY.links.corsGuideTitle}
              >
                {COPY.links.corsGuideLabel}
                <ExternalLink className="size-3!" />
              </a>
            </span>
            <input
              placeholder="https://your-worker.workers.dev"
              value={s.proxy}
              onChange={(e) => update({ ...s, proxy: e.target.value.trim() })}
            />
          </label>
          <p className="hint">
            API Key 仅存于本地浏览器（可勾选上方“仅本次会话保存”）。调用模型时，所选服务商与配置的代理可读取请求文本与密钥，请勿使用来路不明的公共代理；部分模型不支持关闭推理或指定档位。
          </p>
          <Button type="button" size="sm" variant="outline" onClick={test}>
            <Radio />
            测试连接
          </Button>
        </fieldset>
      ) : tab === 1 ? (
        <div className="space-y-5">
          <label>
            字数容差 ±{s.tolerance}%
            <input
              type="range"
              min="3"
              max="35"
              value={s.tolerance}
              onChange={(e) => update({ ...s, tolerance: +e.target.value })}
            />
          </label>
          <p className="hint">
            字数统计不含保护内容。字数超限时自动触发一次定向修复，仍超限的段落以黄色或红色徽章标出。
          </p>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={s.secondPassAudit ?? true}
              onChange={(e) => update({ ...s, secondPassAudit: e.target.checked })}
            />
            <span>开启二轮去 AI 自检</span>
          </label>
          <p className="hint">每段额外调用一次改写模型。自检失败时保留上一稿。</p>
          <label>
            并发段落数 · {s.concurrency}
            <input
              type="range"
              min="1"
              max="8"
              value={s.concurrency}
              onChange={(e) => update({ ...s, concurrency: +e.target.value })}
            />
          </label>
          <p className="hint">设为 1 时按顺序改写，下一段可参考上一段的最新结果。</p>
          <label>
            专有名词保护词表
            <textarea
              rows={6}
              placeholder="每行一个术语"
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
            />
          </label>
          <p className="hint">自动保护引用、公式、统计数值与图表编号；更新后的保护词表也会同步用于编辑与导出校验。</p>
        </div>
      ) : (
        <div className="space-y-3">
          <label>
            预设包
            <select
              value={p.name}
              onChange={(e) =>
                update({ ...s, prompt: profiles.find((t) => t.name === e.target.value)! })
              }
            >
              {[...new Set([...profiles.map((t) => t.name), p.name])].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            全局规则
            <textarea
              ref={globalRef}
              rows={4}
              value={p.global}
              onFocus={() => setFocusedEditor('global')}
              onChange={(e) => update({ ...s, prompt: { ...p, global: e.target.value } })}
            />
          </label>
          <label>
            章节规则
            <select value={section} onChange={(e) => select(e.target.value as typeof section)}>
              {sections.map((v) => (
                <option key={v} value={v}>
                  {COPY.strategy[strategyFor(v)]}
                </option>
              ))}
            </select>
          </label>
          <textarea
            ref={sectionRef}
            aria-label="章节规则"
            rows={3}
            value={p.sections[section]}
            onFocus={() => setFocusedEditor('section')}
            onChange={(e) =>
              update({
                ...s,
                prompt: { ...p, sections: { ...p.sections, [section]: e.target.value } },
              })
            }
          />
          <div>
            <p className="hint mb-1.5">{COPY.settings.promptChipsHint}</p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_VARIABLE_DEFS.map((item) => {
                const tooltip = `${item.description}（${COPY.settings.promptChipExamplePrefix}${item.example}）`
                return (
                  <button
                    key={item.key}
                    type="button"
                    className="var-chip"
                    title={tooltip}
                    data-tooltip={tooltip}
                    data-variable={item.label}
                    onClick={() => insertVariable(item.label)}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreviewOpen((prev) => !prev)}
            >
              <Code2 />
              {previewOpen ? COPY.settings.promptPreviewHide : COPY.settings.promptPreviewShow}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                update({ ...s, prompt: profiles.find((t) => t.name === p.name) ?? profiles[0] })
              }
            >
              <RotateCcw />
              恢复默认
            </Button>
            <Button asChild variant="outline" size="sm">
              <label className="cursor-pointer">
                <ArrowUpFromLine />
                导入 JSON
                <input
                  type="file"
                  hidden
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (file)
                      try {
                        update({ ...s, prompt: importProfile(await file.text()) })
                        setMessage({ text: '已导入提示词模板。', tone: 'ok' })
                      } catch (err) {
                        setMessage({ text: errorMessage(err), tone: 'error' })
                      }
                  }}
                />
              </label>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => download('prompts.json', JSON.stringify(p, null, 2))}
            >
              <ArrowDownToLine />
              导出 JSON
            </Button>
          </div>
          {previewOpen && (
            <div className="prompt-preview">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-muted mb-1.5">
                <span>
                  {COPY.settings.promptPreviewHeader} · {previewTarget.label}
                </span>
                <select
                  aria-label="预览指令类型"
                  className="prompt-preview-select"
                  value={previewInstruction}
                  onChange={(e) => setPreviewInstruction(e.target.value)}
                >
                  {['改写', ...Object.keys(QUICK_TWEAK_INSTRUCTIONS)].map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              </div>
              <pre>{renderedPreview}</pre>
            </div>
          )}
        </div>
      )}
      {message && (
        <div
          role="status"
          className={
            'diag-status ' +
            (message.tone === 'ok' ? 'ok' : message.tone === 'error' ? 'error' : 'info')
          }
        >
          {message.badge && <span className="diag-badge">{message.badge}</span>}
          <span>{message.text}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <div className="flex items-center gap-3 text-xs">
          <a
            className="ext-link"
            href={EXTERNAL_LINKS.github}
            target="_blank"
            rel="noopener noreferrer"
            title={COPY.links.githubTitle}
          >
            {COPY.links.githubLabel}
            <ExternalLink className="size-3!" />
          </a>
          <a
            className="ext-link"
            href={EXTERNAL_LINKS.docs}
            target="_blank"
            rel="noopener noreferrer"
            title={COPY.links.docsTitle}
          >
            {COPY.links.docsLabel}
            <ExternalLink className="size-3!" />
          </a>
        </div>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            取消
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              const nextHistory = new Map(savedHistory)
              for (const r of ['rewrite', 'structure'] as const) {
                const cfg = s.routes[r]
                if (cfg.model.trim() || cfg.apiKey.trim()) {
                  nextHistory.set(r + cfg.provider, cfg)
                }
              }
              saveSettings({
                ...s,
                providerHistory: Object.fromEntries(nextHistory),
                terms: parsedTerms,
              })
              close()
            }}
          >
            保存设置
          </Button>
        </div>
      </div>
    </Modal>
  )
}
