import type { Project } from '@/utils/types'
import { kinOf } from './kin'
import { gently, readThrough, remember, type Chunk } from './chunks'

/** Words that say nothing about what is being looked for. */
const STOP = new Set(
  'the and a an of to in on at for with from by it its is are was were be been being he she his her him they them their this that these those there here i me my we us our you your do does did done have has had having not no nor but or if then than so as what when where which while who whom whose why how will would could should can may might must about after again also before into over under out up down off all any some more most much many very just only even still yet too like get got make made tell told say said chapter scene story'.split(' '),
)

/** The same for other languages. Left out of a question only, because “die”, “was” and “son” are words of their own elsewhere. */
const STOP_ELSEWHERE = new Set(
  'el la los las un una unos unas de del al en con por para que qué quién quien cómo como cuándo cuando dónde donde es está fue su sus se lo le y o no le les des du au aux dans avec pour sur qui quoi comment quand où est était sa ses il elle ils et ou ne pas der das den dem ein eine einen einem und oder ist war im mit für auf von zu wer wie wann wo warum sein seine ihr ihre er sie es nicht os as um uma do da dos das em no na com quem quando onde foi il lo gli di che chi dove era sono nel nella'.split(' '),
)

/** The stem of a word, roughly: enough for “rings” to find “ring” and “promised” to find “promise”. */
function stem(word: string) {
  const w = word.replace(/[’']s$|[’']/g, '')
  // “How does he die?” is answered by “He died that night.”
  if (/^(?:die[sd]?|dying|dead|deaths?)$/.test(w)) return 'die'
  if (w.length < 5) return w.length === 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w
  return w
    .replace(/(?:ies|ied)$/, 'y')
    .replace(/(?:sses)$/, 'ss')
    .replace(/(?:ing|ed|es|e|s|ly)$/, '')
    .replace(/([^aeiouls])\1$/, '$1')
}

/** Chinese and Japanese stand without spaces, and Thai and its neighbours too. There, every two letters are a term. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
function pairs(word: string) {
  const letters = [...word]
  return letters.length < 2 ? letters : letters.slice(1).map((l, i) => letters[i] + l)
}

/** “Put out the light” is two words that only mean something together, and a page says it as often as a question. */
const PUT_OUT = /\bput(?:s|ting)? (?:out|((?:\S+ ){1,3})out)\b/gi

/** “L’église” and “dell’acqua” are two words each. */
const JOINED = /(?<![\p{L}’'])(?:l|d|j|m|t|n|qu|jusqu|dell|nell|all|sull|un)[’'](?=\p{L}{3})/giu

/** Marks belong to their letters, or Hindi and Arabic would fall apart. */
export const termsOf = (text: string) =>
  (text.toLowerCase().replace(JOINED, '').replace(PUT_OUT, 'extinguish $1').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'][\p{L}\p{M}]+)*/gu) ?? [])
    .flatMap(w => (UNSPACED.test(w) ? pairs(w) : STOP.has(w) ? [] : [stem(w)].filter(s => s.length > 1)))

/** What a question is searched by: its own words in full, and words that mean nearly the same for less. */
let kin: Map<string, Set<string>> | undefined
export function askedBy(text: string) {
  kin ??= kinOf(stem)
  const bare = text.toLowerCase().replace(JOINED, '').replace(/[\p{L}’']+/gu, w => (STOP_ELSEWHERE.has(w) ? ' ' : w))
  const terms = [...new Set(termsOf(bare))].slice(0, 80)
  const own = new Map(terms.map(t => [t, 1]))
  // A long passage has enough words of its own.
  if (terms.length <= 24) for (const t of terms) kin.get(t)?.forEach(k => own.has(k) || own.set(k, KIN))
  return own
}
const KIN = 0.45

interface Page {
  chunk: Chunk
  counts: Map<string, number>
  length: number
}
interface Index {
  pages: Page[]
  /** In how many pieces each word stands. */
  spread: Map<string, number>
  average: number
}

const pages = new WeakMap<Chunk, Page>()
const indexes = new WeakMap<Chunk[], Index>()

function pageOf(chunk: Chunk) {
  let page = pages.get(chunk)
  if (!page) {
    const counts = new Map<string, number>()
    const terms = termsOf(`${chunk.title} ${chunk.title} ${chunk.body}`)
    terms.forEach(t => counts.set(t, (counts.get(t) ?? 0) + 1))
    pages.set(chunk, (page = { chunk, counts, length: terms.length }))
  }
  return page
}

function indexOf(chunks: Chunk[]) {
  let index = indexes.get(chunks)
  if (!index) {
    const all = chunks.map(pageOf)
    const spread = new Map<string, number>()
    all.forEach(p => p.counts.forEach((_, t) => spread.set(t, (spread.get(t) ?? 0) + 1)))
    index = { pages: all, spread, average: all.reduce((sum, p) => sum + p.length, 0) / (all.length || 1) }
    indexes.set(chunks, index)
  }
  return index
}

/** Gets a story ready to be searched, a little at a time. After an edit there is next to nothing left to do. */
export async function ready(project: Project) {
  await readThrough(project)
  const { chunks } = remember(project)
  if (!indexes.has(chunks)) await gently(chunks, pageOf)
}

/** Pieces that share the rarest words with a text, best first (BM25). Works without an account or a network. */
export const findWords = (chunks: Chunk[], text: string, most = 60) => findTerms(chunks, askedBy(text), most)

/** The same for words that don't all weigh the same. */
export function findTerms(chunks: Chunk[], asked: Map<string, number>, most = 60): { chunk: Chunk; score: number }[] {
  const { pages: all, spread, average } = indexOf(chunks)
  const terms = [...asked.keys()]
  if (!terms.length) return []
  const weight = new Map(
    terms.map(t => {
      const n = spread.get(t) ?? 0
      return [t, asked.get(t)! * Math.log(1 + (all.length - n + 0.5) / (n + 0.5))]
    }),
  )
  return all
    .map(({ chunk, counts, length }) => {
      let score = 0
      for (const t of terms) {
        const n = counts.get(t)
        if (n) score += (weight.get(t)! * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * length) / average))
      }
      return { chunk, score }
    })
    .filter(f => f.score > 0)
    .sort((a, b) => b.score - a.score || (a.chunk.id < b.chunk.id ? -1 : 1))
    .slice(0, most)
}

/**
 * The words that say most about some pieces, and about few others. With them, a second look finds what belongs to the
 * same thing but shares no word with the question: a clue never says what it is a clue to.
 */
export function tellingOf(chunks: Chunk[], from: { chunk: Chunk; score: number }[], most = 24) {
  const { pages: all, spread } = indexOf(chunks)
  const worth = new Map<string, number>()
  for (const { chunk, score } of from) {
    const { counts, length } = pageOf(chunk)
    counts.forEach((n, t) => {
      const seen = spread.get(t) ?? 0
      if (seen < 2 || seen > all.length / 8) return
      worth.set(t, (worth.get(t) ?? 0) + (score * Math.min(2, n) * Math.log(all.length / seen)) / Math.sqrt(length))
    })
  }
  const best = [...worth].sort((a, b) => b[1] - a[1]).slice(0, most)
  return new Map(best.map(([t, w]) => [t, w / best[0][1]]))
}

/** How much of one text's wording another repeats, from 0 to 1. */
export function overlap(a: Chunk, b: Chunk) {
  const [one, two] = [pageOf(a).counts, pageOf(b).counts]
  const [small, large] = one.size < two.size ? [one, two] : [two, one]
  let shared = 0
  small.forEach((_, t) => large.has(t) && shared++)
  return shared / Math.max(1, small.size)
}
