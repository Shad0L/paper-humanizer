# Paper Humanizer

面向学术论文的纯浏览器端结构化降 AI 率与学术表达自然化工作台（Local-First / BYOK），可直接部署于 GitHub Pages。

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-2563eb?logo=githubpages&logoColor=white)](https://shad0l.github.io/paper-humanizer/)
[![CI](https://github.com/Shad0L/paper-humanizer/actions/workflows/ci.yml/badge.svg)](https://github.com/Shad0L/paper-humanizer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a.svg)](./LICENSE)
![100% Local-First](https://img.shields.io/badge/Privacy-100%25%20Local--First-0f172a)

[在线体验](https://shad0l.github.io/paper-humanizer/) · [架构设计](./ARCHITECTURE.md) · [模型与 CORS 配置](#支持的大模型与浏览器直连cors说明) · [快速开始](#快速开始quick-start) · [贡献提示词预设](#自定义提示词与贡献指南contributing)

<!--
待替换界面截图：请将工作台截图提交至仓库 docs/screenshots/workbench.png 后取消下方注释
![Paper Humanizer Workbench](docs/screenshots/workbench.png)
-->

---

## 为什么做 Paper Humanizer

在学术论文修改场景下，直接将整段文本复制到通用对话界面往往会破坏原有排版、改动数据与引用，或导致篇幅失控。`Paper Humanizer` 将整套工作流结构化并完全留在浏览器本地执行：

| 对比维度 | 普通整段粘贴给对话工具 | Paper Humanizer |
| --- | --- | --- |
| **格式保留** | 复制回 Word 后丢失字体、样式、公式与修订痕迹，需人工重新排版 | 纯前端读写 OOXML，无损回填原 `.docx` 样式，并支持导出带 `<w:ins>` / `<w:del>` 的 Word 修订版 |
| **字数控制** | 模型容易随意扩写或缩减，难以稳定贴合原段落篇幅 | 剥离占位符后按中英混合口径精准计数，默认 `±5%` 容差（可调 `±3%`–`±15%`），字数超限自动触发靶向扩写/压缩修复，并以三色徽章实时反馈 |
| **引用与事实保护** | 容易误改文内引用编号、LaTeX/OMML 公式、统计值或专业术语 | 自动掩码保护引用、公式、统计数据、图表编号及专有名词保护词表，原文区悬浮标出保护片段；还原前强校验数量、字面与顺序，异常结果直接拦截 |
| **章节与审阅体验** | 缺乏结构感知，标题与参考文献易被误改，难以逐段对比多版本 | 自动识别论文结构并默认锁定标题、图注与参考文献，按章节匹配改写强度；双栏差异高亮、行内直接编辑、同抽屉查看版本历史与思考过程 |
| **数据隐私** | 依赖第三方对话平台账号与云端历史记录 | 100% Local-First（BYOK），无后端与账号体系；文档仅存本地浏览器，API Key 支持本地存储或仅本次会话保存，直连所选服务商或自建透明代理 |

---

## 核心功能特性

- **纯前端本地解析与隐私边界（Local-First / BYOK）**：无后端服务器与云端文档库。支持在浏览器内直接解析 `.docx`、`.pdf`（文本层）、`.md`、`.txt` 或粘贴文本；论文原文、改写进度与源 `.docx` 仅保存在当前浏览器本地（IndexedDB），仅在你主动调用模型时向所选服务商或自建代理发送文本。
- **双栏差异对比与高效审阅工作台**：左栏原文高亮标注所有受保护片段（悬浮显示对应占位符，划词可一键加入专有名词保护词表），右栏支持字符级差异高亮、点击即行内直接编辑、4 种快捷微调（打散长句 / 精准压缩 / 精准扩写 / 更自然）及自定义指令；版本历史与模型思考过程统一收束在右侧双 Tab 抽屉内，顶部支持按「全部 / 待改写 / 已改写 / 字数超限 / 已锁定」筛选并一键重跑超限或失败段落。
- **数据 / 公式 / 引用自动占位保护（Protected Spans Masking）**：改写前自动识别并掩码文内引用（`[[CITE_*]]`）、数学公式（LaTeX / Word OMML，`[[MATH_*]]` / `[[NODE_*]]`）、统计数值（`[[STAT_*]]`）、图表编号（`[[FIG_*]]`）及自定义专有名词（`[[TERM_*]]`）。输出还原、人工编辑与最终导出前均强制校验占位符完整性与原始顺序，严防篡改学术事实。
- **严格字数容差与自动修复（Length Guard）**：剥离占位符后按中英文混合口径精确计数（中文汉字与中文标点逐字计数，英文单词与数字按词组计数），支持 `±3%`–`±15%` 容差设置（默认 `±5%`）。单段字数超限时自动追加一次靶向压缩或扩写修复请求，并以绿（容差内）/ 黄（≤ 2 倍容差）/ 红（> 2 倍容差）三色徽章直观标识。
- **DOCX 原格式与 Word 修订版无损导出**：纯前端操作 Word XML，按源段落精确回写并保留原有字体、样式、公式与其余文档部件；支持导出保留原格式的「Word 原格式（`.docx`）」以及包含原生 `<w:ins>` / `<w:del>` 标记的「Word 修订版（Track Changes）」，同时支持导出 Markdown、纯文本、JSON 元数据与可独立打开的双栏对比 HTML 报告。
- **动态拉取服务商模型列表与灵活路由**：内置 OpenAI、Google (Gemini)、Anthropic (Claude)、DeepSeek、Grok (xAI)、Kimi (Moonshot) 及 Custom（OpenAI 兼容）7 大预设。填写 API Key 后可点击「获取模型」经 `/models` 动态拉取最新模型列表并搜索选择，也支持随时手动输入 Model ID；默认复用核心改写模型配置，亦支持按需拆分「结构识别模型」与「核心改写模型」独立路由，并将 `关闭 / 低 / 中 / 高` 推理等级映射为各厂商原生参数。
- **内置中英双语测试论文与无 Key 模拟试跑**：自带中文与英文两篇真实 `.docx` 测试论文，未配置 API Key 时即可零成本体验章节识别、预置双栏对比、4 种快捷微调、思考过程摘要以及完整的 Word 原格式/修订版导出，且不会覆盖你的本地文档。
- **可扩展提示词预设包**：内置「中文知网/维普 AIGC 深度降率」「英文 SCI / Turnitin 学术自然化」「保守学术润色模式」三套预设，覆盖 8 类章节规则，支持光标处点选插入 12 个合法模板变量、实时预览当前段落渲染后的完整 Prompt，以及标准 JSON 导入与导出。

---

## 快速开始（Quick Start）

### 方式 A：3 步在线上手（无需安装）

- **在线地址**：[https://shad0l.github.io/paper-humanizer/](https://shad0l.github.io/paper-humanizer/)

1. **先用内置测试论文无 Key 试跑**：首次打开工作台，点击欢迎页的「体验示例论文」（或在「我的文档 → 示例/测试论文」切换中文/英文测试样本），无需填写 API Key，即可直接体验「智能识别」「先试跑 2 段」、单段「改写 / 微调」、双栏差异高亮与「Word 修订版」导出。
2. **导入自己的论文**：点击「上传文档」或将 `.docx`、`.pdf`、`.md`、`.txt` 拖入导入区，也可点击「粘贴文本」填写可选标题后直接粘贴正文。后续再打开浏览器会自动恢复上次编辑的文档，点击「本地文档」可切换管理已保存的论文。
3. **填写 API Key 并一键获取模型列表**：点击右上角「设置中心 → 模型网关」，选择你的服务商并填入 API Key（如需临时使用可勾选「仅本次会话保存 API Key」），点击「获取模型」从实时拉取的列表中搜索选择 Model ID（或直接手动输入），点击「测试连接」通过后即可点击「先试跑 2 段」或「开始全篇」正式改写。

### 方式 B：Fork 并一键部署到自己的 GitHub Pages

1. Fork [`Shad0L/paper-humanizer`](https://github.com/Shad0L/paper-humanizer) 到你的 GitHub 账号。
2. 在个人仓库中打开 **Settings → Pages → Build and deployment → Source**，将其设为 **GitHub Actions**。
3. 若仓库名称不是 `paper-humanizer`，请编辑 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) 中的 `VITE_BASE` 环境变量为 `/<你的仓库名>/`（保留首尾斜杠）。
4. 推送代码到 `main` 分支（或在 **Actions** 页面手动触发 `Publish GitHub Pages`），构建完成后即可访问。全程无需在 GitHub 配置任何模型 API Key。

### 方式 C：本地克隆运行

环境要求：Node.js 24+ 与 pnpm（项目锁定 `11.25.0`）。

```bash
git clone https://github.com/Shad0L/paper-humanizer.git
cd paper-humanizer
pnpm install
pnpm dev
```

常用校验与构建命令：

```bash
pnpm test       # 运行单元测试（基于内存文档与模拟请求，无需真实论文或 API Key）
pnpm build      # 执行 TypeScript 类型检查并构建生产包至 dist/
pnpm typecheck  # 仅运行 TypeScript 类型检查
pnpm lint       # 运行 ESLint 静态检查
pnpm preview    # 本地预览 dist/ 生产构建结果
```

---

## 支持的大模型与浏览器直连（CORS）说明

> **提示**：应用内不写死默认 Model ID，支持填完 API Key 后点击「获取模型」一键动态拉取所选服务商的最新可用模型列表（也可直接手动输入任意 Model ID）。下表为 **2026 年 12 月**主流模型选型参考，请以各服务商实际返回列表为准。

| 厂商预设 | 默认 Base URL | 推荐模型示例（2026 年 12 月参考） | 浏览器直连（CORS） | 配置要点 |
| --- | --- | --- | --- | --- |
| **OpenAI** | `https://api.openai.com/v1` | `gpt-6.3-astra`（旗舰推理）、`gpt-6.2-sol`（主力均衡）、`gpt-6.1-terra`（快速高性价比） | 支持直连 | 遵循标准 OpenAI 协议，推理等级映射 `reasoning_effort` |
| **Google (Gemini)** | `https://generativelanguage.googleapis.com/v1beta` | `gemini-4-carbon`（旗舰深度推理）、`gemini-4-neon`（高效均衡）、`gemini-helium`（高速高性价比）、`gemini-3.5-flash-lite`（轻量结构识别） | 支持直连 | 使用原生 SSE 接口与 `x-goog-api-key` 请求头，支持 `/models` 动态过滤生成模型 |
| **Anthropic (Claude)** | `https://api.anthropic.com/v1` | `Claude Opus 5.6`、`Claude Sonnet 5.6`、`Claude Haiku 5.5` | 支持直连 | 自动附带浏览器直连请求头并映射原生思考参数（可在「获取模型」后选择具体版本 ID） |
| **DeepSeek** | `https://api.deepseek.com` | `DeepSeek-V4.1-Flash`（API 模型名 `deepseek-flash`）、`DeepSeek V4 Pro` | 支持直连 | 思考通道与正文自动分离，思考摘要仅在当前会话抽屉展示，不污染改写稿 |
| **Grok (xAI)** | `https://api.x.ai/v1` | `Grok 4.6` | 受 CORS 限制，建议走自建代理 | 浏览器直连通常被跨域拦截，推荐配合下方 Cloudflare Worker 代理使用 |
| **Kimi (Moonshot)** | `https://api.moonshot.cn/v1` | `Kimi K3`（`kimi-k3`） | 受 CORS 限制，建议走自建代理 | 官方接口（`.cn` / `.ai`）通常需经自建 CORS 代理转发 |
| **Custom (OpenAI-Compatible)** | 用户自定义 | 任意兼容 OpenAI 协议的中转站或本地推理服务（如 Ollama / vLLM / OneAPI） | 取决于服务端配置 | 支持 `/models` 动态拉取或手动输入 Model ID；支持 `http://localhost` / `127.0.0.1` 本机无密钥推理 |

### 解决跨域拦截：3 步部署免费 Cloudflare Worker 透明代理

#### 为什么部分模型直连会触发浏览器 CORS 限制？

出于安全防护，浏览器默认有一道“同源门禁（CORS）”：网页脚本只能访问明确声明“允许浏览器直接连接”的外部接口。目前 OpenAI、Google Gemini、Anthropic Claude、DeepSeek 已开放浏览器直连；而 **Grok (xAI)**、**Kimi (Moonshot)** 以及部分第三方中转站未开启跨域允许头，在浏览器里直接发请求或拉取模型列表就会被拦截。

最稳妥的做法是利用 Cloudflare Workers 免费额度部署一个**只属于你自己的透明转发代理**。仓库已内置极简脚本 [`worker/cors-proxy.js`](./worker/cors-proxy.js)：它仅对白名单官方域名执行 HTTPS `GET / POST` 透传并保留流式输出，**不写任何数据库（KV/D1），也不打印任何请求日志**。

#### 3 步快速部署自有代理

1. **新建并粘贴 Worker 脚本**：
   - 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)（免费账号即可，无需绑卡），依次进入 **Workers & Pages → Create → Create Worker**。
   - 点击 **Edit code**，删除默认模板代码，将本仓库 [`worker/cors-proxy.js`](./worker/cors-proxy.js) 的完整内容粘贴进去，点击右上角 **Deploy**。
   - 默认白名单已覆盖 OpenAI、Anthropic、Gemini、DeepSeek、xAI、Moonshot（`.cn` / `.ai`）；如果你需要转发自用中转站，请在脚本顶部 `hosts` 集合中补上对应域名。
2. **确认来源白名单并关闭日志**：
   - 若你直接访问官方在线版 `https://shad0l.github.io/paper-humanizer/`，默认配置已匹配，无需额外修改。
   - 若你使用个人 Fork 或自定义域名访问，请进入该 Worker 的 **Settings → Variables and Secrets**，新增纯文本变量 `ALLOWED_ORIGIN`，值填写你的前端域名（例如 `https://<你的用户名>.github.io`，**注意不要带路径和末尾斜杠**）。
   - 建议在 Cloudflare 控制台保持 Worker 的 Observability / 请求日志处于关闭状态，避免平台侧留存调用日志。
3. **在工作台填写代理地址**：
   - 复制 Cloudflare 分配给你的 Worker 根地址，格式为 `https://your-worker.workers.dev`（**只填根地址，不要在后面拼接 `/v1` 或 `/chat/completions`**）。
   - 打开工作台「设置中心 → 模型网关 → 全局 CORS Proxy URL（可选）」，粘贴该地址并保存即可；后续清空该输入框即可恢复浏览器直连。

> **安全提醒**：代理服务器在转发请求时会经过你的 API Key 与发送的段落正文。**切勿填写网上搜来的、来源不明的公共免费代理地址**，以免密钥泄露或论文内容被第三方记录；务必仅使用你自己部署且可控的代理地址。

---

## 技术栈与核心工作流

### 技术栈

- **前端框架与工程化**：React 19、TypeScript 5.9、Vite 7
- **界面与样式**：Tailwind CSS v4、Radix UI Dialog、Lucide React
- **状态与本地存储**：Zustand、Dexie.js（浏览器 IndexedDB 封装）
- **文档处理与差异对比**：JSZip（`.docx` OOXML 解析与无损回写）、`pdfjs-dist`（PDF 文本层提取）、`diff-match-patch`（字符级 Diff 与修订映射）
- **测试与 CI/CD**：Vitest、ESLint、Prettier、GitHub Actions

### 6 阶段处理流水线

1. **文档解析（Parse）**：本地解析 `.docx` / `.pdf` / `.md` / `.txt` 或粘贴文本生成统一的 `DocumentAST`，记录源段落索引与样式信息，并将 `.docx` 原包单独写入 IndexedDB。
2. **结构识别与锁定（Classify & Lock）**：先通过本地规则划分论文大纲并默认锁定标题、图注、关键词、参考文献及复杂只读域，可选调用结构识别模型批量细化分类，并支持逐段人工修正。
3. **不可变保护区掩码（Mask）**：按优先级提取公式、引用、统计数值、图表编号及专有名词保护词表，替换为有序 `[[TYPE_N]]` 占位符，隔离易损学术事实。
4. **分章节流式改写（Rewrite）**：依据段落所属章节组合预设模板与执行指令，经统一协议网关按设定并发数流式请求模型，提取 `<rewritten>...</rewritten>` 正文并与思考通道分离。
5. **保护校验与字数护栏修复（Validate & Guard）**：还原前强校验所有占位符的存在性、字面值与顺序；剥离占位符后按中英混合口径核对字数偏差，字数超限时自动触发一次靶向扩写或压缩修复并更新三色徽章。
6. **双栏审阅与无损导出（Review & Export）**：在双栏工作台查看逐字 Diff、行内微调、切换历史版本或重跑超限/失败段落；确认采用版本后无损回填为 Word 原格式或 Word 修订版 `.docx`，或导出 Markdown、纯文本、JSON 与独立 HTML 双栏对比报告。

---

## 自定义提示词与贡献指南（Contributing）

欢迎通过 Pull Request 向 [`src/prompts/`](./src/prompts/) 贡献面向特定学科与语体的提示词预设包，例如：

- 计算机科学与工程（算法描述、实验消融分析）
- 临床医学与生物医药（方法学规范与统计结果表述）
- 法学与人文社科（规范分析与文献评述语体）
- 经济与管理学（实证计量回归与稳健性讨论）
- 英文 SCI / SSCI 细分子领域写作模板

### 预设包结构说明

提示词类型契约定义在 [`src/prompts/types.ts`](./src/prompts/types.ts)（`PromptProfile`），内置预设维护在 [`src/prompts/profiles.ts`](./src/prompts/profiles.ts)，工作台 8 类章节适配与模板渲染位于 [`src/prompts/renderer.ts`](./src/prompts/renderer.ts)。新增预设需完整提供：

- 基础元数据：`id`、`name`、`language`（`zh` / `en` / `bilingual`）、`description`
- 默认护栏参数：`defaultTolerancePercent`、`defaultBannedWords`、`sectionIntensities`
- 模板正文：`globalSystemPrompt` 以及 6 类可改写章节的 `sectionPrompts`（`abstract`、`introduction`、`literature_review`、`methodology`、`results_discussion`、`conclusion`；工作台会自动补齐 `参考文献` 与 `其他` 两类章节规则，共 8 类）
- 12 个合法模板变量：`{{section_type}}`、`{{orig_count}}`、`{{min_count}}`、`{{max_count}}`、`{{prev_paragraph}}`、`{{protected_terms}}`、`{{banned_words}}`、`{{text}}`、`{{target}}`、`{{section}}`、`{{instruction}}`、`{{tolerance}}`

所有改写提示词均需保留确定性输出协议：要求模型将最终改写结果严格包裹在单个 `<rewritten>...</rewritten>` 标签内，标签外不输出解释前缀，且不得修改、删除、重复或调换任何 `[[...]]` 保护占位符。

### 提交 PR 规范

1. Fork 本仓库并从 `main` 创建功能分支（如 `feat/prompt-medical-zh`）。
2. 完成修改后，确保本地通过与 CI 一致的全部检查：

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

3. 请勿在提交中包含真实未发表论文、私有 API Key 或受版权保护的文献原文；新增单元测试请使用脱敏合成片段。
4. 在 PR 描述中简要说明适用学科场景、主要禁用词/改写策略设计，以及已验证的模型效果。

---

## 隐私声明、学术规范免责声明与开源协议

### 隐私与数据流向声明

- **本地文档存储**：论文原文、改写历史、源 `.docx` 文件、提示词配置与护栏参数均仅保存在当前浏览器的同源 IndexedDB（`paper-humanizer-db`）中，不会上传至项目作者或任何第三方后端服务器。清除浏览器站点数据会删除本地记录，重要稿件请及时导出备份。
- **API Key 存储机制（本地 / 会话级可选）**：
  - 默认模式：API Key 随设置以明文保存在当前浏览器的本地 IndexedDB 中，方便下次打开继续使用。
  - 会话级模式：在「设置中心 → 模型网关」勾选**「仅本次会话保存 API Key」**后，密钥仅暂存于当前标签页的 `sessionStorage`（关闭标签页即自动清除），不会写入持久化数据库，同时自动清除旧版 `localStorage` 中可能残留的密钥。
- **网络传输边界**：应用仅在你主动点击「获取模型」「测试连接」「智能识别」或发起段落改写/微调时产生网络请求，数据仅在你的浏览器与你指定的模型 API（或你自建的 CORS 代理）之间传输。占位掩码仅保护匹配到的引用、公式、数值、图表编号与保护词表，其余正文仍会发送给所选模型服务商，请预先确认所在机构及服务商的数据政策。
- **同源与公共设备安全提示**：由于纯前端应用无法在无后端条件下向浏览器隐藏密钥，若使用共享域名（如 `*.github.io`）或在公共电脑上操作，强烈建议开启「仅本次会话保存 API Key」，配合低额度的专用子密钥，或 Fork 后部署到独立子域名使用。

### 学术规范免责声明

`Paper Humanizer` 旨在辅助研究者优化学术语言表达、减少机械化模板句式，并在改写过程中提供保护内容校验与逐段审阅能力。本工具**不预测、也不保证**任何第三方查重系统或 AIGC 检测平台的特定结果或分数。作者应对最终稿件的学术真实性、论证准确性、引用合规性与原创性承担全部责任，使用前请严格遵守所在高校、导师团队、目标期刊及学术机构关于辅助写作工具的规范与披露要求。

### 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
