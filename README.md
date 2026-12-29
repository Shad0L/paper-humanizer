# Paper Humanizer

在浏览器里就能直接用的学术论文改写工作台——无需安装软件，论文只保存在你的本地浏览器，不上传第三方服务器；支持保留 Word 原排版并导出带审阅痕迹的修订版，改完可全篇对比确认后再导出。

[![在线体验](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-%E7%AB%8B%E5%8D%B3%E6%89%93%E5%BC%80-2563eb)](https://shad0l.github.io/paper-humanizer/)
[![CI](https://github.com/Shad0L/paper-humanizer/actions/workflows/ci.yml/badge.svg)](https://github.com/Shad0L/paper-humanizer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a)](./LICENSE)
![隐私保护](https://img.shields.io/badge/%E9%9A%90%E7%A7%81%E4%BF%9D%E6%8A%A4-%E4%BB%85%E4%BF%9D%E5%AD%98%E4%BA%8E%E6%9C%AC%E5%9C%B0%E6%B5%8F%E8%A7%88%E5%99%A8-0f172a)

> **立即体验**：[https://shad0l.github.io/paper-humanizer/](https://shad0l.github.io/paper-humanizer/)（打开即用，内置中/英文测试论文，无需 API Key 也能先试跑）

[为什么做这个工具](#为什么做这个工具) · [3 步开始使用](#3-步开始使用) · [推荐模型](#推荐模型) · [核心亮点](#核心亮点) · [常见问题](#常见问题) · [隐私与声明](#隐私声明学术规范免责声明与开源协议) · [开发者专区](#开发者与进阶配置)


## 为什么做这个工具

### 我们反对什么

越来越多高校和评审流程把 **AIGC 检测率** 当作唯一的红线：不看研究问题有没有价值，不看实验与数据是否原创，也不给诚实说明 AI 辅助情况的作者留出空间——只要黑盒检测器的数字超过阈值，哪怕论文完全由你自己构思和完成，甚至只是用 AI 做过语法润色，也可能面临打回、降分或延毕。

这种「唯 AI 率论」的懒政既不科学，也不公平。现有检测工具对规范化学术句式、非母语写作者和正常语言润色存在普遍误报；只盯着一个充满误差的百分比，惩罚的往往不是学术不端，而是认真做研究却被算法误伤的作者。与此同时，焦虑还催生了大量按字收费、强制上传全文、靠胡乱替换近义词把公式和专业术语改得面目全非的商业“降 AI”网站。

`Paper Humanizer` 并不是为了鼓励学术造假而存在。它存在的意义，是在这种不合理的评价机制彻底改变之前，给**真正做了原创研究的作者**提供一个开源、免费、留在本地、且不会破坏学术事实与排版的语言打磨与自救工具。

### 我们鼓励什么

我们希望这个工具被用在**诚实、负责任的学术写作流程**中，并特别鼓励以下做法：

- **坚持原创研究为本**：让研究设计、实验数据、文献梳理与核心论证都出自你自己的思考，只把本工具用来打磨语言表达、消除生硬的模板化句式，或修正被检测器误判的原创段落。
- **主动、透明地披露 AI 使用**：在学校、导师或期刊认可披露机制的前提下，如实说明你在润色、语法检查或句式调整中如何使用过 AI，共同推动以「透明披露 + 原创审核」取代「一刀切唯 AI 率论」的学术环境。
- **逐段人工审阅并留存创作痕迹**：善用本工具的 **「全篇对比」** 与 **「Word 修订版」** 导出功能，逐条核对每一处修改，确保表达忠实于你的原意，并保留初稿与修订记录作为研究和写作过程的凭证。
- **以“更好读”而非“纯刷数字”为目标**：优化的重点应是让逻辑更顺畅、表述更自然，而不是为了压低检测数值牺牲专业术语准确性或逻辑严谨性。

> **立场边界**：本工具反对整篇代写、捏造数据或伪造参考文献等任何形式的学术不端。工具可以帮你把自己的研究写得更自然，但不能替代研究本身。

<a id="快速开始quick-start"></a>

## 3 步开始使用

1. **先用内置测试论文试跑**：打开网页即可在首页点击 **「试用中文测试论文」** / **「试用英文测试论文」**（或在 **「我的文档 → 示例/测试论文」** 随时切换），无需填写 API Key，就能直接体验章节识别、双栏对比、快捷微调和 Word 修订版导出。
2. **导入自己的论文并配置模型**：点击 **「上传文档」** 导入 `.docx`、`.pdf`、`.md`、`.txt` 或直接 **「粘贴文本」**；打开右上角 **「设置中心 → 模型网关」**，选择服务商并填入 API Key，点击 **「获取模型」** 从列表中直接勾选模型即可（公共电脑建议勾选 **「仅本次会话保存 API Key」**）。
3. **逐段改写 → 全篇对比 → 导出成稿**：先点击 **「先试跑 2 段」** 看效果，满意后再点 **「开始全篇」**；改完点击 **「下一步：全篇对比」**，核对全篇字数变化、保护项完整度和双栏/内联修订预览，确认无误后直接导出 **「Word 原格式」** 或 **「Word 修订版」**。
## 推荐模型

应用内无需手敲模型名，填完 API Key 点 **「获取模型」** 即可直接勾选；以下四家均支持**浏览器直接连接（无需配置代理）**。

| 提供商 | 推荐模型（2026 年 12 月参考） | 特点与适用场景 |
| --- | --- | --- |
| **DeepSeek** | `DeepSeek-V4.1-Flash`（`deepseek-flash`）、`DeepSeek V4 Pro` | 中文论文高性价比首选，中文表达自然、成本极低，适合课程论文与学位论文初稿大篇幅改写 |
| **OpenAI** | `gpt-6.2-sol`（主力均衡）、`gpt-6.1-terra`（快速高性价比）、`gpt-6.3-astra`（复杂长难句精修） | 中英文综合均衡、指令遵循稳、字数容差控制精准 |
| **Google (Gemini)** | `gemini-helium`（日常改写主力）、`gemini-4-neon`（高质量学术润色）、`gemini-4-carbon`（深度逻辑推敲）、`gemini-3.5-flash-lite`（轻量结构识别） | 响应快、上下文长，适合长论文快速批量改写 |
| **Anthropic (Claude)** | `Claude Sonnet 5.6`（主力推荐）、`Claude Opus 5.6`（高阶精修）、`Claude Haiku 5.5`（轻量快速） | 英文 SCI 润色质感突出、学术表达自然、去“机器味”效果好 |

**不知道怎么选？**

- 写中文论文、追求省钱 → **DeepSeek**（`deepseek-flash`）；
- 写英文 SCI、追求地道学术表达 → **Anthropic**（`Claude Sonnet 5.6`）或 **OpenAI**（`gpt-6.2-sol`）；
- 论文很长、想快速跑一遍 → **Google**（`gemini-helium`）。
## 核心亮点

1. **保留 Word 原排版，支持导出修订版**：直接导入 `.docx`，改完导出可保留原有字体、样式和公式，也能导出带审阅痕迹的「Word 修订版」，在 Word 里逐条接受或拒绝修改。
2. **引用、公式、数据自动锁定防误改**：自动保护文献编号、数学公式、统计数值、图表编号及自定义专业术语，改写前自动锁定，人工编辑和导出前强制校验不丢不错。
3. **字数精准控制**：支持自定义字数浮动范围（默认 `±5%`，可调 `±3%`–`±15%`），单段超限时自动尝试压缩或扩写，并用绿 / 黄 / 红标签直观提示需要复核的段落。
4. **逐段精修 + 全篇对比复核**：支持双栏差异高亮、点击直接行内修改、4 种快捷微调（打散长句 / 精准压缩 / 精准扩写 / 更自然）以及深浅色主题跟随系统；改完可在「全篇对比」页通读检查、一键恢复任意段落原文后再导出。
5. **完全本地运行，保护论文隐私**：无后端服务器与账号体系，论文、历史版本与设置只保存在当前浏览器本地，只有主动点击改写时才把对应段落发给你自己选的模型服务商。

| 常见困扰 | 直接贴给普通 AI 聊天窗口 | Paper Humanizer |
| --- | --- | --- |
| **排版与修订** | 复制回 Word 丢失字体、样式和公式，改了哪里不好核对 | 保留原 `.docx` 排版，支持直接导出 Word 审阅修订版 |
| **引用与数据** | 容易改乱文献编号、公式符号或统计数值 | 自动锁定引用、公式、数据和术语，导出前逐项核对 |
| **字数控制** | 经常越改越长或漏掉内容，难以贴合原篇幅 | 默认 `±5%` 字数控制，超限自动纠偏并用颜色标出 |
| **审阅效率** | 标题和参考文献容易被误改，难对比多版修改 | 自动跳过标题与参考文献，支持双栏高亮、多版本和全篇对比 |
| **隐私安全** | 需要注册第三方平台账号，对话留存在云端 | 无需登录，文件只存本地浏览器，直连你自己的模型接口 |
## 常见问题

**Q：为什么导出弹窗里「Word 原格式」和「Word 修订版」是灰色的？**  
只有导入 `.docx` 文件或使用内置测试论文时，程序才持有原始 Word 排版文件并支持导出 Word。如果你是通过「粘贴文本」或导入 `.pdf` / `.md` / `.txt` 开始的，可以选择导出「Markdown」「纯文本」或可独立打开的「双栏对比报告（HTML）」。

**Q：扫描版 PDF 为什么导不进来？**  
工具目前只读取 PDF 中可直接选中复制的文字层。如果 PDF 是图片扫描件，请先用 OCR 工具转为 Word（`.docx`）或纯文本后再导入。

**Q：关掉浏览器后改了一半的论文会丢吗？**  
不会。你的文档、已改写内容和历史版本会自动保存在当前浏览器本地，下次打开网页可从首页「继续上次编辑」或「我的文档」接着改。如果刷新或关闭时有批量任务正在跑，重新打开会自动停在暂停状态，不会偷偷继续扣费。但清理浏览器站点数据会一并清空本地记录，重要稿件请及时导出备份。

**Q：在公共电脑或实验室使用安全吗？**  
打开 **「设置中心 → 模型网关」**，勾选 **「仅本次会话保存 API Key」**。开启后，密钥只临时保留在当前网页标签页，关闭标签页即自动清除；离开前也可以在「我的文档」中手动删除已导入的本地论文记录。

**Q：需要自己写复杂的提示词吗？**  
不需要。系统已内置「中文知网/维普 AIGC 深度降率」「英文 SCI / Turnitin 学术自然化」「保守学术润色模式」三套预设，开箱即用。如果想微调风格，提示词里的变量也全部采用中文自然语言（如 `{{原文字数}}`、`{{禁用词表}}`），不懂代码也能点选修改并实时预览效果。
## 隐私声明、学术规范免责声明与开源协议

### 隐私与数据说明

- **本地保存**：论文原文、改写历史、导入的 `.docx` 文件及设置仅保存在你当前使用的浏览器本地，不会上传到项目作者或任何第三方后端服务器。清理浏览器数据会移除本地记录，请及时导出备份。
- **网络发送范围**：仅在你主动点击「获取模型」「测试连接」「智能识别」或发起段落改写/微调时，浏览器才会把对应请求发送给你自己选定的模型服务商。受保护的引用、公式、数值会被占位替换，但其余正文段落仍会发往所选模型服务商，使用前请确认所在机构及模型服务商的数据政策。
- **密钥安全建议**：在公共电脑上使用时，请勾选「仅本次会话保存 API Key」；日常使用也建议为本工具创建独立的低额度 API Key。

### 学术规范免责声明

`Paper Humanizer` 是一款面向研究者的**学术语言表达优化与逐段审阅辅助工具**，旨在帮助作者改进句式自然度、减少模板化表达，并尽量避免改写误伤学术事实。本工具**不预测、也不保证**任何第三方查重系统或 AIGC 检测平台的具体分数或通过率。作者应对最终稿件的学术真实性、引用合规性与原创性承担全部责任，请严格遵守所在高校、导师团队、目标期刊及学术机构关于辅助写作工具的使用与披露规定。

### 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
## 开发者与进阶配置

以下内容面向希望自建部署、配置自定义兼容接口/代理或参与贡献的开发者，普通用户无需阅读。

<details>
<summary><strong>自建部署与本地开发（GitHub Pages / Node.js / pnpm）</strong></summary>

### Fork 并一键部署到自己的 GitHub Pages

1. Fork [`Shad0L/paper-humanizer`](https://github.com/Shad0L/paper-humanizer) 到个人 GitHub 账号。
2. 在仓库进入 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 若仓库名称不是 `paper-humanizer`，请编辑 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) 中的 `VITE_BASE` 环境变量为 `/<你的仓库名>/`（保留首尾斜杠）。
4. 推送代码到 `main` 分支（或在 **Actions** 页面手动触发 `Publish GitHub Pages`），构建完成后即可通过个人 Pages 域名访问。全程无需在 GitHub Secrets 中配置任何模型 API Key。

### 本地克隆与运行

环境要求：Node.js 24+、pnpm（项目锁定 `11.25.0`）。

```bash
git clone [https://github.com/Shad0L/paper-humanizer.git](https://github.com/Shad0L/paper-humanizer.git)
cd paper-humanizer
pnpm install
pnpm dev
```

常用校验与构建命令：

```bash
pnpm typecheck  # TypeScript 静态类型检查
pnpm lint       # ESLint 代码规范检查
pnpm test       # Vitest 单元测试（基于内存文档与模拟响应，无需真实论文或 API Key）
pnpm build      # 执行类型检查并构建生产包至 dist/
pnpm preview    # 本地预览 dist/ 生产构建结果
```

</details>

<details>
<summary><strong>技术栈、处理流程与进阶代理（CORS / 自定义 OpenAI 兼容接口）</strong></summary>

### 技术栈

- **框架与构建**：React 19、TypeScript 5.9、Vite 7
- **界面与样式**：Tailwind CSS v4、Radix UI Dialog、Lucide React
- **状态与本地存储**：Zustand、Dexie.js（IndexedDB `paper-humanizer-db`；会话级密钥模式写入 `sessionStorage`）
- **文档与差异处理**：JSZip（OOXML 解析与无损回写、原生 `<w:ins>` / `<w:del>` 修订生成）、`pdfjs-dist`（PDF 文本层提取）、`diff-match-patch`（字符级 Diff 与修订映射）
- **测试与 CI/CD**：Vitest、ESLint、Prettier、GitHub Actions（更多细节见 [ARCHITECTURE.md](./ARCHITECTURE.md)）

### 6 阶段处理流水线

1. **文档解析（Parse）**：本地解析 `.docx` / `.pdf` / `.md` / `.txt` 构建统一 `DocumentAST`，保留源段落索引与样式信息，并将 `.docx` 原包单独写入 IndexedDB。
2. **结构识别与锁定（Classify & Lock）**：先由本地规则划分大纲并默认锁定标题、图注、关键词、参考文献及复杂只读域，可选调用结构模型批量细化分类，并支持逐段/整章修正。
3. **保护区掩码（Mask）**：按优先级提取公式（LaTeX / Word OMML）、引用、统计数值、图表编号及自定义保护词表，替换为有序 `[[TYPE_N]]` 占位符。
4. **分章节流式改写（Rewrite）**：按章节策略组合预设模板与指令，经统一协议网关并发调度至所选模型（OpenAI Chat Completions / Gemini SSE / Anthropic Messages），提取 `<rewritten>...</rewritten>` 正文并与思考通道物理隔离。
5. **校验与字数护栏修复（Validate & Guard）**：还原前强校验占位符数量、字面与顺序；剥离占位符后按中英混合口径核对字数偏差，超限时自动触发一次靶向扩写或压缩修复。
6. **全篇对比与无损导出（Review & Export）**：在双栏工作台或全篇对比页复核后，无损回填为原格式 `.docx` 或 Word 修订版 `.docx`，或导出 Markdown、纯文本、JSON 与独立 HTML 对照报告。

### 进阶模型网关与自定义接口

除首页推荐的 4 家浏览器直连主力服务商外，设置中心还支持：

- **Custom（OpenAI 兼容接口）**：可接入第三方兼容中转站或本机无密钥推理服务（如 `http://localhost` / `127.0.0.1` 上的 Ollama / vLLM），支持 `/models` 动态拉取或手动输入 Model ID。
- **其他需代理的厂商（如 Grok / Kimi）**：由于官方接口未开放浏览器跨域响应头（CORS），直接从网页访问通常会被浏览器拦截，可按下方步骤部署个人透明代理转发。
- **双模型路由**：默认结构识别复用核心改写模型，取消勾选「复用核心改写模型配置」后可为结构识别单独指定更轻量的模型与推理等级。

### 解决跨域拦截：3 步部署免费 Cloudflare Worker 透明代理

仓库内置极简代理脚本 [`worker/cors-proxy.js`](./worker/cors-proxy.js)：仅对白名单 HTTPS 域名执行 `GET / POST` 透传并保留 SSE 流式响应，**不包含任何存储写入（KV/D1）或日志打印代码**。

1. **创建并部署 Worker**：登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Create Worker** → **Edit code**，粘贴 [`worker/cors-proxy.js`](./worker/cors-proxy.js) 的全部代码并点击 **Deploy**（如需转发自用中转域名，请在脚本顶部 `hosts` 白名单中手动添加对应主机名）。
2. **配置允许来源与关闭日志**：如使用个人 Fork 或自定义域名访问，请在 Worker 的 **Settings → Variables and Secrets** 中新增变量 `ALLOWED_ORIGIN`，值设为你的前端 Origin（例如 `https://<your-username>.github.io`，**不含路径和末尾斜杠**；默认值已匹配 `https://shad0l.github.io`）。同时建议保持 Cloudflare Worker 的 Observability / 请求日志关闭。
3. **在设置中心填入代理地址**：将 `https://<your-worker>.workers.dev` 根地址（不要拼接 `/v1`）粘贴到「设置中心 → 模型网关 → 全局 CORS Proxy URL（可选）」并保存；留空该项即可恢复浏览器直连。

> **安全提醒**：代理服务器在转发时会接触你的 API Key 与请求正文，**切勿填写来源不明的第三方公共代理地址**，务必仅使用你自己部署且可控的代理；同源策略下共享域名（如 `*.github.io`）的其他页面理论上也可访问同源存储，对安全性要求较高时建议部署到独立子域名。

</details>

<details>
<summary><strong>贡献指南与自定义提示词预设结构</strong></summary>

欢迎通过 Pull Request 向 [`src/prompts/`](./src/prompts/) 贡献面向特定学科与语体的提示词预设包（如计算机、临床医学、法学、经管实证、英文 SCI 细分子领域模板等）。

### 预设包结构说明

- 类型定义：[`src/prompts/types.ts`](./src/prompts/types.ts)（`PromptProfile`）
- 内置预设：[`src/prompts/profiles.ts`](./src/prompts/profiles.ts)
- 模板变量与渲染：[`src/prompts/variables.ts`](./src/prompts/variables.ts)、[`src/prompts/renderer.ts`](./src/prompts/renderer.ts)

新增预设需完整提供：

- 基础元数据：`id`、`name`、`language`（`zh` / `en` / `bilingual`）、`description`
- 默认护栏参数：`defaultTolerancePercent`、`defaultBannedWords`、`sectionIntensities`
- 模板正文：`globalSystemPrompt` 与 6 类可改写章节的 `sectionPrompts`（`abstract`、`introduction`、`literature_review`、`methodology`、`results_discussion`、`conclusion`；工作台会自动补齐 `参考文献` 与 `其他` 共 8 类）
- 12 个模板变量（推荐优先使用中文自然语言形态，同时兼容旧版英文键名）：
  - `{{章节类型}}`（`section_type`）、`{{原文字数}}`（`orig_count`）、`{{最少字数}}`（`min_count`）、`{{最多字数}}`（`max_count`）、`{{上一段内容}}`（`prev_paragraph`）、`{{保护词表}}`（`protected_terms`）、`{{禁用词表}}`（`banned_words`）、`{{待改写原文}}`（`text`）、`{{目标字数}}`（`target`）、`{{所属章节}}`（`section`）、`{{微调要求}}`（`instruction`）、`{{字数容差}}`（`tolerance`）

所有改写提示词均须保留确定性输出协议：将改写结果严格包裹在单个 `<rewritten>...</rewritten>` 标签内，标签外不输出解释说明，且不得修改、删除、重复或调换任何 `[[...]]` 保护占位符。

### 提交 PR 规范

1. Fork 仓库并从 `main` 创建特性分支（如 `feat/prompt-medical-zh`）。
2. 提交前在本地执行与 CI 一致的全部校验：

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

3. 请勿在 PR 中提交真实未发表论文、私有 API Key 或受版权保护的全文样本；测试请使用脱敏合成片段。
4. 在 PR 描述中简要说明适用学科、禁用词/改写策略设计及验证过的模型效果。

</details>