import { expect, it } from 'vitest'
import { count, compare, measure } from '../src/core/length-guard'
import { mask } from '../src/core/mask'
import { parseText } from '../src/core/parser'
import { importProfile, profiles, render } from '../src/prompts'
import { report } from '../src/core/exporter'
import { demo } from '../src/store/demo'
import { chosen } from '../src/core/types'

it('counts mixed scripts, Chinese punctuation, numbers and adjacent placeholders', () => {
  expect(count('中文，Hello world 1234.56！[[CITE_1]]')).toBe(7)
  expect(count('中A[[MATH_2]]B𠀀')).toBe(4)
  expect(count('  [[TERM_1]] \n ')).toBe(0)
  expect(count("state-of-the-art don't 2024")).toBe(3)
})
it('checks exact limits before rounding', () => {
  expect(compare(100, 105).excess).toBe(false)
  expect(compare(99, 104).excess).toBe(true)
  expect(compare(100, 97, 1).excess).toBe(false)
  expect(compare(100, 116, 20).excess).toBe(true)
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
it('rejects dropped, changed, repeated and reordered placeholders and fabricated data', () => {
  const m = mask('研究[1]和[2]')
  for (const s of [
    '研究',
    '[[CITE_1]][[CITE_1]]',
    '[[CITE_2]][[CITE_1]]',
    m.masked + '[[NEW_3]]',
    m.masked + '123',
    m.masked + '[[bad',
  ])
    expect(() => m.restore(s)).toThrow()
  expect(() => m.validate('研究[1]和[3]')).toThrow()
})
it('handles Markdown heading and multi-line equation as one block, protects references', () => {
  const doc = parseText('# 方法\n采用\n$$\nx^2\n$$\n## 参考文献\n[1] Smith', 'md')
  expect(doc.blocks).toHaveLength(5)
  expect(doc.blocks[1].section).toBe('方法')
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
it('demo edits respect protection invariants', () => {
  for (const b of demo().blocks) mask(b.original).validate(chosen(b))
})
