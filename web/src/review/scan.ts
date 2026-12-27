import { toParagraphs } from '@/utils/text'
import type { Scene } from '@/utils/types'

/** A scene taken apart into words and sentences, for everything that is counted rather than read by an AI. */
export interface Scan {
  paragraphs: string[]
  /** One entry for each word, in lower case. The arrays below go with it. */
  words: string[]
  /** Where each word starts in its paragraph. */
  at: number[]
  /** The paragraph each word is in, counted from 0, the way the edit page counts them. */
  para: number[]
  /** The sentence each word is in, counted through the scene. */
  sentence: number[]
  /** Written with a capital that the start of a sentence doesn't explain. */
  named: boolean[]
  capital: boolean[]
  spoken: boolean[]
}

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu
/** “Stop!” she said, is one sentence, and Mr. Hale isn't the start of one. */
const END = /[.!?…]+[”’"'»)\]]*\s+(?!\p{Ll})/gu
const SHORT = /(?:^|[\s(“"‘'])(?:Mr|Mrs|Ms|Dr|St|Prof|Capt|Sgt|Lt|Rev|Sr|Jr|vs|No|\p{Lu})\.\s+$/u
/** Speech that runs on into the next paragraph has no closing mark. */
const QUOTES = [/“[^”]*(?:”|$)/gu, /"[^"]*(?:"|$)/gu, /«[^»]*(?:»|$)/gu, /„[^“”]*(?:[“”]|$)/gu]
/** Single marks are also apostrophes, so these only count when they close after a mark of their own. */
const SINGLE = /(?<![\p{L}\p{N}])[‘'][^\n]*?[.,!?…—-][’'](?!\p{L})/gu
const DASHED = /^\s*[—–-]\s*(?=\p{L})/u

/** The stretches of a paragraph that someone says aloud. */
export function speechIn(text: string): [number, number][] {
  if (DASHED.test(text)) return [[0, text.length]]
  // Lower quotes close with the mark that opens the others.
  const marks = text.includes('„') ? [QUOTES[3]] : QUOTES.slice(0, 3)
  const found = marks.flatMap(q => [...text.matchAll(q)].map((m): [number, number] => [m.index, m.index + m[0].length]))
  return found.length ? found : [...text.matchAll(SINGLE)].map(m => [m.index, m.index + m[0].length])
}

/** Where the sentences of a paragraph start. */
function startsOf(text: string) {
  const starts = [0]
  for (const m of text.matchAll(END)) {
    const end = m.index + m[0].length
    if (end < text.length && !SHORT.test(text.slice(Math.max(0, end - 9), end))) starts.push(end)
  }
  return starts
}

const scans = new WeakMap<Scene, Scan>()

/** Taken apart once. A scene that is edited is a new one. */
export function scanOf(scene: Scene): Scan {
  const kept = scans.get(scene)
  if (kept) return kept
  const scan: Scan = {
    paragraphs: toParagraphs(scene.html), words: [], at: [], para: [], sentence: [], named: [], capital: [], spoken: [],
  }
  let sentence = -1
  scan.paragraphs.forEach((text, para) => {
    const starts = startsOf(text)
    const speech = speechIn(text)
    let next = 0
    let opening = false
    for (const m of text.matchAll(WORD)) {
      const at = m.index
      while (next < starts.length && starts[next] <= at) {
        next++
        // Two marks in a row can make an empty sentence, which isn't one.
        if (!opening) sentence++
        opening = true
      }
      const capital = /^\p{Lu}/u.test(m[0])
      scan.words.push(m[0].toLowerCase().replace(/’/g, "'"))
      scan.at.push(at)
      scan.para.push(para)
      scan.sentence.push(sentence)
      scan.capital.push(capital)
      scan.named.push(capital && !opening && /[\p{L}\p{N},;]\s$/u.test(text.slice(Math.max(0, at - 2), at)))
      scan.spoken.push(speech.some(([from, to]) => at >= from && at < to))
      opening = false
    }
  })
  scans.set(scene, scan)
  return scan
}
