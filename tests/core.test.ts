import { expect, it } from 'vitest'
import { count, compare, measure } from '../src/core/length-guard'
import { mask } from '../src/core/mask'
import { parseText } from '../src/core/parser'
import {
  importProfile,
  profiles,
  render,
  QUICK_ACTION_PROMPTS,
  QUICK_TWEAK_INSTRUCTIONS,
  REPAIR_PROMPTS,
  SECOND_PASS_AUDIT_PROMPT,
} from '../src/prompts'
import { report } from '../src/core/exporter'

it('counts mixed scripts, Chinese punctuation, numbers and adjacent placeholders', () => {
  expect(count('中文，Hello world 1234.56！[[CITE_1]]')).toBe(7)
  expect(count('中A[[MATH_2]]B𠀀')).toBe(4)
  expect(count('  [[TERM_1]] \n ')).toBe(0)
  expect(count("state-of-the-art don't 2024")).toBe(3)
})
it('leaves identifier digits intact, including F and other statistical variable names', () => {
  const symbols = 'D4、D6、F1、F2、x2、L2、CO2、v2、D123、x_12、R2、n10'
  expect(mask(symbols).masked).toBe(symbols)
  const original = '包含 n 个旋转与 n 个反射，正方形对应 8 阶群 D4，正六边形对应 12 阶群 D6。'
  const m = mask(original)
  expect(m.masked).toBe(
    '包含 n 个旋转与 n 个反射，正方形对应 [[STAT_1]] 阶群 D4，正六边形对应 [[STAT_2]] 阶群 D6。',
  )
  expect(m.restore(m.masked)).toBe(original)
})
it('leaves algebraic coefficients intact without losing standalone statistics', () => {
  const algebra = '2n 阶二面体群 Dn，3x、2k、12n、2.5x、7_var'
  const source = algebra + '；8、12、1.5e-3、95% CI、8 states、12 samples'
  const m = mask(source)
  expect(m.masked).toBe(
    algebra + '；[[STAT_1]]、[[STAT_2]]、[[STAT_3]]、[[STAT_4]]、[[STAT_5]] states、[[STAT_6]] samples',
  )
  expect(m.entries.map((entry) => entry.value)).toEqual(['8', '12', '1.5e-3', '95% CI', '8', '12'])
  expect(m.restore(m.masked)).toBe(source)
})
it('protects complete statistical expressions, confidence levels, angles and standalone numbers', () => {
  const values = [
    'p < 0.05',
    'R = 0.85',
    'n ≥ 2',
    '95% CI',
    '1.618',
    '137.5°',
    '60°',
    '34',
    '55',
    'F = 4.2',
    'p<.01',
    'χ² = 8.10',
    '1.5e-3',
    '12 ± 0.5',
    '1,234.5',
  ]
  const source = values.join('，')
  const m = mask(source)
  expect(m.entries.map(({ type, value }) => [type, value])).toEqual(values.map((v) => ['STAT', v]))
  expect(m.restore(m.masked)).toBe(source)
})
it('checks exact limits before rounding', () => {
  expect(compare(100, 105).excess).toBe(false)
  expect(compare(99, 104).excess).toBe(true)
  expect(compare(100, 97, 1).excess).toBe(false)
  expect(compare(100, 116, 20).excess).toBe(false)
  expect(compare(100, 128, 28).excess).toBe(false)
  expect(compare(100, 65, 35).excess).toBe(false)
  expect(compare(100, 136, 50).excess).toBe(true)
  expect(measure('本文[1]', '研究[1]', [], 5).before).toBe(2)
})
it('round-trips citations, statistics, math, literal terms and Word anchors', () => {
  const s =
    '见图 2-1 与表3。C++ 和 AI 模型[1, 3–5] (Smith, 2023) 的 $x^2$ 及 \\(y\\)，p < 0.05，95.6% [[OMML_1]]。'
  const m = mask(s, ['AI', 'C++', 'AI 模型'])
  expect(m.entries.map((e) => e.value)).toEqual([
    '图 2-1',
    '表3',
    'C++',
    'AI 模型',
    '[1, 3–5]',
    '(Smith, 2023)',
    '$x^2$',
    '\\(y\\)',
    'p < 0.05',
    '95.6%',
    '[[OMML_1]]',
  ])
  expect(m.restore(m.masked)).toBe(s)
  expect(m.restore(m.masked.replace('见', '参见'))).toBe('参' + s)
})
it('restores reordered tokens by identity and preserves the multiplicity of repeated values', () => {
  const m = mask('甲组10%，乙组20%，AI[1]与AI[1]。', ['AI'])
  const reordered = '乙组[[STAT_2]]，甲组[[STAT_1]]，[[TERM_5]][[CITE_4]]与[[TERM_3]][[CITE_6]]。'
  expect(m.restore(reordered)).toBe('乙组20%，甲组10%，AI[1]与AI[1]。')
  expect(() => m.validate('乙组20%，甲组10%，AI[1]。')).toThrow()
  expect(() => m.restore(reordered.replace('TERM_5', 'TERM_3'))).toThrow()
  expect(() => m.restore(reordered.replace('甲组', '甲组新增30%与'))).toThrow()
})
it('keeps only Word nodes in relative order when moving other tokens across them', () => {
  const m = mask('甲组10%[[OMML_1]]，乙组20%[[OBJECT_2]]。')
  const result = '乙组20%[[OMML_1]]，甲组10%[[OBJECT_2]]。'
  expect(m.restore('乙组[[STAT_3]][[NODE_2]]，甲组[[STAT_1]][[NODE_4]]。')).toBe(result)
  expect(() => m.validate(result)).not.toThrow()
  expect(() => m.restore('乙组[[STAT_3]][[NODE_4]]，甲组[[STAT_1]][[NODE_2]]。')).toThrow(/NODE.*顺序/)
  expect(() => m.validate('乙组20%[[OBJECT_2]]，甲组10%[[OMML_1]]。')).toThrow(/NODE.*顺序/)
  // Identical marker values still have distinct token identities.
  expect(() => mask('[[x]]与[[x]]').restore('[[NODE_2]]与[[NODE_1]]')).toThrow(/NODE.*顺序/)
})
it('blocks newly leading nodes and sentence-initial node subjects only on model output', () => {
  const m = mask('群的不变量[[OBJECT_1]]。')
  for (const output of [
    '  [[NODE_1]]群的不变量。',
    '群的性质。[[NODE_1]] 给出的说法',
    '研究结果；  [[NODE_1]]指出',
    '前文：[[NODE_1]] Noted this.',
  ])
    expect(() => m.restore(output)).toThrow(/误作主语/)
  expect(m.restore('保留不变量[[NODE_1]]。')).toBe('保留不变量[[OBJECT_1]]。')
  expect(m.restore('作者[[NODE_1]]指出。')).toBe('作者[[OBJECT_1]]指出。')
  const leading = mask('  [[OMML_1]]是一个公式。')
  expect(leading.restore('[[NODE_1]]为公式。')).toBe('[[OMML_1]]为公式。')
})
it('allows all five movable token types to change position around fixed anchors', () => {
  const m = mask('图2与AI[[OMML_1]]见[3]，得分80%，公式$x$。', ['AI'])
  const result = '公式$x$，得分80%见[3]，[[OMML_1]]AI与图2。'
  expect(
    m.restore('公式[[MATH_6]]，得分[[STAT_5]]见[[CITE_4]]，[[NODE_3]][[TERM_2]]与[[FIG_1]]。'),
  ).toBe(result)
  expect(() => m.validate(result)).not.toThrow()
})
it('states the Word ordering exception in rewrite, repair, tweak and audit prompts', () => {
  const templates = [
    ...profiles.flatMap((profile) => [profile.global, ...Object.values(profile.sections)]),
    ...Object.values(QUICK_TWEAK_INSTRUCTIONS),
    ...Object.values(QUICK_ACTION_PROMPTS).map((action) => action.promptTemplate),
    ...Object.values(REPAIR_PROMPTS),
    SECOND_PASS_AUDIT_PROMPT,
  ]
  for (const template of templates) {
    expect(template).toContain('[[NODE_*]]')
    expect(template).toMatch(/原有先后顺序|original relative order/)
  }
})
it('rejects dropped, changed, repeated and malformed placeholders and fabricated data', () => {
  const m = mask('研究[1]和[2]')
  expect(m.restore('[[CITE_2]][[CITE_1]]')).toBe('[2][1]')
  for (const s of [
    '研究',
    '[[CITE_1]][[CITE_1]]',
    '[[CITE_2]][[STAT_1]]',
    m.masked + '[[NEW_3]]',
    m.masked + '123',
    m.masked + '[[bad',
    ']]' + m.masked,
    m.masked + '[[ ]]',
  ])
    expect(() => m.restore(s)).toThrow()
  expect(() => m.validate('研究[1]和[3]')).toThrow()
  expect(() => m.validate('研究[1]和[2]，[[')).toThrow()
})
it('handles Markdown heading and multi-line equation as one block, protects references', () => {
  const doc = parseText('# 方法\n采用\n$$\nx^2\n$$\n## 参考文献\n[1] Smith', 'md')
  expect(doc.blocks).toHaveLength(5)
  expect(doc.blocks[1].section).toBe('methodology')
  expect(mask(doc.blocks[2].original).masked).toBe('[[MATH_1]]')
  expect(doc.blocks[4].locked).toBe(true)
})
it('validates profile and never expands pasted variables twice', () => {
  expect(() => importProfile('{}')).toThrow()
  const p = importProfile(JSON.stringify(profiles[0]))
  expect(
    render(p, {
      instruction: '改写',
      target: '2',
      section: '结果与讨论',
      tolerance: '5',
      text: '{{target}}',
    }),
  ).toContain('{{target}}')
})
it('escapes document text and titles in standalone HTML', () => {
  const html = report(parseText('<script>', 'txt', '<img>'))
  expect(html).not.toMatch(/<script>|<img>/)
  expect(html).toContain('&lt;script&gt;')
})
