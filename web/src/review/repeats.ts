import { gently, namesFor } from '@/memory/chunks'
import { chaptersOf } from '@/utils/text'
import type { Excerpt, Project } from '@/utils/types'
import { CRUTCH, PLAIN, rootOf } from './common'
import { scanOf, type Scan } from './scan'

/** Counts what comes back too often. No AI is asked, and nothing here says that a repetition is wrong. */

export type RepeatKind = 'word' | 'phrase' | 'near' | 'opening'

export interface Place {
  scene: string
  chapter: number
  para: number
  from: number
  to: number
}

export interface Repeat {
  /** Stays the same when the story is counted again, so “on purpose” is remembered. */
  key: string
  kind: RepeatKind
  label: string
  count: number
  places: Place[]
  /** For openings: whether paragraphs or sentences begin alike. */
  of?: 'paragraphs' | 'sentences'
}

export interface Repeats {
  words: number
  found: Record<RepeatKind, Repeat[]>
}

/** How many of each are worth showing. After these it is only noise. */
const MOST: Record<RepeatKind, number> = { word: 40, phrase: 40, near: 60, opening: 60 }
/** Uses in ten thousand words before a word stands out: the ones writers lean on, and all others. */
const OFTEN = { crutch: 8, other: 14 }
const LEAST = { crutch: 4, other: 6, phrase: 3, pair: 4 }
const LONGEST = 12
/** Words between two uses that a reader still has in their ear. */
const EAR = { two: 12, more: 35 }

interface Read {
  scan: Scan
  scene: string
  chapter: number
  /** A number for each word, the same for all its forms. */
  ids: number[]
}

const kept = new WeakMap<Project['parts'], { entities: Project['entities']; repeats: Promise<Repeats> }>()

/** Goes through the whole book in small steps, so the page stays free. Counted once until something changes. */
export function repeatsOf(project: Project): Promise<Repeats> {
  const known = kept.get(project.parts)
  if (known?.entities === project.entities) return known.repeats
  const repeats = count(project)
  kept.set(project.parts, { entities: project.entities, repeats })
  repeats.catch(() => kept.delete(project.parts))
  return repeats
}

async function count(project: Project): Promise<Repeats> {
  const reads: Read[] = []
  const ids = new Map<string, number>()
  const roots = new Map<string, number>()
  /** By number: how often it comes, how it is mostly written, and how often it can only be a name. */
  const uses: number[] = []
  const forms: Map<string, number>[] = []
  const capitals: number[] = []
  const names: number[] = []
  let words = 0
  let english = 0

  const scenes = chaptersOf(project).flatMap((c, i) => c.scenes.map(scene => ({ scene, chapter: i + 1 })))
  await gently(scenes, ({ scene }) => void scanOf(scene))
  await gently(scenes, ({ scene, chapter }) => {
    const scan = scanOf(scene)
    const read: Read = { scan, scene: scene.id, chapter, ids: [] }
    scan.words.forEach((word, i) => {
      let id = ids.get(word)
      if (id === undefined) {
        const short = rootOf(word)
        // “Evening” has nothing to do with “even”.
        const root = PLAIN.has(word) || PLAIN.has(short) ? word : short
        id = roots.get(root) ?? roots.size
        roots.set(root, id)
        ids.set(word, id)
        forms[id] ??= new Map()
        uses[id] ??= capitals[id] ??= names[id] ??= 0
      }
      read.ids.push(id)
      uses[id]++
      forms[id].set(word, (forms[id].get(word) ?? 0) + 1)
      if (scan.capital[i]) capitals[id]++
      if (scan.named[i]) names[id]++
      if (word === 'the' || word === 'and') english++
    })
    words += scan.words.length
    reads.push(read)
  })
  // The lists of plain words are English. In other languages, the most common words are taken as plain.
  const known = english > words * 0.02
  const label = forms.map(f => [...f].reduce((a, b) => (b[1] > a[1] ? b : a))[0])
  const said = new Set(
    project.entities.flatMap(namesFor).flatMap(n => n.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}]+/gu) ?? [])
      .flatMap(w => ids.get(w) ?? []),
  )
  const isName = (id: number) =>
    said.has(id) || (known && ((names[id] > 0 && names[id] * 2 >= uses[id]) || (capitals[id] === uses[id] && names[id] > 0)))
  /** Worth noticing: neither plain, nor a name, nor a number. */
  const content = forms.map((f, id) =>
    ![...f.keys()].some(w => PLAIN.has(w) && !CRUTCH.has(w)) && !isName(id) && label[id].length > 2 && !/^\d/.test(label[id]) &&
    (known || uses[id] < words * 0.004))
  const crutch = forms.map(f => known && [...f.keys()].some(w => CRUTCH.has(w)))
  const each = (uses: number) => (uses / Math.max(words, 1)) * 10_000

  const spot = ({ scan, scene, chapter }: Read, first: number, last = first): Place => ({
    scene, chapter, para: scan.para[first], from: scan.at[first], to: scan.at[last] + scan.words[last].length,
  })
  const found: Repeats['found'] = { word: [], phrase: [], near: [], opening: [] }

  /* Words */
  const often = new Map<number, Place[]>()
  content.forEach((good, id) => {
    const kind = crutch[id] ? 'crutch' : 'other'
    if (good && uses[id] >= LEAST[kind] && each(uses[id]) >= OFTEN[kind]) often.set(id, [])
  })
  const best = [...often.keys()].sort((a, b) => uses[b] * (crutch[b] ? 2 : 1) - uses[a] * (crutch[a] ? 2 : 1)).slice(0, MOST.word)
  const shown = new Set(best)
  await gently(reads, read => read.ids.forEach((id, i) => shown.has(id) && often.get(id)!.push(spot(read, i))))
  found.word = best.map(id => ({ key: `word:${rootOf(label[id])}`, kind: 'word', label: label[id], count: uses[id], places: often.get(id)! }))

  found.phrase = await phrases(reads, content, roots.size, spot)

  /* The same word soon after itself */
  const close: (Repeat & { weight: number })[] = []
  await gently(reads, read => {
    const last = new Map<number, number[]>()
    const end = (id: number, at: number[]) => {
      const gap = (at[at.length - 1] - at[0]) / (at.length - 1)
      if (at.length < 2 || (at.length === 2 && gap > EAR.two)) return
      const name = label[id]
      close.push({
        key: `near:${read.scene}:${rootOf(name)}`, kind: 'near', label: name, count: at.length,
        places: at.map(i => spot(read, i)),
        // A rare word is heard again sooner than one that is everywhere.
        weight: (at.length / (gap + 4)) * Math.log(2 + words / uses[id]),
      })
    }
    read.ids.forEach((id, i) => {
      if (!content[id] || label[id].length < 4) return
      const run = last.get(id)
      const gap = run ? i - run[run.length - 1] : 0
      // “Step by step” and “ran and ran” are meant.
      if (run && gap < 3) run[run.length - 1] = i
      else if (run && gap <= EAR.more) run.push(i)
      else {
        if (run) end(id, run)
        last.set(id, [i])
      }
    })
    last.forEach((run, id) => end(id, run))
  })
  const once = new Set<string>()
  found.near = close.sort((a, b) => b.weight - a.weight)
    .filter(r => !once.has(r.key) && once.add(r.key)).slice(0, MOST.near).map(({ weight: _, ...r }) => r)

  /* Openings */
  await gently(reads, read => found.opening.push(...openings(read, spot)))
  found.opening = found.opening.sort((a, b) => b.count - a.count).slice(0, MOST.opening)
  return { words, found }
}

const HANGS = 'a an the and but or as that his her their my your its our he she it they we i you'
const STARTS = new Set(`${HANGS} so then`.split(' '))
const ENDS = new Set(`${HANGS} of to in on at for with from by into was were is are had have if when`.split(' '))

type Spot = (read: Read, first: number, last?: number) => Place

/** Rows of two to twelve words that come back. Longer ones are only looked for where shorter ones did. */
async function phrases(reads: Read[], content: boolean[], size: number, spot: Spot): Promise<Repeat[]> {
  /** The row that starts at each word, as a number. Zero when it doesn't come back. */
  let rows = reads.map(r => r.ids.map(id => id + 1))
  const all: { length: number; places: [Read, number][]; words: string; weight: number }[] = []
  for (let length = 2; length <= LONGEST; length++) {
    const counts = new Map<number, number>()
    const keyAt = (r: number, i: number) => {
      const { scan, ids } = reads[r]
      const end = i + length - 1
      if (end >= ids.length || scan.sentence[end] !== scan.sentence[i] || !rows[r][i] || !rows[r][i + 1]) return -1
      return rows[r][i] * (size + 1) + ids[end]
    }
    const turns = reads.map((_, r) => r)
    await gently(turns, r => {
      for (let i = 0; i < reads[r].ids.length; i++) {
        const key = keyAt(r, i)
        if (key >= 0) counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    })
    const numbers = new Map<number, number>()
    const places = new Map<number, [Read, number][]>()
    const next: number[][] = []
    await gently(turns, r => {
      next[r] = reads[r].ids.map((_, i) => {
        const key = keyAt(r, i)
        if (key < 0 || counts.get(key)! < LEAST.phrase) return 0
        let n = numbers.get(key)
        if (!n) {
          n = numbers.size + 1
          numbers.set(key, n)
          places.set(n, [])
        }
        places.get(n)!.push([reads[r], i])
        return n
      })
    })
    rows = next
    if (!numbers.size) break
    for (const at of places.values()) {
      const [read, i] = at[0]
      const weighty = read.ids.slice(i, i + length).filter(id => content[id]).length
      if ((weighty < 2 && !(weighty && length > 3)) || (length === 2 && at.length < LEAST.pair)) continue
      const words = read.scan.words.slice(i, i + length)
      // “Shook her head” is the phrase, whoever it was and whatever came next.
      if (STARTS.has(words[0]) || ENDS.has(words[length - 1])) continue
      all.push({ length, places: at, words: words.join(' '), weight: at.length * weighty })
    }
  }
  const taken = new Map<Read, Set<number>>()
  const covers = ([read, i]: [Read, number], length: number) => {
    const here = taken.get(read)
    return Boolean(here) && Array.from({ length }, (_, k) => i + k).some(w => here!.has(w))
  }
  let left = MOST.phrase
  return all
    .sort((a, b) => b.weight - a.weight || b.length - a.length)
    // “Back of his” adds nothing next to “back of his mind”, nor does the other half of a longer passage.
    .filter(({ places, length }) => {
      if (!left || places.filter(p => covers(p, length)).length * 2 >= places.length) return false
      for (const [read, i] of places) {
        const here = taken.get(read) ?? new Set()
        for (let k = 0; k < length; k++) here.add(i + k)
        taken.set(read, here)
      }
      left--
      return true
    })
    .map(({ words, length, places }) => ({
      key: `phrase:${words}`, kind: 'phrase', label: words, count: places.length,
      places: places.map(([read, i]) => spot(read, i, i + length - 1)),
    }))
}

/** Three or more in a row that begin with the same word. Lines of dialogue are left out, and end a row. */
function openings(read: Read, spot: Spot): Repeat[] {
  const { scan, scene } = read
  const rows: Repeat[] = []
  const look = (of: 'paragraphs' | 'sentences') => {
    const unit = of === 'paragraphs' ? scan.para : scan.sentence
    let run: number[] = []
    const end = () => {
      const word = run.length > 2 && scan.words[run[0]]
      if (word) rows.push({ key: `open:${scene}:${of}:${word}`, kind: 'opening', of, label: word, count: run.length, places: run.map(i => spot(read, i)) })
      run = []
    }
    scan.words.forEach((word, i) => {
      if (i && unit[i] === unit[i - 1]) return
      if (run.length && (scan.spoken[i] || scan.words[run[0]] !== word)) end()
      if (!scan.spoken[i]) run.push(i)
    })
    end()
  }
  look('paragraphs')
  look('sentences')
  return rows
}

const AROUND = 70

/** The words around a place, on one line of the page, so the editor can find exactly this one. */
export function around(project: Project, place: Place): Excerpt | null {
  const scene = chaptersOf(project)[place.chapter - 1]?.scenes.find(s => s.id === place.scene)
  const text = scene && scanOf(scene).paragraphs[place.para]
  if (!text) return null
  const start = text.lastIndexOf('\n', place.from) + 1
  const stop = text.indexOf('\n', place.to)
  const before = text.slice(start, place.from)
  const after = text.slice(place.to, stop < 0 ? undefined : stop)
  return {
    scene: place.scene,
    before: before.length > AROUND ? before.slice(-AROUND).replace(/^\S*\s/, '') : before,
    mark: text.slice(place.from, place.to),
    after: after.length > AROUND ? after.slice(0, AROUND).replace(/\s\S*$/, '') : after,
  }
}
