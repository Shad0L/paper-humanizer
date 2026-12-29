# Paper Humanizer

在浏览器里就能直接用的学术论文改写工作台——无需安装软件，论文只保存在你的本地浏览器，不上传第三方服务器；支持保留 Word 原排版并导出带审阅痕迹的修订版，改完可全篇对比确认后再导出。

[](https://shad0l.github.io/paper-humanizer/)
[](https://github.com/Shad0L/paper-humanizer/actions/workflows/ci.yml)
[License: MIT](https://www.google.com/search?q=.%2FLICENSE)


> **立即体验**：[https://shad0l.github.io/paper-humanizer/](https://shad0l.github.io/paper-humanizer/)（打开即用，内置中/英文测试论文，无需 API Key 也能先试跑）

[为什么做这个工具](#为什么做这个工具) · [3 步开始使用](#3-步开始使用) · [推荐模型](#推荐模型) · [核心亮点](#核心亮点) · [常见问题](#常见问题) · [隐私与声明](#隐私声明学术规范免责声明与开源协议) · [开发者专区](#开发者与进阶配置)

&lt;!-- TODO: 在此补充工作台对比界面截图 --&gt;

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

&lt;a id=&quot;快速开始quick-start&quot;&gt;&lt;/a&gt;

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
5. **本地保存与模型调用**。文档、版本与设置保存在当前浏览器。配置模型和 API Key 后，导入时默认发送一次文档骨架，可在「设置中心 → 模型网关 → 结构识别模型」关闭。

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

- 论文原文、改写历史、导入的 `.docx` 文件及设置保存在当前浏览器，清理浏览器数据会移除本地记录，请及时导出备份。
- 结构识别模型配置完整并有 API Key 时，每次导入新文档默认向所选模型发送一次段落序号、排版线索和每段前 50 字预览。短段可能完整出现在预览里，封面可能包含个人信息。可在导入前关闭「设置中心 → 模型网关 → 结构识别模型 → 导入后自动智能识别」。重开本地文档不会自动发送。
- 手动「智能识别」发送相同的骨架。「获取模型」「测试连接」及改写、微调也会向配置的服务商发出请求。改写时会发送相关段落和上下文，使用前请确认所在机构及模型服务商的数据政策。
- **密钥安全建议**：在公共电脑上使用时，请勾选「仅本次会话保存 API Key」；日常使用也建议为本工具创建独立的低额度 API Key。

### 学术规范免责声明

`Paper Humanizer` 是一款面向原创研究者的**学术语言表达优化与逐段审阅辅助工具**，旨在帮助作者改进句式自然度、减少模板化表达，并尽量避免改写误伤学术事实。本工具**不预测、也不保证**任何第三方查重系统或 AIGC 检测平台的具体分数或通过率。我们鼓励诚实研究与透明的 AI 使用披露，反对任何形式的代写与学术造假；作者应对最终稿件的学术真实性、引用合规性与原创性承担全部责任，并遵守所在机构及目标期刊的相关规范。

### 开源协议

本项目基于 [MIT License](https://www.google.com/search?q=.%2FLICENSE) 开源。

## 开发者与进阶配置

以下内容面向希望自建部署、配置自定义兼容接口/代理或参与贡献的开发者，普通用户无需阅读。

&lt;details&gt;
&lt;summary&gt;&lt;strong&gt;自建部署与本地开发（GitHub Pages / Node.js / pnpm）&lt;/strong&gt;&lt;/summary&gt;

### Fork 并一键部署到自己的 GitHub Pages

1. Fork [`Shad0L/paper-humanizer`](https://github.com/Shad0L/paper-humanizer) 到个人 GitHub 账号。
2. 在仓库进入 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 若仓库名称不是 `paper-humanizer`，请编辑 [.github/workflows/deploy-pages.yml](https://www.google.com/search?q=.%2F.github%2Fworkflows%2Fdeploy-pages.yml) 中的 `VITE_BASE` 环境变量为 `/<你的仓库名>/`（保留首尾斜杠）。
4. 推送代码到 `main` 分支（或在 **Actions** 页面手动触发 `Publish GitHub Pages`），构建完成后即可通过个人 Pages 域名访问。全程无需在 GitHub Secrets 中配置任何模型 API Key。

### 本地克隆与运行

环境要求：Node.js 24+、pnpm（项目锁定 `11.25.0`）。

```bash
git clone https://github.com/Shad0L/paper-humanizer.git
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

&lt;/details&gt;

&lt;details&gt;
&lt;summary&gt;&lt;strong&gt;技术栈、处理流程与进阶代理（CORS / 自定义 OpenAI 兼容接口）&lt;/strong&gt;&lt;/summary&gt;

### 技术栈

- **框架与构建**：React 19、TypeScript 5.9、Vite 7
- **界面与样式**：Tailwind CSS v4、Radix UI Dialog、Lucide React
- **状态与本地存储**：Zustand、Dexie.js（IndexedDB `paper-humanizer-db`；会话级密钥模式写入 `sessionStorage`）
- **文档与差异处理**：JSZip（OOXML 解析与无损回写、原生 `<w:ins>` / `<w:del>` 修订生成）、`pdfjs-dist`（PDF 文本层提取）、`diff-match-patch`（字符级 Diff 与修订映射）
- **测试与 CI/CD**：Vitest、ESLint、Prettier、GitHub Actions（更多细节见 [ARCHITECTURE.md](https://www.google.com/search?q=.%2FARCHITECTURE.md)）

### 6 阶段处理流水线

1. **文档解析（Parse）**：本地解析 `.docx` / `.pdf` / `.md` / `.txt` 构建统一 `DocumentAST`，保留源段落索引与样式信息，并将 `.docx` 原包单独写入 IndexedDB。
2. **结构识别与锁定（Classify & Lock）**。本地解析器按样式、字号、加粗、对齐、段前距和编号识别标题。大纲按原文层级排列。章节徽章可修改本章及子章未锁定段落的改写策略，锁图标切换正文锁定。段落卡片可设为一级或二级标题，也可取消标题。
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

仓库内置极简代理脚本 [worker/cors-proxy.js](https://www.google.com/search?q=.%2Fworker%2Fcors-proxy.js)：仅对白名单 HTTPS 域名执行 `GET / POST` 透传并保留 SSE 流式响应，**不包含任何存储写入（KV/D1）或日志打印代码**。

1. **创建并部署 Worker**：登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Create Worker** → **Edit code**，粘贴 [worker/cors-proxy.js](https://www.google.com/search?q=.%2Fworker%2Fcors-proxy.js) 的全部代码并点击 **Deploy**（如需转发自用中转域名，请在脚本顶部 `hosts` 白名单中手动添加对应主机名）。
2. **配置允许来源与关闭日志**：如使用个人 Fork 或自定义域名访问，请在 Worker 的 **Settings → Variables and Secrets** 中新增变量 `ALLOWED_ORIGIN`，值设为你的前端 Origin（例如 `https://<your-username>.github.io`，**不含路径和末尾斜杠**；默认值已匹配 `https://shad0l.github.io`）。同时建议保持 Cloudflare Worker 的 Observability / 请求日志关闭。
3. **在设置中心填入代理地址**：将 `https://<your-worker>.workers.dev` 根地址（不要拼接 `/v1`）粘贴到「设置中心 → 模型网关 → 全局 CORS Proxy URL（可选）」并保存；留空该项即可恢复浏览器直连。

> **安全提醒**：代理服务器在转发时会接触你的 API Key 与请求正文，**切勿填写来源不明的第三方公共代理地址**，务必仅使用你自己部署且可控的代理；同源策略下共享域名（如 `*.github.io`）的其他页面理论上也可访问同源存储，对安全性要求较高时建议部署到独立子域名。

&lt;/details&gt;

&lt;details&gt;
&lt;summary&gt;&lt;strong&gt;贡献指南与自定义提示词预设结构&lt;/strong&gt;&lt;/summary&gt;

欢迎通过 Pull Request 向 [src/prompts/](https://www.google.com/search?q=.%2Fsrc%2Fprompts%2F) 贡献面向特定学科与语体的提示词预设包（如计算机、临床医学、法学、经管实证、英文 SCI 细分子领域模板等）。

### 预设包结构说明

- 类型定义：[src/prompts/types.ts](https://www.google.com/search?q=.%2Fsrc%2Fprompts%2Ftypes.ts)（`PromptProfile`）
- 内置预设：[src/prompts/profiles.ts](https://www.google.com/search?q=.%2Fsrc%2Fprompts%2Fprofiles.ts)
- 模板变量与渲染：[src/prompts/variables.ts](https://www.google.com/search?q=.%2Fsrc%2Fprompts%2Fvariables.ts)、[src/prompts/renderer.ts](https://www.google.com/search?q=.%2Fsrc%2Fprompts%2Frenderer.ts)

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

&lt;/details&gt;
