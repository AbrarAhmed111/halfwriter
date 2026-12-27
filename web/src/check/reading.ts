import { notifyOops } from '@/components/ui/toast'
import { desk } from '@/store/deskSlice'
import store from '@/store/store'
import type { Made } from '@/utils/ais'
import { compose, WriterError, type Job } from '@/utils/writer'

const { dispatch, getState } = store

/**
 * Readings of a whole story by an AI, one at a time for each story. They go on while the writer is on another page, and
 * end when the story is gone or another writer sits down. `name` keeps their progress apart from other readings.
 */
export function readings(name = '') {
  const running = new Map<string, AbortController>()
  const key = (project: string) => name + project
  return {
    key,
    busy: (project: string) => running.has(project),
    stop: (project: string) => running.get(project)?.abort(),
    say: (project: string, done: number, total: number) =>
      void dispatch(desk.checkSet({ project: key(project), check: { done, total } })),
    async run(project: string, work: (signal: AbortSignal) => Promise<void>) {
      if (running.has(project)) return
      const stop = new AbortController()
      const { signal } = stop
      running.set(project, stop)
      const user = getState().memory.owner
      const unsubscribe = store.subscribe(() => {
        if (getState().memory.owner !== user || !getState().library.projects[project]) stop.abort()
      })
      try {
        await work(signal)
      } catch (error) {
        if (signal.aborted) return
        if (!(error instanceof WriterError)) console.error('The story could not be read:', error)
        notifyOops(error instanceof WriterError ? error.message : 'Something went wrong. Try again.')
      } finally {
        unsubscribe()
        running.delete(project)
        dispatch(desk.checkSet({ project: key(project) }))
      }
    },
  }
}

/** Asks about one part. `show` gets the whole lines each time there are more of them, and everything at the end. */
export async function askPart(
  job: Job,
  { project, signal, show }: { project: string; signal: AbortSignal; show: (text: string, ai?: Made) => void },
) {
  let read = 0
  const made = await compose(job, {
    project,
    signal,
    onText: (soFar, by) => {
      const upTo = soFar.lastIndexOf('\n') + 1
      // Shorter than before means another AI took over and starts from the top.
      if (upTo > read) show(soFar.slice(0, upTo), by)
      read = upTo
    },
  })
  if (!made || signal.aborted) return null
  show(made.text, made.ai)
  return made
}
