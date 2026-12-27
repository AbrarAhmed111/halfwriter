/** One stretch of a paragraph: the same in both versions, or words that make way for others. */
export interface Hunk {
  was: string
  now: string
}

const TOKENS = /<[^<>]{1,8}>|\s+|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu
const split = (text: string) => text.match(TOKENS) ?? []
/** Beyond this, comparing word by word would hold up the page, and would help nobody. */
const MOST = 1_500_000

/** What changed between two versions of a paragraph, as few and as whole changes as make sense to decide about. */
export function hunksOf(before: string, after: string): Hunk[] {
  if (before === after) return [{ was: before, now: before }]
  const [a, b] = [split(before), split(after)]
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const [x, y] = [a.slice(start, a.length - end), b.slice(start, b.length - end)]
  const out: Hunk[] = []
  const put = (was: string, now: string) => {
    if (!was && !now) return
    const last = out[out.length - 1]
    if (last && (was === now) === (last.was === last.now)) {
      last.was += was
      last.now += now
    } else out.push({ was, now })
  }
  put(a.slice(0, start).join(''), a.slice(0, start).join(''))
  if (x.length * y.length > MOST) put(x.join(''), y.join(''))
  else {
    const table = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1))
    for (let i = x.length - 1; i >= 0; i--)
      for (let j = y.length - 1; j >= 0; j--)
        table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    let [i, j] = [0, 0]
    while (i < x.length || j < y.length)
      if (i < x.length && j < y.length && x[i] === y[j]) {
        put(x[i], x[i])
        i++
        j++
      } else if (j >= y.length || (i < x.length && table[i + 1][j] >= table[i][j + 1])) put(x[i++], '')
      else put('', y[j++])
  }
  const tail = a.slice(a.length - end).join('')
  put(tail, tail)
  return joined(out)
}

/** Changes with next to nothing between them read as one. */
function joined(hunks: Hunk[]) {
  const out: Hunk[] = []
  hunks.forEach((h, i) => {
    const same = h.was === h.now
    const last = out[out.length - 1]
    const between = same && i > 0 && i < hunks.length - 1 && (h.was.match(/[\p{L}\p{N}]+/gu) ?? []).length <= 1 && h.was.length < 12
    if (last && last.was !== last.now && (between || !same)) {
      last.was += h.was
      last.now += h.now
    } else out.push({ ...h })
  })
  return out
}

/** The new version without the changes the author turned down. */
export const withoutSome = (hunks: Hunk[], refused: number[] = []) =>
  hunks.map((h, i) => (refused.includes(i) ? h.was : h.now)).join('')
