const marker = /\[\[[^\]\r\n]+\]\]/g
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
    /(?:(?<![A-Za-z])(?:[pPrRtTzZFnNβ]|χ²|[0-9]+%\s*CI)\s*)?(?:(?:[<>]=?|[=≤≥±≈])\s*)?[+\-−]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?:\s*±\s*\d+(?:\.\d+)?)?(?:\s*[%％‰°])?/g,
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
  const signature = JSON.stringify(entries.map((e) => [e.type, e.value]))
  function validate(result: string) {
    if (
      !result.trim() ||
      JSON.stringify(mask(result, terms).entries.map((e) => [e.type, e.value])) !== signature
    )
      throw Error('保护内容发生变化，请核对引用、公式、数值和术语。')
  }
  function restore(output: string) {
    const found = output.match(marker) ?? []
    if (
      found.length !== entries.length ||
      entries.some((e, i) => found[i] !== e.token) ||
      /\[\[|\]\]/.test(output.replace(marker, ''))
    )
      throw Error('占位符缺失、重复、错序或被篡改。已拦截本次结果。')
    let i = 0
    const result = output.replace(marker, () => entries[i++].value)
    validate(result)
    return result
  }
  return { masked, entries, restore, validate }
}
