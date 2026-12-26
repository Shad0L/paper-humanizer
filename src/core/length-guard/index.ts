import { mask } from '../mask'
export function count(text: string) {
  return (
    text
      .replace(/\[\[[^\]\n]*\]\]/g, ' ')
      .match(
        /[\p{Script=Han}\u3001-\u303f，。！？：；、（）《》“”‘’【】…—～％￥]|[\p{Script=Latin}]+(?:['’-][\p{Script=Latin}]+)*|\d+(?:[.,]\d+)*/gu,
      )?.length ?? 0
  )
}
export function clampTolerance(tolerance: number) {
  return Math.max(3, Math.min(35, tolerance))
}
export function compare(before: number, after: number, tolerance = 5) {
  const delta = ((after - before) * 100) / Math.max(1, before)
  const limit = clampTolerance(tolerance)
  const excess = Math.abs(delta) > limit
  return {
    before,
    after,
    delta,
    excess,
    level: !excess ? 'green' : Math.abs(delta) <= limit * 2 ? 'amber' : 'red',
    display: (delta > 0 ? '+' : '') + delta.toFixed(1) + '%',
  }
}
export function measure(a: string, b: string, terms: string[], limit: number) {
  return compare(count(mask(a, terms).masked), count(mask(b, terms).masked), limit)
}
