import type { Node } from '@tiptap/pm/model'
import { Transform } from '@tiptap/pm/transform'
import { bare, blocksIn, putBack, readLine, type Block } from './format'
import { hunksOf, withoutSome } from './hunks'
import { htmlOf, pageOf, schema } from './page'
import type { Change, Para } from './types'

const blocksOf = (page: Node) => blocksIn(page, { from: 0, to: page.content.size })

/** The written paragraphs of a scene. */
export const parasOf = (html: string) => blocksOf(pageOf(html)).map(b => b.text)

/** How a change reads now, without what the author turned down in it. */
export function wordingOf(change: Change, was: string[]) {
  if (!change.without?.length || change.to.length !== 1 || was.length !== 1) return change.to
  return [withoutSome(hunksOf(was[0], change.to[0]), change.without)]
}

/** Where a row of paragraphs stands, nearest to where it was. */
function find(blocks: Block[], wanted: string[], near: number, as: (text: string) => string) {
  const row = wanted.map(as)
  let best = -1
  for (let i = 0; i + row.length <= blocks.length; i++)
    if (row.every((w, k) => as(blocks[i + k].text) === w) && (best < 0 || Math.abs(i - near) < Math.abs(best - near))) best = i
  return best
}

export interface Swap {
  id: string
  from: string[]
  to: string[]
  /** Where it is expected, counted in written paragraphs. */
  near: number
}

/**
 * Puts all changes into a scene in one step. A paragraph that isn't there word for word anymore is left alone and
 * reported back, and so is one whose layout would suffer.
 */
export function swapIn(page: Node, swaps: Swap[], loose = false): { page: Node; missed: string[] } {
  const blocks = blocksOf(page)
  // When it is undone, the page may have written the tags another way round.
  const as = loose ? (t: string) => bare(t).trim() : (t: string) => t.trim()
  const missed: string[] = []
  const used = new Set<number>()
  const places = swaps.flatMap(swap => {
    const at = find(blocks, swap.from, swap.near, as)
    const taken = swap.from.some((_, i) => used.has(at + i))
    if (at < 0 || taken) {
      missed.push(swap.id)
      return []
    }
    swap.from.forEach((_, i) => used.add(at + i))
    return [{ swap, from: blocks[at].from, to: blocks[at + swap.from.length - 1].to }]
  })
  const tr = new Transform(page)
  // From the end, so that the places of the ones before stay right.
  for (const { swap, from, to } of places.sort((x, y) => y.from - x.from))
    if (!putBack(tr, { from, to }, swap.to.join('\n'))) missed.push(swap.id)
  return { page: tr.doc, missed }
}

export function swapAll(html: string, swaps: Swap[], loose = false): { html: string; missed: string[] } {
  const { page, missed } = swapIn(pageOf(html), swaps, loose)
  return { html: missed.length === swaps.length ? html : htmlOf(page), missed }
}

/** Whether the tags of a line still match up, after only some of its changes were taken. */
export const isWhole = (text: string) => Boolean(text.trim()) && readLine(text, schema) !== null

/** Whether a change can be put into the page without harming its layout. */
export const canPut = (html: string, swap: Swap) => !swapAll(html, [swap]).missed.length

export const swapFor = (change: Change, paras: Map<string, Para>): Swap => {
  const was = change.paras.map(id => paras.get(id)!)
  return { id: change.id, from: was.map(p => p.text), to: wordingOf(change, was.map(p => p.text)), near: was[0].n }
}
