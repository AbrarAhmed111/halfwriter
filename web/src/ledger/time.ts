import { chaptersOf } from '@/utils/text'
import type { Project, SceneTime } from '@/utils/types'
import type { Reads } from './types'

/** A stretch of story time: it happens somewhere between these two. Wide when nobody knows exactly. */
export interface Span {
  lo: number
  hi: number
}

/** Before the story begins. Two things there can't be put in order. */
export const PAST: Span = { lo: -2e6, hi: -1e6 }
/** A moment is somewhere in the stretch of its scene. */
const INSIDE = 0.9
export const LATER: Span = { lo: 1e6, hi: 2e6 }

export interface Clock {
  scenes: Map<string, Span>
  /** By number, from 1: the chapter's own present, or its past when it has nothing else. */
  chapters: Span[]
  /** Scenes whose place goes round in circles. They stand where the book has them. */
  odd: string[]
}

const clocks = new WeakMap<Project['parts'], WeakMap<Reads, Clock>>()

/** Puts the scenes in the order they happen, which isn't always the order they are told in. */
export function clockOf(project: Project, reads: Reads): Clock {
  let kept = clocks.get(project.parts)
  if (!kept) clocks.set(project.parts, (kept = new WeakMap()))
  const known = kept.get(reads)
  if (known) return known

  const chapters = chaptersOf(project)
  const all = chapters.flatMap((c, i) => c.scenes.map(scene => ({ scene, chapter: i, past: Boolean(c.past) })))
  const index = new Map(all.map((s, i) => [s.scene.id, i]))
  /** The author's word first, then what an AI read. */
  const timeOf = ({ scene, past }: (typeof all)[number]): SceneTime => {
    if (scene.time) return scene.time
    const read = reads[scene.id]?.time
    if (past || read === 'past') return { is: 'past' }
    return { is: read === 'same' ? 'same' : read === 'later' ? 'after' : 'now' }
  }
  const odd: string[] = []
  const keys = new Map<string, number>()
  const PAST_KEY = -Infinity
  const AHEAD = Infinity
  const place = (i: number, asking: Set<number>): number => {
    const { id } = all[i].scene
    const done = keys.get(id)
    if (done !== undefined) return done
    const time = timeOf(all[i])
    let key = i
    if (time.is === 'past') key = PAST_KEY
    else if (time.is !== 'now') {
      const to = time.of ? index.get(time.of) : i - 1
      if (to === undefined || to < 0) key = i
      // A look ahead, to nobody knows when.
      else if (time.is === 'after' && !time.of) key = AHEAD
      else if (asking.has(to) || to === i) odd.push(id)
      else {
        const by = place(to, new Set([...asking, i]))
        // Between its neighbours, and in book order among others in the same place.
        const step = (i + 1) / (all.length + 2) / 2
        key = time.is === 'same' ? by : time.is === 'before' ? by - 0.5 + step * 0.9 : by + step * 0.9
      }
    }
    keys.set(id, key)
    return key
  }
  all.forEach((_, i) => place(i, new Set([i])))
  const ranks = new Map([...new Set(keys.values())].filter(Number.isFinite).sort((a, b) => a - b).map((k, i) => [k, i + 1]))
  const scenes = new Map(all.map(({ scene }) => {
    const key = keys.get(scene.id)!
    if (key === PAST_KEY) return [scene.id, PAST]
    if (key === AHEAD) return [scene.id, LATER]
    const lo = ranks.get(key)!
    return [scene.id, { lo, hi: lo + INSIDE }]
  }))
  const clock: Clock = {
    scenes,
    odd,
    chapters: chapters.map(c => {
      const spans = c.scenes.map(s => scenes.get(s.id)!)
      const present = spans.filter(s => s !== PAST && s !== LATER)
      const some = present.length ? present : spans
      return some.length ? { lo: Math.min(...some.map(s => s.lo)), hi: Math.max(...some.map(s => s.hi)) } : LATER
    }),
  }
  kept.set(reads, clock)
  return clock
}
