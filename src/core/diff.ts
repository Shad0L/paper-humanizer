import DMP from 'diff-match-patch'
export type Change = [number, string]
export function changes(before: string, after: string): Change[] {
  const engine = new DMP()
  // Compress supplementary characters to keep surrogate pairs indivisible.
  const dict = [...new Set([...before, ...after])]
  if (dict.length >= 65535)
    return [
      [-1, before],
      [1, after],
    ]
  const codes = new Map(dict.map((ch, i) => [ch, String.fromCharCode(i + 1)]))
  const encode = (str: string) => Array.from(str, (ch) => codes.get(ch)).join('')
  const parts = engine.diff_main(encode(before), encode(after), false)
  return parts.map(([op, s]) => [
    op,
    s
      .split('')
      .map((ch) => dict[ch.charCodeAt(0) - 1])
      .join(''),
  ])
}
