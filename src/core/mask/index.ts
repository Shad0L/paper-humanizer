const marker = /\[\[[^[\]\r\n]+\]\]/g
const orphan = /\[\[|\]\]/
const leadingNode = /^\s*\[\[NODE_\d+\]\]/
const nodeAsSubject =
  /[。！？；：]\s*\[\[NODE_\d+\]\]\s*(?:指出|认为|提出|给出|表明|说明|强调|证明|显示|(?:wrote|argued|showed|noted|stated)\b)/i

export class NodeSubjectError extends Error {
  constructor() {
    super('脚注/对象占位符误作主语。请将 [[NODE_*]] 按原序附在对应词句末尾，不要移至段首或用作主语。')
  }
}

function signature(entries: { type: string; value: string }[]) {
  return JSON.stringify(entries.map(({ type, value }) => JSON.stringify([type, value])).sort())
}
const rules: [string, RegExp][] = [
  ['NODE', marker],
  [
    'MATH',
    /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+\$|\\begin\{(equation\*?|align\*?|math|displaymath)\}[\s\S]*?\\end\{\1\}/g,
  ],
  [
    'CITE',
    /(?:\[|［|【)\s*\d+(?:\s*[,，;；\-–—、]\s*\d+)*\s*(?:\]|］|】)|[（(][^()（）\n]{1,100}?(?:19|20)\d{2}[a-z]?[^()（）\n]{0,90}[)）]/g,
  ],
  [
    'FIG',
    /(?:图|表|公式|Figure|Fig\.?|Table|Eq\.?)\s*(?:[A-Z]?\d+(?:[.\-–]\d+)*[a-z]?|[一二三四五六七八九十]+)/gi,
  ],
  [
    'STAT',
    // Apply the boundary even without a statistic name. F1 and R2 are identifiers, unlike F = 1.
    // Also prevent backtracking into a shorter number when a coefficient ends in a letter.
    /(?<![A-Za-z0-9_])(?<!\d\.)(?:(?:[pPrRtTzZFnN](?!\d)|β|χ²)\s*)?(?:(?:[<>]=?|[=≤≥±≈])\s*)?[+\-−]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?:\s*±\s*\d+(?:\.\d+)?)?(?:\s*(?:[%％](?:\s*CI(?![A-Za-z]))?|[‰°]))?(?![A-Za-z_])(?!\d|\.\d)/g,
  ],
]
export function mask(text: string, terms: string[] = []) {
  const spans: { start: number; end: number; type: string; value: string }[] = []
  const patterns = rules.slice()
  const names = [...new Set(terms.map((t) => t.trim()).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  )
  if (names.length)
    patterns.splice(4, 0, [
      'TERM',
      new RegExp(names.map((s) => s.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')).join('|'), 'gu'),
    ])
  for (const [type, pattern] of patterns) {
    for (const m of text.matchAll(pattern)) {
      const start = m.index,
        end = start + m[0].length
      if (!spans.some((s) => s.start < end && s.end > start))
        spans.push({ start, end, type, value: m[0] })
    }
  }
  let masked = '',
    pos = 0
  const entries = spans
    .sort((a, b) => a.start - b.start)
    .map((s, i) => {
      const token = '[[' + s.type + '_' + (i + 1) + ']]'
      masked += text.slice(pos, s.start) + token
      pos = s.end
      return { ...s, token }
    })
  masked += text.slice(pos)
  // Word writes text into the gaps between fixed source objects, in document order.
  const nodes = entries.filter((entry) => entry.type === 'NODE')
  const nodeOrderError = 'Word 对象占位符（[[NODE_*]]）必须保持原有先后顺序。'
  function validate(result: string) {
    const actual = mask(result, terms).entries
    if (
      !result.trim() ||
      orphan.test(result.replace(marker, ' ')) ||
      signature(actual) !== signature(entries)
    )
      throw Error('保护内容发生变化，请核对引用、公式、数值和术语。')
    const actualNodes = actual.filter((entry) => entry.type === 'NODE')
    if (nodes.some((node, i) => node.value !== actualNodes[i].value)) throw Error(nodeOrderError)
  }
  function restore(output: string) {
    const remaining = new Map(entries.map((entry) => [entry.token, entry]))
    let nextNode = 0
    const error = '占位符缺失、重复或被篡改。已拦截本次结果。'
    if (orphan.test(output.replace(marker, ' '))) throw Error(error)
    const result = output.replace(marker, (token) => {
      const entry = remaining.get(token)
      if (!entry) throw Error(error)
      if (entry.type === 'NODE' && entry !== nodes[nextNode++]) throw Error(nodeOrderError)
      remaining.delete(token)
      return entry.value
    })
    if (remaining.size) throw Error(error)
    // Identity and relative order are already verified, so a leading node can only be the first.
    if (
      nodes.length &&
      ((leadingNode.test(output) && !leadingNode.test(masked)) || nodeAsSubject.test(output))
    )
      throw new NodeSubjectError()
    validate(result)
    return result
  }
  return { masked, entries, restore, validate }
}
