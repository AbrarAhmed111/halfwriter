import store from '@/store/store'
import { usableOf } from '@/utils/ais'
import type { Project } from '@/utils/types'
import { missing, plainBond, proposalsIn } from './compare'
import { batchesOf, type Batch, type Target } from './targets'
import type { Proposal } from './types'

/** Letters in one request. Models on the writer's own computer hold far less. */
export const SIZES = { online: { read: 9_000, compare: 12_000, sift: 20_000, atOnce: 3 }, own: { read: 2_500, compare: 3_500, sift: 6_000, atOnce: 1 } }
export type Size = (typeof SIZES)['online']

/** How much the AI that would do the work can hold. Undefined when none is connected. */
export function sizeNow(): Size | undefined {
  const { ais, desk } = store.getState()
  const { models, order, localOnly } = desk.prefs
  const [first] = usableOf(ais, [models.analysis, models.writing, ...order], localOnly)
  return first && (first.start ? SIZES.own : SIZES.online)
}
export const nobodyThere = () =>
  store.getState().desk.prefs.localOnly ? 'Online AIs are turned off. Connect Ollama or LM Studio in Settings.' : 'Connect an AI in Settings first.'

/** Runs jobs a few at a time. The first that fails stops the rest. */
export async function inTurn<T>(jobs: T[], atOnce: number, run: (job: T) => Promise<void>) {
  const queue = [...jobs]
  let failed = false
  await Promise.all(
    Array.from({ length: Math.min(atOnce, queue.length) }, async () => {
      while (queue.length && !failed)
        try {
          await run(queue.shift()!)
        } catch (error) {
          failed = true
          throw error
        }
    }),
  )
}

const targetsIn = (batch: Batch) => [...batch.tasks.values()].map(t => t.target)

/** Lays what was told beside what the story holds. `propose` gets the changes that come of it, as they come. */
export async function layBeside(
  targets: Target[], story: Project, size: Pick<Size, 'compare' | 'atOnce'>,
  ask: (context: string) => Promise<{ text: string }>, propose: (made: Proposal[], of: Target[]) => void,
) {
  const plain = targets.flatMap(t => {
    const p = plainBond(t, story)
    return p ? [{ t, p }] : []
  })
  if (plain.length) propose(plain.map(x => x.p), plain.map(x => x.t))
  const rest = targets.filter(t => !plain.some(x => x.t === t))

  const take = async (batch: Batch, tries = 0): Promise<void> => {
    const { text } = await ask(batch.context)
    const lost = missing(batch, text)
    const told = targetsIn(batch).filter(t => !lost.includes(t))
    // What it left out is asked once more. After that, the facts are shown to the author as they are.
    if (lost.length && !tries) {
      if (told.length) {
        const of = new Set(told)
        const some: Batch = { ...batch, tasks: new Map([...batch.tasks].filter(([, t]) => of.has(t.target))) }
        propose(proposalsIn(some, text, story), told)
      }
      for (const again of batchesOf(lost, story, size.compare / 2)) await take(again, 1)
      return
    }
    propose(proposalsIn(batch, text, story), targetsIn(batch))
  }
  await inTurn(batchesOf(rest, story, size.compare), size.atOnce, batch => take(batch))
}
