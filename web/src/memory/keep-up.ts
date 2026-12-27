import { anyConnected } from '@/store/aisSlice'
import store from '@/store/store'
import type { Project } from '@/utils/types'

/** A part of a story that was left counts as finished sooner than the one that is open. */
const LEFT = 30_000
const OPEN = 10 * 60_000
/** After an AI couldn't do it, for whatever reason. */
const AGAIN = 10 * 60_000

interface Work {
  /** Names the work, so that two tabs with the same story don't both pay for it. */
  name: string
  /** Whether the author agreed to it. */
  on: (project: Project) => boolean
  /** The parts it is done for, each with what changes when its words do. */
  parts: (project: Project) => { id: string; of: unknown }[]
  /** The part that is being written now. */
  open: (project: Project) => string | undefined
  /** Parts that have to be done, or done again. */
  wanted: (project: Project) => string[]
  /** Does those that are due. */
  run: (due: (id: string) => boolean, signal: AbortSignal) => Promise<void>
}

/**
 * Keeps something an AI made of a story up to date for as long as it is open. Waits until writing pauses, or the same
 * page would be paid for again and again. Returns how to stop it.
 */
export function keepUp(project: string, { name, on, parts, open, wanted, run }: Work) {
  const control = new AbortController()
  /** When each part last changed. */
  const changed = new Map<string, number>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let busy = false
  let rest = 0
  let last: Project | undefined
  const story = () => store.getState().library.projects[project] as Project | undefined

  const due = (id: string) => {
    const now = story()
    return Math.max(rest, (changed.get(id) ?? 0) + (now && open(now) === id ? OPEN : LEFT))
  }
  const plan = () => {
    clearTimeout(timer)
    const now = story()
    if (busy || control.signal.aborted || !now || !on(now) || !anyConnected(store.getState().ais)) return
    const all = wanted(now)
    if (all.length) timer = setTimeout(work, Math.max(1_000, Math.min(...all.map(due)) - Date.now()))
  }
  const work = async () => {
    busy = true
    const job = () => run(id => due(id) <= Date.now(), control.signal)
    try {
      if (navigator.locks) await navigator.locks.request(`halfwriter-${name}-${project}`, { ifAvailable: true }, lock => (lock ? job() : void (rest = Date.now() + LEFT)))
      else await job()
    } catch (error) {
      console.error(`Keeping up the ${name} has to wait:`, error)
      rest = Date.now() + AGAIN
    }
    busy = false
    // An AI that says nothing must not be asked without end.
    rest = Math.max(rest, Date.now() + 5_000)
    plan()
  }
  const look = () => {
    const now = story()
    if (now === last) return
    const first = !last
    const before = new Map(last ? parts(last).map(p => [p.id, p.of]) : [])
    if (now) for (const { id, of } of parts(now)) if (before.get(id) !== of) changed.set(id, first ? 0 : Date.now())
    last = now
    plan()
  }
  look()
  const unsubscribe = store.subscribe(look)
  return () => {
    control.abort()
    clearTimeout(timer)
    unsubscribe()
  }
}
