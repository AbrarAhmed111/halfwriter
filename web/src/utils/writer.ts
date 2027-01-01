import { notify } from '@/components/ui/toast'
import { ais, anyConnected } from '@/store/aisSlice'
import type { Mode } from '@/edit/types'
import type { Gathered } from '@/memory/gather'
import { memory, type Run } from '@/store/memorySlice'
import store from '@/store/store'
import { aiList, failureMessage, isConnected, routeFor, switchNote, type Failure, type Made, type Used } from './ais'
import { wait, type ActionId } from './cowriter'

const server = process.env.NEXT_PUBLIC_BASE_URL

export type Job =
  | { task: 'chat' | 'plan'; text: string; read: Gathered; history: Turn[]; /** Changes to the pages can be shown. */ pages?: boolean; /** What the author tells can be offered to be saved. */ tells?: boolean; /** New text for the book can be written on request. */ writes?: boolean }
  | { task: 'draft'; text: string; idea?: string; /** What it has written so far. */ context: string; read: Gathered; history: Turn[] }
  | { task: 'check'; text: string; read: Gathered }
  | { task: 'lines'; read: Gathered; idea?: string; avoid: string[] }
  | { task: 'read' | 'bible' | 'match' | 'veil' | 'sift' | 'compare' | 'told' | 'conflicts' | 'verify' | 'notice' | 'review' | 'scene' | 'leak'; context: string }
  | { task: 'meet'; context: string; text: string; history: Turn[]; read: Gathered }
  | { task: 'summary'; text: string }
  | { task: 'edit'; mode: Mode; text: string; context: string; idea: string; read: Gathered; avoid: string[]; asked?: boolean }
  | { task: 'rewrite'; text: string; action: Exclude<ActionId, 'ask'>; read: Gathered; avoid: string[] }

export interface Turn {
  role: 'user' | 'assistant'
  content: string
}

type WriterEvent =
  | ({ type: 'failed' } & Failure)
  | ({ type: 'using'; /** About how much it was sent. */ input?: number } & Used)
  | { type: 'text'; text: string }
  | { type: 'restart' }
  | {
      type: 'read'
      sent: { id: string; tokens: number; short: boolean }[]
      left: { id: string; why: string }[]
      budget: number
      window: number
    }
  | { type: 'done'; cut: boolean; usage?: Pick<Run, 'input' | 'output' | 'cached' | 'context' | 'saved' | 'cost'> & Partial<Pick<Run, 'written'>> }
  | { type: 'error' }

/** Something the writer can act on, in words to show them. */
export class WriterError extends Error {
  constructor(
    message: string,
    /** The connection was at fault, so another try may work and Settings can't help. */
    readonly passing = false,
    /** All that is missing is an AI to ask. */
    readonly missing = false,
  ) {
    super(message)
  }
}

const problems = {
  none: 'Connect an AI first.',
  local: 'Online AIs are turned off. Connect Ollama or LM Studio in Settings.',
  server: 'We couldn’t reach HalfWriter’s server. Check your connection and try again.',
  settings: 'Your AI settings or your text didn’t fit. Check your models in Settings.',
  signIn: 'Sign in again to use your saved keys.',
  busy: 'That was a lot at once for HalfWriter’s server. Your keys are fine. Wait a minute, then try again.',
  long: 'That was too much text to send at once. Try a smaller part.',
}

const unreachable = () => new WriterError(problems.server, true)

/** Waits before asking a server again that is starting up or lost for a moment. */
const TRIES = [300, 1_200]
/** What a proxy says while there is nothing behind it. */
const AWAY = [502, 503, 504]
/** The longest the server may ask us to hold on before the writer hears of it. */
const HOLD_ON = 3

/** How long to wait for the sign-in, which may have to be renewed first. */
const SIGN_IN_WAIT = 8_000

/** The sign-in token. The client can't be told to stop or hurry, so the wait is cut short here. */
export async function signInToken(signal: AbortSignal) {
  signal.throwIfAborted()
  let timer: ReturnType<typeof setTimeout> | undefined
  let stop = () => {}
  const givenUp = new Promise<never>((_, fail) => {
    stop = () => fail(signal.reason)
    signal.addEventListener('abort', stop)
    timer = setTimeout(() => fail(unreachable()), SIGN_IN_WAIT)
  })
  // The account's client is bigger than the writing page needs for browser keys.
  const asked = import('@/lib/supabaseClient').then(m => m.supabase.auth.getSession())
  try {
    const { data, error } = await Promise.race([asked, givenUp])
    if (data.session) return data.session.access_token
    throw error?.name === 'AuthRetryableFetchError' ? unreachable() : new WriterError(problems.signIn)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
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

/** Sent next to a question without being looked up for it. */
const GIVEN = /^(?:who-|more-|(?:place|bonds|plan|questions|outline|record|voice)$)/
/** A story that is being brought in has no name yet. */
const UNNAMED = 'import'

/** Notes what an answer took and what it was given, here and in the account of a writer who has one. */
function note(
  project: string,
  job: Job,
  ai: Made,
  usage: NonNullable<Extract<WriterEvent, { type: 'done' }>['usage']> & Pick<Run, 'outcome' | 'tries' | 'firstMs' | 'totalMs'>,
  given?: Extract<WriterEvent, { type: 'read' }>,
) {
  const pieces = 'read' in job ? job.read.pieces : []
  const why = 'read' in job ? job.read.why : {}
  const of = (id: string) => pieces.find(p => p.id === id)
  const name = (id: string) => (of(id)?.name ?? id).replace(/\s*\[[\w-]+\]\s*/g, ' ').trim()
  const looked = (given?.sent ?? []).flatMap(s => (of(s.id)?.tier === 'found' && !GIVEN.test(s.id) ? [of(s.id)!.score] : []))
  const run: Run = {
    at: Date.now(),
    job: job.task === 'rewrite' ? job.action : job.task === 'edit' ? job.mode : job.task,
    ...ai,
    written: 0,
    ...usage,
    relevance: looked.length ? looked.reduce((sum, s) => sum + s, 0) / looked.length : null,
    budget: given?.budget ?? 0,
    window: given?.window ?? 0,
    sent: (given?.sent ?? []).map(s => ({ ...s, short: Boolean(s.short), name: name(s.id), why: why[s.id] ?? '' })),
    left: (given?.left ?? []).map(l => ({ ...l, name: name(l.id) })),
  }
  if (project) store.dispatch(memory.ran({ project, run }))
  const { owner } = store.getState().memory
  if (owner)
    import('@/memory/cloud')
      .then(cloud => cloud.memoryCloud(owner).log(project || UNNAMED, run))
      .catch(error => console.error('Usage was not saved:', error))
}

/** Sends a request, again after a moment when nobody was there to take it. */
async function reach(url: string, init: RequestInit & { signal: AbortSignal }) {
  for (let tried = 0; ; tried++) {
    const last = tried === TRIES.length
    try {
      const response = await fetch(url, init)
      // Long work goes on by itself when the server only wants a second or two.
      const hold = response.status === 429 ? Number(response.headers.get('Retry-After')) : 0
      if (!last && hold > 0 && hold <= HOLD_ON) {
        await wait(hold * 1_000, init.signal)
        init.signal.throwIfAborted()
        continue
      }
      if (last || !AWAY.includes(response.status)) return response
    } catch (error) {
      if (last || init.signal.aborted) throw error
    }
    await wait(TRIES[tried], init.signal)
    init.signal.throwIfAborted()
  }
}

/**
 * Has the co-writer do something, showing the words as they come. Moves across the
 * writer's keys and AIs as they fail. Null when it was stopped.
 */
export async function compose(
  /** A function when finding what to send takes a moment. It isn't called without an AI. */
  asked: Job | (() => Promise<Job>),
  {
    project,
    onText,
    onStage,
    onRead,
    signal,
    only,
  }: {
    project: string
    /** Also told which AI is writing. */
    onText: (soFar: string, ai?: Made) => void
    /** Told whose turn it is before there are words, and who couldn't do it. */
    onStage?: (next: Made, failed?: Failure) => void
    /** Told what the AI was given to read, with its first words. */
    onRead?: (given: Extract<WriterEvent, { type: 'read' }>) => void
    signal: AbortSignal
    /** The one AI to ask, for work that has to stay in one hand. Its other keys may still take over. */
    only?: Made
  },
): Promise<{ text: string; cut: boolean; ai?: Made } | null> {
  const { ais: mine, desk } = store.getState()
  if (!anyConnected(mine)) throw new WriterError(problems.none, false, true)
  const { localOnly, models, order } = desk.prefs
  if (localOnly && !aiList.some(a => a.start && isConnected(a.id, mine[a.id])))
    throw new WriterError(problems.local, false, true)
  const job = typeof asked === 'function' ? await asked() : asked
  if (signal.aborted) return null
  const thinking = job.task !== 'lines' && job.task !== 'draft' && job.task !== 'rewrite' && job.task !== 'edit'
  // The AI that writes is at the top of the list in Settings.
  const whole = routeFor(mine, thinking ? models.analysis : models.writing, localOnly, Date.now(), [
    models.writing,
    ...order,
  ])
  const route = only
    ? whole.filter(stop => stop.provider === only.provider).map(stop => ({ ...stop, model: only.model, backup: '' }))
    : whole
  if (!route.length) throw new WriterError(failureMessage([]))

  let text = ''
  let ai: Made | undefined
  let given: Extract<WriterEvent, { type: 'read' }> | undefined
  const failures: Failure[] = []
  let began = Date.now()
  let first: number | null = null
  let sentAbout = 0
  let open = false
  const times = () => ({ tries: failures.length + 1, firstMs: first, totalMs: Date.now() - began })
  /** An answer nobody will finish. What came of it was paid for. */
  const lost = (outcome: 'stopped' | 'broken') => {
    if (open && ai && sentAbout)
      note(project, job, ai, { input: sentAbout, output: Math.ceil(text.length / 4), cached: 0, context: 0, saved: 0, cost: null, outcome, ...times() }, given)
    open = false
  }
  try {
    const saved = route.some(stop => stop.keys.some(key => 'sealed' in key))
    // Only saved keys need it, so browser keys never wait on the account.
    const token = saved ? await signInToken(signal) : null
    onStage?.(route[0])
    began = Date.now()
    const { read, ...rest } = { read: undefined, ...job }
    const response = await reach(`${server}/api/writer/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify({ ...rest, ...(read && { pieces: read.pieces, whole: read.whole }), ais: route }),
      signal,
    })
    if (response.status === 401) throw new WriterError(problems.signIn)
    if (response.status === 422) throw new WriterError(problems.settings)
    if (response.status === 413) throw new WriterError(problems.long, true)
    if (response.status === 429) throw new WriterError(problems.busy, true)
    if (!response.ok || !response.body) throw unreachable()
    for await (const event of readEvents(response.body)) {
      if (signal.aborted) return null
      switch (event.type) {
        case 'failed':
          failures.push(event)
          store.dispatch(ais.keyFailed({ ...event, now: Date.now() }))
          onStage?.(route.find((_, i) => i > route.findIndex(r => r.provider === event.provider)) ?? event, event)
          break
        case 'using': {
          const switched = switchNote(failures, event, store.getState().ais)
          store.dispatch(ais.keyWorked(event))
          ai = { provider: event.provider, model: event.model }
          sentAbout = event.input ?? 0
          open = true
          first = Date.now() - began
          if (switched) notify(switched)
          break
        }
        case 'text':
          text += event.text
          onText(text, ai)
          break
        case 'restart':
          lost('broken')
          text = ''
          onText(text)
          break
        case 'read':
          given = event
          onRead?.(event)
          break
        case 'done':
          open = false
          if (event.usage && ai) note(project, job, ai, { ...event.usage, outcome: event.cut ? 'cut' : 'done', ...times() }, given)
          return { text: text.trimEnd(), cut: event.cut, ai }
        case 'error':
          throw new WriterError(failureMessage(failures))
      }
    }
  } catch (error) {
    if (signal.aborted) return null
    if (error instanceof WriterError) throw error
    throw unreachable()
  } finally {
    lost(signal.aborted ? 'stopped' : 'broken')
  }
  if (signal.aborted) return null
  throw unreachable()
}
