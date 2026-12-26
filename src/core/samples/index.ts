import JSZip from 'jszip'
import { parseDocx } from '../parser'
import { path as WORD_DOC_PATH, W } from '../parser/word'
import { resolveRouteConfig } from '../llm/reasoning'
import { mask } from '../mask'
import type { Block, DocumentAST, Section, Strategy, Settings } from '../types'

export type SampleLang = 'zh' | 'en'
export type RunAction = 'trial2' | 'single' | 'tweak' | 'structure' | 'full'

export const SAMPLE_DOC_IDS: Record<SampleLang, string> = {
  zh: 'sample:zh',
  en: 'sample:en',
}

export function isSampleDocId(id: string): boolean {
  return id === SAMPLE_DOC_IDS.zh || id === SAMPLE_DOC_IDS.en
}

export function sampleLangFromId(id: string): SampleLang | null {
  if (id === SAMPLE_DOC_IDS.zh) return 'zh'
  if (id === SAMPLE_DOC_IDS.en) return 'en'
  return null
}

interface SampleParagraphSpec {
  heading?: number
  section: Section
  text: string
  math?: string
  tail?: string
  mockRewrite?: string
  mockTweaks?: Partial<Record<string, string>>
  mockThought?: string
}

interface SampleSpec {
  id: string
  lang: SampleLang
  name: string
  profileIndex: number
  paragraphs: SampleParagraphSpec[]
}

const SAMPLE_SPECS: Record<SampleLang, SampleSpec> = {
  zh: {
    id: SAMPLE_DOC_IDS.zh,
    lang: 'zh',
    name: '生成式人工智能对大学生自主学习能力的影响.docx',
    profileIndex: 0,
    paragraphs: [
      {
        heading: 1,
        section: '其他',
        text: '生成式人工智能对大学生自主学习能力的影响研究',
      },
      {
        heading: 2,
        section: '摘要',
        text: '摘要',
      },
      {
        section: '摘要',
        text: '随着生成式人工智能技术的快速发展，大语言模型在高等教育场景中的应用日益广泛[1]。本文旨在以在校本科生为研究对象，探讨生成式人工智能使用频率对大学生自主学习能力的影响机制。基于多所高校回收的 n = 386 份有效问卷，研究结果表明，工具使用频率显著提升了学生的自主学习水平（r = 0.48，p < 0.05），且学习动机在二者之间发挥着至关重要的部分中介作用，为高校推进智能教学改革奠定了坚实基础。',
        mockRewrite:
          '大语言模型正迅速嵌入高校课程检索、笔记整理与习题辅导等日常学习环节[1]，但其如何影响本科生自主学习能力仍有待实证检验。本研究依据多所高校本科生有效问卷（n = 386），系统考察了生成式人工智能使用频率与自主学习水平之间的路径关系。测算结果显示，二者存在稳定正相关（r = 0.48，p < 0.05），学习动机在其中承担了部分中介角色，这一结果为高校界定智能学习工具的使用边界提供了经验证据。',
        mockTweaks: {
          打散长句:
            '大语言模型已广泛进入高校日常学习场景[1]。然而，这类工具究竟如何影响大学生的自主学习能力，目前仍缺乏清晰的路径检验。本研究面向多所高校本科生开展问卷调查，共回收有效样本 n = 386 份。分析发现，生成式人工智能的使用频率与学生自主学习水平呈明显正相关（r = 0.48，p < 0.05）。其中，学习动机发挥了稳定的部分中介作用。该结论有助于高校更有针对性地制定智能学习工具的课堂引导方案。',
          精准压缩:
            '针对大语言模型广泛融入高校学习的现状[1]，本研究基于多所高校本科生有效问卷（n = 386）检验了生成式人工智能使用频率对自主学习能力的影响路径。结果显示，工具使用频率与自主学习水平呈正相关（r = 0.48，p < 0.05），学习动机在其中起部分中介作用，可为高校制定智能学习工具的引导规范提供直接依据。',
          精准扩写:
            '以大语言模型为代表的生成式人工智能工具已逐步渗透至高校日常学习全流程[1]，但其高频使用究竟是强化了自我调节能力，还是诱发了工具依赖，学界尚未达成一致。本研究以多所高校在校本科生为调研对象，依托 n = 386 份有效问卷检验了工具使用频率影响自主学习能力的内在路径。实证结果显示，使用频率与自主学习表现之间存在显著正相关（r = 0.48，p < 0.05），且学习动机在二者之间承担了稳定的部分中介传导功能，为高校分层分类推进智能辅助教学提供了直接的经验证据。',
          更自然:
            '大语言模型进入高校课堂后，本科生查资料、理笔记与求解习题的习惯发生了明显变化[1]。围绕这一现实，本文依据多所高校回收的 n = 386 份有效问卷，考察了生成式人工智能使用频率如何作用于大学生自主学习能力。数据显示，合理使用频率越高，学生的自主学习表现越突出（r = 0.48，p < 0.05），学习动机则在中间起到了关键的桥梁作用。这一发现能为高校出台智能学习工具的实践指引提供参考。',
        },
        mockThought:
          '1. 去除“随着……快速发展”“本文旨在”“至关重要”“奠定了坚实基础”等高频 AI 模板表达。\n2. 打破四段式流水账结构，由具体研究缺口直接过渡到样本、路径结果与实践指向。\n3. 严格按原序保留 [1]、n = 386、r = 0.48、p < 0.05 全部保护区占位符并锚定字数容差。',
      },
      {
        heading: 2,
        section: '引言',
        text: '1 引言',
      },
      {
        section: '引言',
        text: '在高等教育数字化转型不断推进的背景下，以大语言模型为代表的生成式人工智能迅速融入大学生的日常检索、写作与复习过程[1, 2]。值得注意的是，既有研究多聚焦于学业成绩或短期任务效率，而对学生目标规划、策略调控与自我评估等深层能力关注不足：一方面缺乏对学习动机传导路径的量化检验，另一方面也未充分区分辅助启发性使用与被动代写依赖的边界。因此，系统剖析生成式人工智能如何作用于大学生自主学习能力具有重要的理论与实践意义。',
        mockRewrite:
          '以大语言模型为代表的生成式人工智能正快速进入大学生的资料检索、课程写作与考前复盘环节[1, 2]，改变着高校日常学习节奏。梳理既有讨论可以发现，现有文献大多围绕期末分数或单次作业耗时展开，却较少追问工具介入后学生在目标规划、策略调控与自我监控上的深层变化。已有研究既缺少对学习动机传导路径的量化拆解，也未能划清启发式追问与被动代写依赖之间的行为界线。厘清这两层作用机制，是高校理性评估智能工具教育价值的关键前提。',
        mockTweaks: {
          打散长句:
            '以大语言模型为代表的生成式人工智能已迅速进入大学生的资料检索、课程写作与考前复习日常[1, 2]。不过，现有实证研究大多只聚焦学业成绩和单次任务效率。工具介入后，学生如何自主设定目标、动态调整策略并开展自我评估，学界仍缺乏足够深入的讨论。已有成果既缺少对学习动机传导路径的量化检验，也未清晰划定启发式辅助与被动代写依赖的行为边界。从内在机制层面回答这一问题，是高校落实智能教学引导的关键前提。',
          精准压缩:
            '大语言模型正迅速融入大学生的日常检索、写作与复习流程[1, 2]。现有实证工作多偏重学业成绩或单次任务效率，对目标规划、策略调控与自我评估等深层能力关注不足，既缺少学习动机中介路径的量化检验，也未厘清启发式辅助与被动代写依赖的边界。剖析其作用机制具有迫切的现实需要。',
          精准扩写:
            '近几年来，以大语言模型为代表的生成式人工智能工具迅速进入本科生的文献检索、课程写作与阶段性复盘流程[1, 2]，深刻改变了高校学习的常规交互形态。梳理既有实证文献可以发现，多数研究将观测重心放在期末考试成绩或单次任务完成速度等显性指标上，却较少深入考察学习者在目标规划、策略调控与自我反思等元认知层面的真实变化：学习动机变量的传导强度尚缺量化检验，启发式提问与机械代写依赖的行为边界也未得到清晰剥离。因此，有必要结合大样本问卷数据系统检验其内在影响机制，为高校教学管理提供扎实依据。',
          更自然:
            '以大语言模型为代表的生成式人工智能，如今已成为大学生查资料、写作业和做考前复习的常用帮手[1, 2]。不过，学界眼下关注得更多的是分数起伏和任务耗时，很少真正去拆解工具介入后学生在目标规划、策略调整与自我评估上的深层变化。学习动机到底在中间传导了多少效应，启发式提问和偷懒式代写又该如何划清界线，既有实证文献都还没给出扎实回答。把这两层机制理清楚，高校的教学引导才不至于流于空谈。',
        },
        mockThought:
          '1. 清理“在……不断推进的背景下”“值得注意的是”“一方面……另一方面……”“具有重要的理论与实践意义”等 AI 常见起承转合套话。\n2. 用长短交替句重构研究缺口，直接切入“成绩导向 vs 深层调控”的矛盾。\n3. 原样保留多文献引用 [1, 2]。',
      },
      {
        heading: 2,
        section: '方法',
        text: '2 研究方法',
      },
      {
        section: '方法',
        text: '如 图 1 所示，本研究采用横断面问卷调查设计，首先对四所高校的在校本科生施测（有效样本 n = 386），其次在结构方程模型中设定中介路径系数 ',
        math: 'β',
        tail: ' 以刻画学习动机的间接效应，最后通过 Bootstrap 重复抽样（5,000 次）完成了对中介效应置信区间的系统检验。',
        mockRewrite:
          '研究设计与检验流程见 图 1。调研采用横断面问卷法，面向四所高校本科生采集数据并回收有效样本（n = 386）；建模阶段借助结构方程模型估计路径系数 [[OMML_1]] 以度量学习动机的间接传导效应，并采用 5,000 次 Bootstrap 重复抽样计算中介效应的置信区间。',
        mockTweaks: {
          打散长句:
            '本研究的调查与检验流程见 图 1。团队采用横断面问卷法面向四所高校本科生施测，共回收有效样本 n = 386 份。数据分析依托结构方程模型展开，以路径系数 [[OMML_1]] 表征学习动机的间接传导效应。最后利用 5,000 次 Bootstrap 重复抽样估算中介区间的置信边界。',
          精准压缩:
            '流程如 图 1 所示：本研究以四所高校本科生为对象开展横断面问卷调查（有效样本 n = 386），在结构方程模型中估计动机中介系数 [[OMML_1]]，并用 5,000 次 Bootstrap 抽样检验置信区间。',
          精准扩写:
            '本研究的整体调查与建模流程汇总于 图 1。样本采集采用横断面问卷设计，在剔除无效作答记录后从四所高校本科生中共回收有效样本 n = 386 份；随后在结构方程模型框架下引入中介路径系数 [[OMML_1]] 刻画学习动机的间接效应，并执行 5,000 次 Bootstrap 重复抽样检验置信区间的稳健性。',
          更自然:
            '图 1 概括了本研究的调查与验证步骤。我们面向四所高校本科生开展横断面问卷施测，剔除无效记录后保留样本 n = 386 份；在模型构建中，以结构方程模型的路径系数 [[OMML_1]] 刻画学习动机的间接传导，并借助 5,000 次 Bootstrap 重复抽样验证中介区间的稳健性。',
        },
        mockThought:
          '1. 去除机械的“首先……其次……最后……”连环步骤词与“完成了对……的系统检验”名物化结构。\n2. 保真保留横断面设计、结构方程模型与 Bootstrap 检验口径。\n3. 严格按原序保留 图 1、n = 386、行内公式 [[OMML_1]] 与 5,000。',
      },
      {
        heading: 2,
        section: '结果与讨论',
        text: '3 结果与讨论',
      },
      {
        section: '结果与讨论',
        text: '由 表 1 可以看出，生成式人工智能的合理使用频率与大学生自主学习能力呈显著正相关（r = 0.48，p < 0.05），其中学习动机承担了 34.6% 的部分中介效应。此外，亚组分析进一步证明了高自我调节倾向学生更能借助即时反馈修正认知偏差[3]，而单纯复制生成答案的群体并未在元认知监控维度获得收益。',
        mockRewrite:
          '相关与中介检验汇总于 表 1：生成式人工智能的合理使用频率越高，本科生自主学习得分越高（r = 0.48，p < 0.05），学习动机解释了总效应的 34.6%。亚组对比同时表明，高自我调节倾向学生更善于利用即时反馈修正理解偏差[3]；相反，直接复制模型答案的群体在元认知监控维度未见增益。',
        mockTweaks: {
          打散长句:
            '表 1 给出了相关性与中介检验的主要数值。生成式人工智能的合理使用频率与自主学习能力呈正相关（r = 0.48，p < 0.05）。其中，学习动机贡献了 34.6% 的中介效应。分组结果还表明，高自我调节学生能借即时反馈及时纠偏[3]。仅靠复制答案完成任务的学生，则在元认知监控上没有明显提升。',
          精准压缩:
            '表 1 显示，合理使用频率与本科生自主学习能力呈正相关（r = 0.48，p < 0.05），学习动机占总中介效应的 34.6%。亚组分析表明，高自我调节学生更善于借即时反馈修正偏差[3]，而单纯复制答案者未见元认知监控增益。',
          精准扩写:
            '表 1 报告了核心变量间的相关系数与路径分解结果：合理使用生成式人工智能的频率与大学生自主学习能力之间存在正向关联（r = 0.48，p < 0.05），且学习动机的间接路径占整体效应的 34.6%。分层比较显示，高自我调节学习者能将即时反馈转化为纠偏线索[3]；反观直接照搬答案的群体，其在元认知监控上并未获得提升。',
          更自然:
            '从 表 1 的实证数据来看，学生合理使用生成式人工智能越频繁，其自主学习表现就越稳健（r = 0.48，p < 0.05），学习动机在其中分担了 34.6% 的传导份额。分群体考察后差异更直观：高自律学生会把即时反馈当作排查知识盲区的线索[3]，而只顾照抄生成答案者在元认知监控上并无起色。',
        },
        mockThought:
          '1. 去掉“由表可以看出”“此外”“进一步证明了”的僵硬报告腔。\n2. 突出“高自我调节 vs 直接复制”的亚组反差，避免绝对化因果措辞。\n3. 严格原序保留 表 1、r = 0.48、p < 0.05、34.6% 与 [3]。',
      },
      {
        heading: 2,
        section: '结论',
        text: '4 结论',
      },
      {
        section: '结论',
        text: '综上所述，本研究不仅实证揭示了生成式人工智能对大学生自主学习能力的积极促进效应，而且阐明了学习动机在其中的关键传导机制，为高校制定分级分类的智能学习引导规范提供了新的思路。当然，受限于横断面调查设计，未来研究仍需结合多学期纵向追踪数据，进一步检验长期交互习惯对学生独立思考能力的动态影响。',
        mockRewrite:
          '实证检验表明，合理使用生成式人工智能能够增强大学生的自主学习能力，且这一正向作用在很大程度上经由学习动机传递。高校管理不宜简单禁用工具，而应通过任务分级引导学生转向启发式交互。由于横断面数据难以确立因果次序，后续研究宜结合多学期纵向追踪，观测长期使用对独立思考能力的动态影响。',
        mockTweaks: {
          打散长句:
            '本研究证实，合理使用生成式人工智能有助于提升大学生自主学习能力。这一效应在很大程度上通过学习动机发生传导。高校管理应避免简单禁用，转而按任务类型建立分层使用规范。由于当前采用横断面调查，因果方向仍需谨慎解读。后续工作可依托多学期追踪数据，检验长期交互对独立思考能力的演变影响。',
          精准压缩:
            '研究表明，合理使用生成式人工智能可通过激发学习动机促进大学生自主学习，提示高校应实行分级分类引导而非简单禁用。受限于横断面数据难以确认因果方向，后续需结合多学期纵向追踪检验长期使用对独立思考能力的动态影响。',
          精准扩写:
            '结合路径与亚组证据可以确认，生成式人工智能是在合理调用前提下通过激发学习动机来增强大学生自主学习能力的。这一边界提示高校应建立与课程目标相匹配的分级引导规范，鼓励过程性追问而限制直接代写。同时受限于横断面调查设计，尚无法完全排除逆向因果，未来宜引入多学期纵向追踪数据检验长期交互对独立思考能力的动态影响。',
          更自然:
            '整体来看，生成式人工智能确实能带动大学生的自主学习能力提升，但前提是合理使用，且相当一部分成效靠学习动机传递。高校与其一禁了之，不如围绕课程任务明确引导边界，促使学生转向启发式交互。当然，横断面问卷难以钉死因果先后，后续结合多学期追踪观测，对长期独立思考能力变化的判断会更有把握。',
        },
        mockThought:
          '1. 彻底删除“综上所述”“本研究不仅……而且……”“提供了新的思路”等结论八股。\n2. 将空泛的展望收束为横断面设计的具体因果边界与多学期追踪建议。\n3. 保持字数与原文相近，不新增虚构数据。',
      },
      {
        heading: 2,
        section: '参考文献',
        text: '参考文献',
      },
      {
        section: '参考文献',
        text: '[1] 王明华, 陈思远. 生成式人工智能赋能高等教育教学转型的路径探析[J]. 高等教育研究, 2025, 46(2): 78-86.',
      },
      {
        section: '参考文献',
        text: '[2] 李晓彤, 周志强. 大学生在线学习自我调节机制与动机中介效应研究[J]. 电化教育研究, 2024, 45(9): 102-109.',
      },
      {
        section: '参考文献',
        text: '[3] Zimmerman B J. Self-regulated learning and academic achievement: Theoretical perspectives[M]. New York: Routledge, 2023.',
      },
    ],
  },
  en: {
    id: SAMPLE_DOC_IDS.en,
    lang: 'en',
    name: 'Adaptive-AI-Feedback-SRL-Sample.docx',
    profileIndex: 1,
    paragraphs: [
      {
        heading: 1,
        section: '其他',
        text: 'Adaptive AI Feedback and Self-Regulated Learning in Undergraduate Programming Courses',
      },
      {
        heading: 2,
        section: '摘要',
        text: 'Abstract',
      },
      {
        section: '摘要',
        text: 'In recent years, generative AI tutors have played a pivotal role in reshaping undergraduate programming education (Chen & Patel, 2025). Furthermore, this study aims to delve into the multifaceted tapestry of adaptive AI feedback and how it facilitates self-regulated learning among novice coders. Empirical results from n = 248 students demonstrate an 18.4% gain in debugging autonomy (p < 0.01), thereby underscoring the transformative potential of scaffolded AI hints.',
        mockRewrite:
          'Generative AI tutors are now widespread across introductory undergraduate programming courses (Chen & Patel, 2025), yet whether adaptive hints truly cultivate independent problem-solving habits remains uncertain. Drawing on semester-long classroom records from n = 248 novice coders, we examine how tiered AI feedback shapes self-regulated study routines. Learners given scaffolded guidance achieved an 18.4% gain in debugging autonomy (p < 0.01) over peers with unrestricted code completion.',
        mockTweaks: {
          打散长句:
            'Generative AI tutors now appear across most introductory undergraduate programming classrooms (Chen & Patel, 2025). Yet instructors still lack clear empirical evidence on whether adaptive hints cultivate independent debugging habits among novices. We analyzed semester classroom records from n = 248 novice coders to evaluate tiered AI feedback. Learners receiving scaffolded hints achieved an 18.4% gain in debugging autonomy (p < 0.01) over peers given unrestricted code completion.',
          精准压缩:
            'Generative AI tutors are now common in introductory programming labs (Chen & Patel, 2025), yet their impact on learner independence remains debated. Classroom data from n = 248 undergraduates show tiered AI feedback raised debugging autonomy by 18.4% (p < 0.01), outperforming unrestricted code completion.',
          精准扩写:
            'Generative AI tutors have become standard fixtures in introductory undergraduate programming laboratories (Chen & Patel, 2025), raising practical questions about whether automated hints cultivate independent regulation or encourage shortcut reliance. Using longitudinal classroom records from n = 248 novice programmers, we evaluate how adaptive, tiered AI feedback alters self-regulated study routines. Quantitative comparisons show an 18.4% improvement in independent debugging autonomy (p < 0.01), confirming that paced guidance supports skill transfer better than unrestricted code generation.',
          更自然:
            'Generative AI tutors have quickly become part of introductory programming instruction (Chen & Patel, 2025), but instructors still debate whether automated hints strengthen or weaken independent coding skills. Analyzing course records from n = 248 novice students, we tested how tiered AI feedback relates to self-regulated learning. Learners guided by scaffolded hints achieved an 18.4% gain in debugging autonomy (p < 0.01) over peers with unconstrained code generation.',
        },
        mockThought:
          '1. Removed high-frequency AI clichés ("In recent years", "pivotal role", "Furthermore", "delve into", "multifaceted tapestry", "thereby underscoring", "transformative").\n2. Replaced nominalized padding with concrete active verbs and varied sentence cadence.\n3. Preserved (Chen & Patel, 2025), n = 248, 18.4%, and p < 0.01 verbatim in exact original order.',
      },
      {
        heading: 2,
        section: '引言',
        text: '1 Introduction',
      },
      {
        section: '引言',
        text: 'In the context of rapidly expanding computer science enrollments, delivering timely formative feedback during introductory coding labs has become paramount (Chen & Patel, 2025). However, existing automated hint engines still suffer from two limitations: first, static error messages fail to address conceptual misconceptions; second, unrestricted code generation encourages passive copy-pasting rather than reflective debugging (Miller et al., 2024). Consequently, designing adaptive guidance that sustains metacognitive engagement is of great significance.',
        mockRewrite:
          'Surging undergraduate computer science enrollments have made timely formative feedback difficult to sustain during introductory coding labs (Chen & Patel, 2025). Automated hint tools help scale instructional support, yet existing designs fall short at both ends: static error messages rarely resolve conceptual misconceptions, while unrestricted code generation invites passive copy-pasting over reflective debugging (Miller et al., 2024). Building adaptive guidance that sustains active diagnosis remains an unresolved challenge.',
        mockTweaks: {
          打散长句:
            'Surging computer science enrollments continue to strain formative feedback capacity in introductory coding labs (Chen & Patel, 2025). Automated hint engines offer partial relief, yet two practical shortcomings persist across deployments. Rigid error templates seldom diagnose deeper conceptual misconceptions. Meanwhile, unrestricted code generation encourages passive copy-pasting rather than reflective debugging (Miller et al., 2024). Designing adaptive guidance that keeps novices engaged in diagnosis remains an open problem.',
          精准压缩:
            'Growing computer science enrollments make timely formative feedback scarce in introductory coding labs (Chen & Patel, 2025). Current hint engines either emit static error messages that miss conceptual gaps or generate full solutions that encourage passive copy-pasting over debugging (Miller et al., 2024), leaving adaptive scaffolding unresolved.',
          精准扩写:
            'Rapid growth in undergraduate computer science enrollments has placed heavy pressure on instructors trying to provide timely formative feedback during introductory programming labs (Chen & Patel, 2025). Although automated hint engines promise scalable support, existing deployments struggle with a clear trade-off: static diagnostic messages seldom diagnose deeper conceptual misconceptions, whereas unconstrained code generation encourages novices to copy working snippets rather than debug reflectively (Miller et al., 2024). Designing adaptive hint policies that preserve active metacognitive monitoring therefore warrants empirical study.',
          更自然:
            'Rising computer science enrollments have made timely feedback during introductory coding labs increasingly difficult to maintain (Chen & Patel, 2025). Automated hint engines help scale support, yet existing designs run into an awkward split: rigid error messages rarely unpack conceptual misunderstandings, while unrestricted code completion nudges novices toward passive copy-pasting over reflective debugging (Miller et al., 2024). Finding an adaptive middle ground that keeps learners thinking critically is still an open challenge.',
        },
        mockThought:
          '1. Cut "In the context of", "paramount", formulaic "first..., second...", and "Consequently ... is of great significance".\n2. Foregrounded the concrete pedagogical trade-off between rigid templates and unrestricted code completion.\n3. Preserved both APA citations (Chen & Patel, 2025) and (Miller et al., 2024) in exact order.',
      },
      {
        heading: 2,
        section: '方法',
        text: '2 Methodology',
      },
      {
        section: '方法',
        text: 'As illustrated in Fig. 1, we conducted a semester-long quasi-experiment across n = 248 undergraduates: students first submitted buggy solutions to the lab portal, subsequently received tiered hints calibrated by a difficulty weight ',
        math: 'λ',
        tail: ', and finally completed weekly reflection logs scored on a standardized rubric.',
        mockRewrite:
          'Fig. 1 outlines our semester-long quasi-experiment involving n = 248 undergraduate programming students. Whenever learners uploaded failing code solutions to the lab portal, the tutor returned tiered hints calibrated by a task difficulty weight [[OMML_1]], followed by weekly reflection logs scored on a standardized rubric.',
        mockTweaks: {
          打散长句:
            'Fig. 1 depicts our one-term quasi-experiment with n = 248 undergraduates. Students submitted failing code drafts to the course portal. The tutor then delivered tiered hints governed by a difficulty weight [[OMML_1]]. At each week’s end, learners logged debugging reflections scored on a common rubric.',
          精准压缩:
            'In a term-long quasi-experiment with n = 248 undergraduates (Fig. 1), learners submitted failing code, received tiered hints scaled by difficulty weight [[OMML_1]], and logged weekly rubric-scored reflections.',
          精准扩写:
            'Fig. 1 details the experimental workflow executed across a full semester with n = 248 undergraduate programming students. Whenever participants submitted non-passing code to the online lab portal, the feedback engine issued progressively structured hints calibrated by a difficulty weight [[OMML_1]], and learners logged debugging decisions in weekly reflection forms evaluated on a standardized rubric.',
          更自然:
            'As mapped in Fig. 1, we ran a semester-long quasi-experiment with n = 248 undergraduate coders. After submitting failing solutions to the lab portal, students received tiered hints calibrated by a difficulty weight [[OMML_1]] and completed weekly reflection logs graded on a standardized rubric.',
        },
        mockThought:
          '1. Stripped mechanical sequence adverbs ("first ... subsequently ... finally") while preserving exact experimental order.\n2. Preserved Fig. 1, n = 248, and inline OMML symbol [[OMML_1]] verbatim in original sequence.',
      },
      {
        heading: 2,
        section: '结果与讨论',
        text: '3 Results and Discussion',
      },
      {
        section: '结果与讨论',
        text: 'As can be seen in Table 1, students receiving scaffolded hints improved debugging autonomy by 18.4% (t = 4.35, p < 0.01) relative to the unrestricted-completion control group. Moreover, log analysis underscores the pivotal contribution of metacognitive prompts in reducing repeated syntax mistakes (Zimmerman, 2023), whereas novices who skipped reflection steps showed negligible transfer on closed-book exams.',
        mockRewrite:
          'Relative to peers using unrestricted code completion (Table 1), learners guided by scaffolded hints raised debugging autonomy by 18.4% (t = 4.35, p < 0.01). Interaction logs trace much of this gain to brief metacognitive prompts that curtailed repeated syntax errors (Zimmerman, 2023); by contrast, students who bypassed reflection steps showed minimal transfer on closed-book assessments.',
        mockTweaks: {
          打散长句:
            'Table 1 summarizes the main group comparison across the semester. Students given scaffolded hints outperformed the unrestricted-completion controls by 18.4% in debugging autonomy (t = 4.35, p < 0.01). Trace logs show that brief metacognitive prompts sharply reduced recurring syntax errors (Zimmerman, 2023). Novices who skipped reflection steps, however, showed minimal transfer on closed-book exams.',
          精准压缩:
            'Compared with the unrestricted-completion control group (Table 1), scaffolded hints raised debugging autonomy by 18.4% (t = 4.35, p < 0.01). Logs indicate that metacognitive prompts curbed repeated syntax mistakes (Zimmerman, 2023), while skipping reflection yielded little closed-book exam transfer.',
          精准扩写:
            'Across all graded lab checkpoints (Table 1), students assigned to the scaffolded-hint interface improved independent debugging autonomy by 18.4% compared with the unrestricted-completion control cohort (t = 4.35, p < 0.01). Fine-grained interaction logs further show that brief metacognitive prompts helped learners diagnose and eliminate recurring syntax errors (Zimmerman, 2023), whereas novices who routinely bypassed the reflection stage demonstrated negligible skill transfer during closed-book examinations.',
          更自然:
            'Compared with the unrestricted-completion control group (Table 1), undergraduate learners using scaffolded hints increased debugging autonomy by 18.4% (t = 4.35, p < 0.01). Classroom interaction logs reveal a clear pattern: brief metacognitive prompts sharply reduced recurring syntax mistakes (Zimmerman, 2023), while novices who brushed past reflection steps rarely carried gains into closed-book exams.',
        },
        mockThought:
          '1. Replaced "As can be seen in", "Moreover", "underscores", and "pivotal" with evidence-led academic prose.\n2. Preserved Table 1, 18.4%, t = 4.35, p < 0.01, and (Zimmerman, 2023) in exact original order.',
      },
      {
        heading: 2,
        section: '结论',
        text: '4 Conclusion',
      },
      {
        section: '结论',
        text: 'In conclusion, this study has comprehensively examined how scaffolded AI feedback fosters self-regulated programming habits without inducing solution dependency. Our findings not only clarify the cognitive conditions under which automated hints remain effective, but also pave the way for balanced instructional policies. Future work will extend this evaluation across upper-division software engineering courses to assess long-term retention.',
        mockRewrite:
          'Scaffolded AI feedback strengthens self-regulated programming habits only when hints trigger active error diagnosis instead of handing over finished code. Pairing tiered hints with short reflection checks offers introductory CS courses a practical alternative to blanket bans. Because this evaluation spanned a single introductory term, testing durable retention in upper-division software engineering courses remains an important next step.',
        mockTweaks: {
          打散长句:
            'Scaffolded AI feedback builds self-regulated coding habits without creating solution dependency. The decisive condition is prompting active error diagnosis before revealing fixes. Introductory courses can pair tiered hints with brief reflection checks as practical policy. Because this evaluation spanned a single introductory term, long-term transfer remains untested. Upper-division software engineering courses offer a natural setting for follow-up evaluation.',
          精准压缩:
            'Scaffolded AI hints support self-regulated programming only when they prompt active diagnosis rather than supplying full code, giving introductory CS labs a workable policy alternative to bans. Testing long-term retention across upper-division software engineering courses remains a key next step.',
          精准扩写:
            'Taken together, these classroom findings indicate that adaptive AI feedback promotes self-regulated programming habits when hint delivery requires active hypothesis testing instead of passive code copying. Rather than banning AI assistants outright, introductory computing programs can pair tiered hint pacing with lightweight reflection checks to protect skill acquisition. Because the present quasi-experiment spanned a single introductory semester, longitudinal evaluations in upper-division software engineering courses are needed to verify durable retention.',
          更自然:
            'Our classroom evidence shows that AI tutors help novice coders build self-regulated habits when hints push them toward diagnosis instead of ready-made code. Pairing tiered hints with brief reflection checks offers introductory CS classes a practical middle ground over bans. Because this study spanned one introductory term, testing whether gains persist in upper-division software engineering courses is our next step.',
        },
        mockThought:
          '1. Eliminated "In conclusion", "comprehensively", "fosters", "not only ... but also", and "pave the way for".\n2. Grounded the takeaway and scope limitation directly in the one-semester introductory lab design.',
      },
      {
        heading: 2,
        section: '参考文献',
        text: 'References',
      },
      {
        section: '参考文献',
        text: 'Chen, L., & Patel, R. (2025). Automated tutoring and formative feedback in large undergraduate programming courses. ACM Transactions on Computing Education, 25(1), 1-24.',
      },
      {
        section: '参考文献',
        text: 'Miller, S., Brooks, D., & Tan, H. (2024). Code completion tools and novice debugging behaviors in introductory CS1 labs. Computers & Education, 214, 105012.',
      },
      {
        section: '参考文献',
        text: 'Zimmerman, B. J. (2023). Self-regulated learning and academic achievement: Theoretical perspectives (3rd ed.). Routledge.',
      },
    ],
  },
}

const escapeXml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

const DOC_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:rPr><w:b/><w:sz w:val="26"/></w:rPr>
  </w:style>
</w:styles>`

function buildDocumentXml(spec: SampleSpec): string {
  const body = spec.paragraphs
    .map((p) => {
      const pPr = p.heading
        ? `<w:pPr><w:pStyle w:val="Heading${p.heading}"/></w:pPr>`
        : '<w:pPr><w:spacing w:line="360" w:lineRule="auto"/></w:pPr>'
      const leadRun = `<w:r><w:t xml:space="preserve">${escapeXml(p.text)}</w:t></w:r>`
      const mathPart = p.math
        ? `<m:oMath><m:r><m:t>${escapeXml(p.math)}</m:t></m:r></m:oMath>`
        : ''
      const tailPart = p.tail
        ? `<w:r><w:t xml:space="preserve">${escapeXml(p.tail)}</w:t></w:r>`
        : ''
      return `<w:p>${pPr}${leadRun}${mathPart}${tailPart}</w:p>`
    })
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>${body}<w:sectPr/></w:body></w:document>`
}

export async function buildSampleDocx(lang: SampleLang): Promise<ArrayBuffer> {
  const spec = SAMPLE_SPECS[lang]
  const zip = new JSZip()
  zip.file('[Content_Types].xml', CONTENT_TYPES_XML)
  zip.file('_rels/.rels', ROOT_RELS_XML)
  zip.file('word/_rels/document.xml.rels', DOC_RELS_XML)
  zip.file('word/styles.xml', STYLES_XML)
  zip.file(WORD_DOC_PATH, buildDocumentXml(spec))
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })
}

export async function buildSamplePaper(
  lang: SampleLang,
): Promise<{ doc: DocumentAST; data: ArrayBuffer; profileIndex: number }> {
  const spec = SAMPLE_SPECS[lang]
  const data = await buildSampleDocx(lang)
  const parsed = await parseDocx(data, spec.name)
  const doc: DocumentAST = {
    ...parsed,
    id: spec.id,
  }
  return { doc, data, profileIndex: spec.profileIndex }
}

export function hasConfiguredRoute(
  settings: Pick<Settings, 'routes' | 'reuseRewriteForStructure'>,
  role: 'structure' | 'rewrite',
): boolean {
  const c = resolveRouteConfig(settings, role)
  return Boolean(c.baseUrl.trim() && c.model.trim() && (c.apiKey.trim() || c.provider === 'Custom'))
}

export function shouldUseMockMode(
  docId: string,
  settings: Pick<Settings, 'routes' | 'reuseRewriteForStructure'>,
  action: RunAction,
): boolean {
  if (!isSampleDocId(docId)) return false
  if (action === 'full') return false
  const role = action === 'structure' ? 'structure' : 'rewrite'
  return !hasConfiguredRoute(settings, role)
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) {
    signal.throwIfAborted()
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })
}

function buildFallbackMockRewrite(original: string, lang: SampleLang, instruction: string): string {
  const masked = mask(original)
  const suffix =
    lang === 'en'
      ? ` (Mock preview: ${instruction})`
      : `（模拟预览：${instruction}）`
  const base = masked.masked.replace(/([。.])$/, '')
  const end = masked.masked.match(/([。.])$/)?.[1] ?? ''
  return masked.restore(base + suffix + end)
}

export async function mockRewrite(
  docId: string,
  block: Block,
  instruction: string,
  settings: Settings,
  signal: AbortSignal,
  onProgress: (size: number) => void,
  delayMs = 24,
): Promise<{ text: string; thought: string }> {
  const lang = sampleLangFromId(docId) ?? 'zh'
  const spec = SAMPLE_SPECS[lang]
  const index = Number(block.blockId.slice(1))
  const para = Number.isInteger(index) ? spec.paragraphs[index] : undefined

  let candidate =
    para?.mockTweaks?.[instruction] ??
    para?.mockRewrite ??
    buildFallbackMockRewrite(block.original, lang, instruction)

  // Validate against user's current protected terms; fall back cleanly if user added custom terms
  try {
    mask(block.original, settings.terms).validate(candidate)
  } catch {
    candidate = para?.mockRewrite ?? block.original
    try {
      mask(block.original, settings.terms).validate(candidate)
    } catch {
      candidate = block.original
    }
  }

  const thoughtBase =
    para?.mockThought ??
    (lang === 'en'
      ? 'Local mock simulation: restructured sentence cadence while keeping all protected tokens intact.'
      : '本地模拟演示：调整句式节奏并保持所有保护占位符完整无损。')
  const thought =
    instruction !== '改写' ? `【模拟微调：${instruction}】\n${thoughtBase}` : thoughtBase

  const chunkSize = Math.max(8, Math.ceil(candidate.length / 8))
  let sent = 0
  while (sent < candidate.length) {
    signal.throwIfAborted()
    await sleep(delayMs, signal)
    sent = Math.min(candidate.length, sent + chunkSize)
    onProgress(sent)
  }

  return { text: candidate, thought }
}

export async function mockClassify(
  blocks: Block[],
  signal: AbortSignal,
  delayMs = 120,
): Promise<Map<string, Strategy>> {
  await sleep(delayMs, signal)
  const out = new Map<string, Strategy>()
  for (const b of blocks) out.set(b.blockId, b.section)
  return out
}
