import { gently } from '@/memory/chunks'
import { chaptersOf } from '@/utils/text'
import type { Project, Scene } from '@/utils/types'
import { scanOf } from './scan'

/** Lengths and shares, counted. They say how the pages are built, not whether that is good. */
export interface Pace {
  words: number
  spoken: number
  sentences: number
  /** Words in the longest sentence. */
  longest: number
  /** Sum of the squared lengths, so that scenes can be added up into chapters. */
  squares: number
}

export interface ChapterPace {
  id: string
  no: number
  title: string
  pace: Pace
  scenes: { id: string; title: string; pace: Pace }[]
}

export interface BookPace {
  whole: Pace
  chapters: ChapterPace[]
}

const none: Pace = { words: 0, spoken: 0, sentences: 0, longest: 0, squares: 0 }

export const added = (paces: Pace[]): Pace =>
  paces.reduce((a, b) => ({
    words: a.words + b.words,
    spoken: a.spoken + b.spoken,
    sentences: a.sentences + b.sentences,
    longest: Math.max(a.longest, b.longest),
    squares: a.squares + b.squares,
  }), none)

export function paceOf(scene: Scene): Pace {
  const { words, spoken, sentence } = scanOf(scene)
  const lengths: number[] = []
  sentence.forEach(s => (lengths[s] = (lengths[s] ?? 0) + 1))
  return {
    words: words.length,
    spoken: spoken.filter(Boolean).length,
    sentences: lengths.length,
    longest: lengths.reduce((a, b) => Math.max(a, b), 0),
    squares: lengths.reduce((sum, n) => sum + n * n, 0),
  }
}

export const talkShare = (p: Pace) => (p.words ? p.spoken / p.words : 0)
export const sentenceLength = (p: Pace) => (p.sentences ? p.words / p.sentences : 0)
/** How far sentences usually are from the average one: the standard deviation of their length. */
export const spread = (p: Pace) =>
  p.sentences ? Math.sqrt(Math.max(0, p.squares / p.sentences - sentenceLength(p) ** 2)) : 0

/** Measures the whole book in small steps, so the page stays free. */
export async function measure(project: Project): Promise<BookPace> {
  const paces = new Map<string, Pace>()
  const chapters = chaptersOf(project)
  await gently(chapters.flatMap(c => c.scenes), scene => void paces.set(scene.id, paceOf(scene)))
  const all = chapters.map((c, i): ChapterPace => {
    const scenes = c.scenes.map(s => ({ id: s.id, title: s.title, pace: paces.get(s.id)! }))
    return { id: c.id, no: i + 1, title: c.title, scenes, pace: added(scenes.map(s => s.pace)) }
  })
  return { whole: added(all.map(c => c.pace)), chapters: all.filter(c => c.pace.words > 0) }
}
