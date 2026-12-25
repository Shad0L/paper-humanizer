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

| 对比维度 | 普通整段粘贴给对话工具（如 ChatGPT） | Paper Humanizer |
| --- | --- | --- |
| **格式保留** | 复制回 Word 后丢失字体、样式、公式与修订痕迹，需人工重新排版 | 纯前端读写 OOXML，无损回填原 `.docx` 样式，并支持导出带 `<w:ins>` / `<w:del>` 的 Word 原生修订稿 |
| **字数控制** | 模型容易随意扩写或缩减，难以稳定贴合原段落篇幅 | 剥离占位符后按中英混合口径精准计数，默认 `±5%` 容差（可配 `±3%`–`±15%`），越界自动触发靶向扩写/压缩修复，并以三色徽章实时反馈 |
| **引用与事实保护** | 容易误改文内引用编号、LaTeX/OMML 公式、统计值或专业术语 | 自动掩码保护引用、公式、数值、图表编号及自定义专有名词；还原前强校验数量、字面与顺序，异常结果直接拦截 |
| **章节与审阅体验** | 缺乏结构感知，标题与参考文献易被误改，难以逐段对比多版本 | 自动识别论文 6 类核心章节并跳过非正文块，按章节匹配轻/中/重改写策略；双栏 Diff 对比并按段保留历史版本 |
| **数据隐私** | 依赖第三方对话平台账号与云端历史记录 | 100% Local-First（BYOK），无后端与账号体系；文档、进度与密钥仅存本地浏览器，直连所选 API 或自建透明代理 |

---

## 核心功能特性

- **100% 本地优先与零隐私泄露（Local-First / BYOK）**：纯静态前端应用，无后端服务器与云端文档库。论文原文、改写进度、源 `.docx` 文件与 API Key 均仅保存在当前浏览器的本地存储（IndexedDB / 本地存储）中，所有推理请求由浏览器直连所选模型 API 或用户自建透明代理。
- **论文结构感知与分章节策略**：支持导入 `.docx`、`.pdf`（文本层）、`.md`、`.txt` 或直接粘贴正文。本地规则先完成结构划分，可选调用轻量结构模型批量细化识别；自动区分摘要、引言、文献综述、研究方法、实验结果与讨论、结论，默认锁定并跳过标题、图注/表注、关键词、参考文献与致谢，按章节匹配不同改写强度。
- **不可变保护区掩码（Protected Spans Masking）**：改写前自动识别并掩码文内引用（`[[CITE_*]]`）、数学公式（LaTeX / Word OMML，`[[MATH_*]]` / `[[NODE_*]]`）、统计数值（`[[STAT_*]]`）、图表编号（`[[FIG_*]]`）及用户自定义专有名词（`[[TERM_*]]`）。模型输出还原前强制校验占位符完整性与原始顺序，防止模型篡改学术事实。
- **严格字数护栏（Length Guard）**：剥离占位符后按中英文混合口径精确统计（中文汉字与中文标点逐字计数，英文与数字按词组计数），支持自定义字数容差（默认 `±5%`，范围 `±3%`–`±15%`）。单段输出超出容差时自动追加一次靶向扩写或压缩修复请求，并在双栏工作台以绿（容差内）/ 黄（≤ 2 倍容差）/ 红（> 2 倍容差）三色徽章实时呈现偏差。
- **无损 `.docx` 回填与 Word 修订模式导出**：纯前端操作 Word XML，按源段落精确回写并沿用原文档样式与其余部件；支持导出保留原格式的 `.docx` 以及包含原生 `<w:ins>` / `<w:del>` 标记的 Word 修订模式文档（Track Changes）。同时支持导出 Markdown、TXT、JSON（完整原文与多版本）及可独立打开的 HTML 双栏差异对照报告。
- **6 大模型一键预设 + 统一推理等级与双模型路由**：内置 OpenAI、Google Gemini、Anthropic Claude、DeepSeek、Grok (xAI)、Kimi (Moonshot) 及自定义 OpenAI 兼容端点；支持将 `关闭 / 低 / 中 / 高` 四个推理等级统一映射为各厂商原生参数，并支持**双模型路由**（结构识别模型与核心改写模型独立配置，兼顾成本与质量）。
- **可扩展提示词预设包**：内置「中文知网/维普 AIGC 深度降率」「英文 SCI / Turnitin 学术自然化」「保守学术润色模式」三套预设，支持在界面内按章节可视化编辑禁用词与系统提示词，并支持标准 JSON 格式导入与导出。

---

## 支持的大模型与浏览器直连（CORS）说明

在「设置中心」选择预设后，可覆盖默认的 Base URL（需包含版本前缀，如 `/v1`）、Model ID 与推理等级，并先通过「测试连接」验证通路。

| 厂商预设 | 默认 Base URL | 浏览器直连（CORS） | 推理等级映射（关闭 / 低 / 中 / 高） | 配置要点 |
| --- | --- | --- | --- | --- |
| **OpenAI** | `https://api.openai.com/v1` | 支持直连 | `reasoning_effort`（`low` / `medium` / `high`） | 关闭推理时使用采样参数；支持标准 OpenAI Chat Completions 协议 |
| **Google Gemini** | `https://generativelanguage.googleapis.com/v1beta` | 支持直连 | Gemini 2.5：`thinkingConfig.thinkingBudget`；Gemini 3：`thinkingConfig.thinkingLevel` | 使用原生 SSE 流式接口与 `x-goog-api-key` 请求头 |
| **Anthropic Claude** | `https://api.anthropic.com/v1` | 支持直连 | `thinking.budget_tokens`（Claude 4.7+ 自动映射 `adaptive` + `output_config.effort`） | 客户端自动附带 `anthropic-dangerous-direct-browser-access: true` |
| **DeepSeek** | `https://api.deepseek.com` | 支持直连 | `deepseek-chat` / `deepseek-reasoner` 自动切换；其余模型映射 `thinking` + `reasoning_effort` | 独立思考内容仅在当前会话抽屉展示，不污染正文 |
| **Grok (xAI)** | `https://api.x.ai/v1` | 受 CORS 限制，建议走代理 | `-fast-(non-)reasoning` 自动切换变体；其余模型映射 `reasoning_effort` | 浏览器直连通常被跨域拦截，推荐配合下方 Cloudflare Worker |
| **Kimi (Moonshot)** | `https://api.moonshot.cn/v1` | 受 CORS 限制，建议走代理 | `kimi-k2.*` 映射 `thinking.type`；其余模型映射 `reasoning_effort` | 官方域名（`.cn` / `.ai`）通常需经自托管 CORS 代理转发 |
| **Custom（OpenAI 兼容）** | 用户自定义 | 取决于服务端配置 | `reasoning_effort`（`low` / `medium` / `high`） | 支持 Ollama / vLLM 等本机无密钥服务（`http://localhost` / `127.0.0.1`）或第三方中转站 |

### 解决跨域拦截：3 步部署免费 Cloudflare Worker 透明代理

当使用 **Grok**、**Kimi** 或未开放 CORS 响应头的第三方 OpenAI 兼容中转站时，可将仓库内置的 [`worker/cors-proxy.js`](./worker/cors-proxy.js) 部署到个人 Cloudflare Workers 免费额度中。该脚本仅执行白名单域名 HTTPS `POST` 透传、保留 SSE 流式响应，**不包含任何存储写入（KV/D1）或日志打印代码**：

1. **创建并部署 Worker**：登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，进入 **Workers & Pages → Create → Create Worker**，将 [`worker/cors-proxy.js`](./worker/cors-proxy.js) 的完整内容替换默认代码并点击 **Deploy**。
   - 默认白名单已内置 OpenAI、Anthropic、Gemini、DeepSeek、xAI、Moonshot（`.cn` / `.ai`）；如需转发自定义中转域名，请在脚本顶部的 `hosts` 集合中手动添加对应主机名。
2. **配置允许来源与关闭平台日志**：
   - 如通过个人 Fork 或自定义域名访问页面，请在 Worker 的 **Settings → Variables and Secrets** 中新增变量 `ALLOWED_ORIGIN`，值设为你的前端 Origin（例如 `https://<your-username>.github.io`，**不含路径和末尾斜杠**；默认值已匹配 `https://shad0l.github.io`）。
   - 建议在 Cloudflare 控制台保持 Worker 的 Observability / 请求日志处于关闭状态，确保零请求日志留存。
3. **在工作台填入代理地址**：复制部署后的 `https://<your-worker>.workers.dev` 地址，填入「设置中心 → 全局 CORS Proxy URL」并保存。留空该字段即可恢复浏览器直连。

---

## 快速开始（Quick Start）

### 方式 A：在线直接体验（无需安装）

首次打开工作台时，点击「上传文档」或将 DOCX、PDF、Markdown、TXT 文件拖入导入区，也可以点击「粘贴文本」直接输入正文。再次打开时，工作台会恢复上次使用的文档。点击「本地文档」可打开此浏览器中保存的其他文档。

- **在线地址**：[https://shad0l.github.io/paper-humanizer/](https://shad0l.github.io/paper-humanizer/)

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
3. **不可变保护区掩码（Mask）**：按优先级提取公式、引用、统计数值、图表编号及自定义术语，替换为有序 `[[TYPE_N]]` 占位符，隔离易损学术事实。
4. **分章节流式改写（Rewrite）**：依据段落所属章节组合预设模板与上文语境，经统一协议网关按设定的并发度流式请求模型，提取 `<rewritten>...</rewritten>` 正文并与思考通道分离。
5. **保护校验与字数护栏修复（Validate & Guard）**：还原前强校验所有占位符的存在性、字面值与顺序；剥离占位符后按中英混合口径核对字数偏差，超限时自动触发一次靶向扩写或压缩修复并更新三色徽章。
6. **双栏审阅与无损导出（Review & Export）**：在双栏工作台查看逐字 Diff、切换历史版本或局部微调；确认采用稿后无损回填为原格式 `.docx` 或 Word 修订模式 `.docx`，或导出 Markdown、TXT、JSON 与独立 HTML 对照报告。

---

## 自定义提示词与贡献指南（Contributing）

欢迎通过 Pull Request 向 [`src/prompts/`](./src/prompts/) 贡献面向特定学科与语体的提示词预设包，例如：

- 计算机科学与工程（算法描述、实验消融分析）
- 临床医学与生物医药（方法学规范与统计结果表述）
- 法学与人文社科（规范分析与文献评述语体）
- 经济与管理学（实证计量回归与稳健性讨论）
- 英文 SCI / SSCI 细分子领域写作模板

### 预设包结构说明

提示词类型契约定义在 [`src/prompts/types.ts`](./src/prompts/types.ts)（`PromptProfile`），内置预设维护在 [`src/prompts/profiles.ts`](./src/prompts/profiles.ts)。新增预设需完整提供：

- 基础元数据：`id`、`name`、`language`（`zh` / `en` / `bilingual`）、`description`
- 默认护栏参数：`defaultTolerancePercent`、`defaultBannedWords`、`sectionIntensities`
- 模板正文：`globalSystemPrompt` 以及 6 类章节对应的 `sectionPrompts`（`abstract`、`introduction`、`literature_review`、`methodology`、`results_discussion`、`conclusion`）
- 可用模板变量：`{{section_type}}`、`{{orig_count}}`、`{{min_count}}`、`{{max_count}}`、`{{prev_paragraph}}`、`{{protected_terms}}`、`{{banned_words}}`

所有改写提示词均需保留确定性输出协议：要求模型将最终改写结果严格包裹在单个 `<rewritten>...</rewritten>` 标签内，且不得修改、删除或调换任何 `[[...]]` 保护占位符。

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

- **本地存储**：文档内容、改写历史、源 `.docx` 文件、提示词配置及 API Key 均仅存储在当前浏览器的同源 IndexedDB（`paper-humanizer-db`）中，不上传至任何项目作者服务器。清除浏览器站点数据将删除全部本地记录，请及时导出备份。
- **网络传输**：应用仅在你主动点击「测试连接」「智能识别」或「改写」时发起网络请求，数据仅在你的浏览器与你指定的模型 API 端点（或你自行部署的 CORS 代理）之间传输。掩码仅保护匹配到的特定片段，其余正文仍会发送给所选模型服务商，请预先核对所在机构及服务商的数据使用政策。
- **同源安全提示**：由于纯前端应用无法在无后端条件下隐藏浏览器端密钥，部署在共享域名（如 `*.github.io`）时同源下其他页面理论上可访问该域名本地存储。建议配合受限额度的专用 API Key，或部署到独立子域名使用。

### 学术规范免责声明

`Paper Humanizer` 旨在辅助研究者优化学术语言表达、减少机械化模板句式，并在改写过程中提供保护区校验与逐段审阅能力。本工具**不预测、也不保证**任何第三方查重系统或 AIGC 检测平台的特定结果或分数。作者应对最终稿件的学术真实性、论证准确性、引用合规性与原创性承担全部责任，使用前请严格遵守所在高校、导师团队、目标期刊及学术机构关于辅助写作工具的规范与披露要求。

### 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
