import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, RotateCcw, Radio, Eye, EyeOff } from 'lucide-react'
import { type Settings, type Provider, type ProviderConfig, type Effort, sections } from '../core/types'
import { useDesk, saveSettings, errorMessage } from '../store'
import { presets, preset } from '../core/llm/reasoning'
import { complete } from '../core/llm/gateway'
import { download } from '../core/exporter'
import { profiles, variables, importProfile } from '../prompts'
import { Modal } from './ui/dialog'
import { Button } from './ui/button'
type Route = keyof Settings['routes']
export function SettingsPanel({
  close,
  initial = 0,
  route,
}: {
  close: () => void
  initial?: number
  route: Route
}) {
  const [s, update] = useState(useDesk.getState().settings)
  const [tab, setTab] = useState(initial)
  const [role, setRole] = useState<Route>(route)
  const [visible, show] = useState(false)
  const [message, msg] = useState('')
  const [pending, setPending] = useState(false)
  const [section, select] = useState<(typeof sections)[number]>('摘要')
  const [terms, setTerms] = useState(s.terms.join('\n'))
  const [cache] = useState(() => new Map(Object.entries(s.providerHistory ?? {})))
  const c = s.routes[role],
    p = s.prompt
  function config(patch: Partial<ProviderConfig>) {
    msg('')
    update({ ...s, routes: { ...s.routes, [role]: { ...c, ...patch } } })
  }
  function change(provider: Provider) {
    cache.set(role + c.provider, c)
    show(false)
    update({ ...s, routes: { ...s.routes, [role]: cache.get(role + provider) ?? preset(provider) } })
    cache.delete(role + provider)
    msg('')
  }
  async function test() {
    setPending(true)
    msg('正在测试连接…')
    try {
      await complete(c, 'Reply with OK.', s.proxy, AbortSignal.timeout(30000))
      msg('连接成功，已收到模型响应。')
    } catch (e) {
      msg(errorMessage(e))
    } finally {
      setPending(false)
    }
  }
  return (
    <Modal title="设置中心" close={close}>
      <div className="tabs">
        {['模型网关', '改写与保护', '提示词模板'].map((t, i) => (
          <button
            key={t}
            className={i === tab ? 'active' : ''}
            onClick={() => {
              setTab(i)
              msg('')
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {!tab ? (
        <fieldset disabled={pending} className="space-y-3">
          <div className="flex items-center gap-2">
            {(['rewrite', 'structure'] as const).map((r) => (
              <Button
                key={r}
                size="sm"
                variant={role === r ? 'secondary' : 'ghost'}
                onClick={() => {
                  setRole(r)
                  msg('')
                  show(false)
                }}
              >
                {r === 'rewrite' ? '核心改写模型' : '结构识别模型'}
              </Button>
            ))}
          </div>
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
            <div className="relative">
              <input
                type={visible ? 'text' : 'password'}
                autoComplete="off"
                value={c.apiKey}
                placeholder="仅保存在本地浏览器"
                onChange={(e) => config({ apiKey: e.target.value.trim() })}
              />
              <Button
                className="absolute right-1 top-1"
                variant="ghost"
                size="icon"
                aria-label="切换密钥可见性"
                onClick={() => show(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </Button>
            </div>
          </label>
          <div className="grid grid-cols-[2fr_1fr] gap-3">
            <label>
              Model ID
              <input value={c.model} onChange={(e) => config({ model: e.target.value })} />
            </label>
            <label>
              推理等级
              <select value={c.effort} onChange={(e) => config({ effort: e.target.value as Effort })}>
                {['off', 'low', 'medium', 'high'].map((v, i) => (
                  <option key={v} value={v}>
                    {['关闭', '低', '中', '高'][i]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            全局 CORS Proxy URL（可选）
            <input
              placeholder="https://your-worker.workers.dev"
              value={s.proxy}
              onChange={(e) => update({ ...s, proxy: e.target.value.trim() })}
            />
          </label>
          <p className="hint">
            密钥以明文存于本机。调用时，服务商与配置的代理可读取请求和密钥。仅使用可信地址。部分模型不支持关闭推理或指定档位。
          </p>
          <Button size="sm" variant="outline" onClick={test}>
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
              max="15"
              value={s.tolerance}
              onChange={(e) => update({ ...s, tolerance: +e.target.value })}
            />
          </label>
          <p className="hint">不计保护内容。偏差超限时自动修复一次，仍超限的段落标为黄色或红色。</p>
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
          <label>
            专有名词保护词表
            <textarea
              rows={6}
              placeholder="每行一个术语"
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
            />
          </label>
          <p className="hint">自动保护引用、公式、统计数据和图表编号。新词表也会用于导出校验。</p>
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
              rows={4}
              value={p.global}
              onChange={(e) => update({ ...s, prompt: { ...p, global: e.target.value } })}
            />
          </label>
          <label>
            章节规则
            <select value={section} onChange={(e) => select(e.target.value as typeof section)}>
              {sections.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <textarea
            aria-label="章节规则"
            rows={3}
            value={p.sections[section]}
            onChange={(e) =>
              update({ ...s, prompt: { ...p, sections: { ...p.sections, [section]: e.target.value } } })
            }
          />
          <p className="hint">可用变量 {variables.map((v) => '{{' + v + '}}').join(' ')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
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
                        msg('已导入模板')
                      } catch (err) {
                        msg(errorMessage(err))
                      }
                  }}
                />
              </label>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => download('prompts.json', JSON.stringify(p, null, 2))}
            >
              <ArrowDownToLine />
              导出 JSON
            </Button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" className="text-sm text-primary">
          {message}
        </p>
      )}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={close}>
          取消
        </Button>
        <Button
          disabled={pending}
          onClick={() => {
            saveSettings({
              ...s,
              providerHistory: Object.fromEntries(cache),
              terms: terms
                .split('\n')
                .map((t) => t.trim())
                .filter(Boolean),
            })
            close()
          }}
        >
          保存设置
        </Button>
      </div>
    </Modal>
  )
}
