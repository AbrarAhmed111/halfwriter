import type { Node } from '@tiptap/pm/model'
import type { Transform } from '@tiptap/pm/transform'
import { linesOf, type Hit, type Line } from './doc'

/** Changes past this many are a new text, not an edit of the old one. */
const TOO_MANY = 1500
const WORD = /[\p{L}\p{N}]/u

/** Which item of `b` each item of `a` still is, or -1 when it is gone. */
export function align(a: string[], b: string[]): Int32Array {
  const to = new Int32Array(a.length).fill(-1)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) to[start] = start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) to[--endA] = --endB
  const n = endA - start
  const m = endB - start
  if (!n || !m) return to

  // Myers’ shortest edit: the furthest each diagonal gets with d changes, kept to walk back.
  const most = Math.min(n + m, TOO_MANY)
  const reach = new Int32Array(2 * most + 3)
  const mid = most + 1
  const steps: Int32Array[] = []
  for (let d = 0; d <= most; d++) {
    steps.push(reach.slice(mid - d - 1, mid + d + 2))
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && reach[mid + k - 1] < reach[mid + k + 1])
      let x = down ? reach[mid + k + 1] : reach[mid + k - 1] + 1
      while (x < n && x - k < m && a[start + x] === b[start + x - k]) x++
      reach[mid + k] = x
      if (x < n || x - k < m) continue
      let y = m
      for (; d >= 0; d--) {
        const before = steps[d]
        const at = (diagonal: number) => before[diagonal + d + 1]
        const diagonal = x - y
        const fell = diagonal === -d || (diagonal !== d && at(diagonal - 1) < at(diagonal + 1))
        const fromX = d ? (fell ? at(diagonal + 1) : at(diagonal - 1)) : 0
        const fromY = d ? fromX - (fell ? diagonal + 1 : diagonal - 1) : 0
        const turn = d ? (fell ? fromX : fromX + 1) : 0
        while (x > turn) to[start + --x] = start + --y
        x = fromX
        y = fromY
      }
      return to
    }
  }
  return to
}

/** The words of some lines, with a break around each, and where every one starts. */
function wordsOf(lines: Line[]) {
  const words: string[] = []
  const spots: { line: Line; at: number }[] = []
  for (const line of lines) {
    words.push('\n')
    spots.push({ line, at: -1 })
    for (const m of line.text.matchAll(/[\p{L}\p{N}\p{M}]+|[^]/gu)) {
      words.push(m[0])
      spots.push({ line, at: m.index })
    }
  }
  words.push('\n')
  return { words, spots }
}

type Spot = { line: Line; from: number; to: number }

/** Follows places from one text to an edited one. Null where the words were changed or moved apart. */
export function follow(places: Spot[], was: Line[], now: Line[]): (Spot | null)[] {
  const kept = align(was.map(l => l.text), now.map(l => l.text))
  const out = new Map<Spot, Spot | null>()
  const index = new Map(was.map((l, i) => [l, i]))
  const changed = new Map<number, Spot[]>()
  for (const place of places) {
    const i = index.get(place.line)!
    if (kept[i] >= 0) {
      out.set(place, { ...place, line: now[kept[i]] })
      continue
    }
    let first = i
    while (first > 0 && kept[first - 1] < 0) first--
    changed.set(first, [...(changed.get(first) ?? []), place])
  }

  for (const [first, group] of changed) {
    let last = first
    while (last < was.length && kept[last] < 0) last++
    const before = wordsOf(was.slice(first, last))
    const after = wordsOf(
      now.slice(first ? kept[first - 1] + 1 : 0, last < was.length ? kept[last] : now.length),
    )
    const to = align(before.words, after.words)
    const count = (list: string[], word: string) => list.filter(w => w === word).length
    /** The nearest word or break in this direction that is still there. */
    const anchor = (i: number, step: 1 | -1) => {
      do i += step
      while (i > 0 && i < to.length - 1 && !(to[i] >= 0 && (WORD.test(before.words[i]) || before.words[i] === '\n')))
      return i
    }
    for (const place of group) {
      const { from, to: end } = place
      const at = (i: number) => before.spots[i].at
      const start = before.spots.findIndex((s, i) => s.line === place.line && at(i) + before.words[i].length > from && at(i) >= 0)
      let head = start < 0 ? before.spots.findIndex(s => s.line === place.line) : start
      // At the end of its line there is nothing after it but the break.
      if (start < 0) while (before.spots[head + 1]?.line === place.line) head++
      let tail = head
      while (before.spots[tail + 1]?.line === place.line && at(tail + 1) < end) tail++
      // Words taken out left nothing behind, so what stood on both sides has to still meet.
      const gap = from === end && (start < 0 || at(head) === from)
      if (gap && start >= 0) head--
      if (gap) tail = head + 1
      let whole = to[head] >= 0
      for (let i = head; whole && i < tail; i++) whole = to[i + 1] === to[i] + 1
      // The same word was typed again nearby. Only a neighbour tells which one is which.
      const left = anchor(head, -1)
      const right = anchor(tail, 1)
      const old = before.words.slice(left, right + 1)
      const fresh = after.words.slice(Math.max(to[left], 0), to[right] < 0 ? undefined : to[right] + 1)
      const again = !gap && before.words.slice(head, tail + 1).some(w => WORD.test(w) && count(fresh, w) > count(old, w))
      const beside = (step: 1 | -1) => {
        for (let i = step > 0 ? tail : head; to[i + step] === to[i] + step; i += step) {
          if (before.words[i + step] === '\n') return false
          if (WORD.test(before.words[i + step])) return true
        }
        return false
      }
      if (again) whole &&= beside(-1) || beside(1)
      if (!whole) {
        out.set(place, null)
        continue
      }
      const spot = after.spots[to[head]]
      const shift = gap ? spot.at + (spot.at < 0 ? 1 : after.words[to[head]].length) : spot.at + from - at(head)
      out.set(place, { line: spot.line, from: shift, to: shift + end - from })
    }
  }
  return places.map(p => out.get(p) ?? null)
}

/** One scene before and after words were replaced in it. */
export interface Swap {
  before: Node
  after: Node
  /** Where the replaced words were, in page order. */
  hits: Hit[]
  /** What stands there now. */
  words: string
}

/** Puts the old words back, however the scene was edited since. Counts the places that were changed too. */
export function takeBack(tr: Transform, { hits, words, ...docs }: Swap) {
  // Every editor speaks its own copy of the schema, and the scene may have been opened again since.
  const { schema } = tr.doc.type
  const [before, after] = [docs.before, docs.after].map(d => (d.type.schema === schema ? d : schema.nodeFromJSON(d.toJSON())))
  const was = linesOf(before)
  const mid = linesOf(after)
  const index = new Map(was.map((l, i) => [l.at, i]))
  let last = -1
  let shift = 0
  const places = hits.map(({ line, from, to }) => {
    const i = index.get(line.at)!
    if (i !== last) shift = 0
    last = i
    const start = from + shift
    shift += words.length - (to - from)
    return { line: mid[i], from: start, to: start + words.length }
  })
  let left = 0
  follow(places, mid, linesOf(tr.doc))
    .map((spot, i) => ({ spot, i }))
    .reverse()
    .forEach(({ spot, i }) => {
      const { line, from, to } = places[i]
      const start = spot && spot.line.at + spot.from
      const end = spot && spot.line.at + spot.to
      // Made bold since, say. That is the writer’s too.
      if (start === null || end === null || !tr.doc.slice(start, end).content.eq(after.slice(line.at + from, line.at + to).content)) {
        left++
        return
      }
      const hit = hits[i]
      const paragraph = before.resolve(hit.line.at).parent
      tr.replaceWith(start, end, paragraph.content.cut(hit.from, hit.to))
    })
  return left
}
