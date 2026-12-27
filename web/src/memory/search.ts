import type { Project } from '@/utils/types'
import { gently, readThrough, remember, type Chunk } from './chunks'

/** Words that say nothing about what is being looked for. */
const STOP = new Set(
  'the and a an of to in on at for with from by it its is are was were be been being he she his her him they them their this that these those there here i me my we us our you your do does did done have has had having not no nor but or if then than so as what when where which while who whom whose why how will would could should can may might must about after again also before into over under out up down off all any some more most much many very just only even still yet too like get got make made tell told say said chapter scene story'.split(' '),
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

export const termsOf = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+(?:[’'][\p{L}]+)*/gu) ?? [])
    .filter(w => !STOP.has(w))
    .map(stem)
    .filter(w => w.length > 1)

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
export function findWords(chunks: Chunk[], text: string, most = 60): { chunk: Chunk; score: number }[] {
  const { pages: all, spread, average } = indexOf(chunks)
  const terms = [...new Set(termsOf(text))].slice(0, 80)
  if (!terms.length) return []
  const weight = new Map(
    terms.map(t => {
      const n = spread.get(t) ?? 0
      return [t, Math.log(1 + (all.length - n + 0.5) / (n + 0.5))]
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

/** How much of one text's wording another repeats, from 0 to 1. */
export function overlap(a: Chunk, b: Chunk) {
  const [one, two] = [pageOf(a).counts, pageOf(b).counts]
  const [small, large] = one.size < two.size ? [one, two] : [two, one]
  let shared = 0
  small.forEach((_, t) => large.has(t) && shared++)
  return shared / Math.max(1, small.size)
}
