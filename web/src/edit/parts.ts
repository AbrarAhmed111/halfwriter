import { bare } from './format'
import type { Part, Para } from './types'

/** Letters of story sent at once. Models on the writer's own computer hold far less, and drift sooner. */
export const SIZES = {
  online: { edit: 6_000, asked: 24_000, develop: 50_000, before: 1_500, atOnce: 3 },
  own: { edit: 1_600, asked: 4_000, develop: 4_000, before: 500, atOnce: 1 },
}

const talks = (p: Para) => /^\s*(?:[“"«‘]|[-–—]\s)/.test(bare(p.text))

/** Cuts a passage into parts that end between paragraphs, not between scenes' ends or in the middle of a talk if possible. */
export function partsOf(paras: Para[], most: number, acrossScenes = false): Part[] {
  const parts: Part[] = []
  let from = 0
  let size = 0
  paras.forEach((p, i) => {
    const last = paras[i - 1]
    const full = size + p.text.length > most
    // A conversation may run on a little, so that nobody is cut off in the middle.
    const talking = last && talks(last) && talks(p) && size + p.text.length < most * 1.3
    if (i > from && ((full && !talking) || (!acrossScenes && last && last.scene !== p.scene))) {
      parts.push({ from, to: i })
      from = i
      size = 0
    }
    size += p.text.length
  })
  if (paras.length > from) parts.push({ from, to: paras.length })
  return parts
}
