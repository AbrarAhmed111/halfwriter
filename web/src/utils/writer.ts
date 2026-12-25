import { notify } from '@/components/ui/toast'
import { ais, anyConnected } from '@/store/aisSlice'
import store from '@/store/store'
import { aiList, failureMessage, isConnected, routeFor, switchNote, type Failure, type Used } from './ais'
import { stream, type ActionId } from './cowriter'

// Not taken from axios.ts, which would add all of axios to the writing page.
const server = process.env.NEXT_PUBLIC_BASE_URL

/** The one story with ready-made replies, for trying the app before connecting an AI. */
const SAMPLE = 'the-ashen-crown'

export type Job =
  | { task: 'chat'; text: string; context: string; history: { role: 'user' | 'assistant'; content: string }[] }
  | { task: 'lines'; context: string; idea?: string; avoid: string[] }
  | { task: 'rewrite'; text: string; action: Exclude<ActionId, 'ask'>; context: string; avoid: string[] }

type WriterEvent =
  | ({ type: 'failed' } & Failure)
  | ({ type: 'using' } & Used)
  | { type: 'text'; text: string }
  | { type: 'restart' }
  | { type: 'done'; cut: boolean }
  | { type: 'error' }

/** Something the writer can act on, in words to show them. */
export class WriterError extends Error {}

const problems = {
  none: 'Connect an AI in Settings first.',
  local: 'Online AIs are turned off. Connect Ollama or LM Studio in Settings.',
  server: 'We couldn’t reach HalfWriter’s server. Check your connection and try again.',
  settings: 'Your AI settings or your text didn’t fit. Check your models in Settings.',
}

/** One event per line, however the network happens to cut them up. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<WriterEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let held = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      held += decoder.decode(value, { stream: !done })
      const lines = held.split('\n')
      held = done ? '' : lines.pop()!
      for (const line of lines) if (line.trim()) yield JSON.parse(line)
      if (done) return
    }
  } finally {
    reader.cancel().catch(() => {})
  }
}

/**
 * Has the co-writer do something, showing the words as they come. Moves across the
 * writer's keys and AIs as they fail. Null when it was stopped.
 */
export async function compose(
  job: Job,
  {
    project,
    sample,
    onText,
    signal,
    pace,
  }: {
    project: string
    sample: () => string
    onText: (soFar: string) => void
    signal: AbortSignal
    pace?: number
  },
): Promise<{ text: string; cut: boolean; sample: boolean } | null> {
  const { ais: mine, desk } = store.getState()
  if (!anyConnected(mine)) {
    if (project !== SAMPLE) throw new WriterError(problems.none)
    const text = sample()
    return (await stream(text, onText, signal, pace)) ? { text, cut: false, sample: true } : null
  }
  const { localOnly, models } = desk.prefs
  if (localOnly && !aiList.some(a => a.start && isConnected(a.id, mine[a.id])))
    throw new WriterError(problems.local)
  const route = routeFor(mine, job.task === 'chat' ? models.analysis : models.writing, localOnly)
  if (!route.length) throw new WriterError(failureMessage([]))

  let text = ''
  const failures: Failure[] = []
  try {
    const response = await fetch(`${server}/api/writer/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...job, ais: route }),
      signal,
    })
    if (response.status === 422) throw new WriterError(problems.settings)
    if (!response.ok || !response.body) throw new WriterError(problems.server)
    for await (const event of readEvents(response.body)) {
      if (signal.aborted) return null
      switch (event.type) {
        case 'failed':
          failures.push(event)
          store.dispatch(ais.keyFailed({ ...event, now: Date.now() }))
          break
        case 'using': {
          const note = switchNote(failures, event, store.getState().ais)
          store.dispatch(ais.keyWorked(event))
          if (note) notify(note)
          break
        }
        case 'text':
          text += event.text
          onText(text)
          break
        case 'restart':
          text = ''
          onText(text)
          break
        case 'done':
          return { text: text.trimEnd(), cut: event.cut, sample: false }
        case 'error':
          throw new WriterError(failureMessage(failures))
      }
    }
  } catch (error) {
    if (signal.aborted) return null
    if (error instanceof WriterError) throw error
    throw new WriterError(problems.server)
  }
  if (signal.aborted) return null
  throw new WriterError(problems.server)
}
