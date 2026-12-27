import { ais } from '@/store/aisSlice'
import store from '@/store/store'
import { routeFor, type AiId, type Failure } from '@/utils/ais'
import { signInToken } from '@/utils/writer'
import { embedderFor, embedders, embedProblem, isStuck } from './embedders'

/** Null while searching by meaning is off, or no connected AI can do it. */
export function meaningModel() {
  const { ais: mine, desk, memory } = store.getState()
  if (!desk.prefs.meaning || !memory.owner) return null
  const id = embedderFor(mine, desk.prefs)
  return id ? `${id}/${embedders[id]}` : null
}

export class EmbedError extends Error {
  constructor(
    message: string,
    /** This AI won't manage it soon, so another one should. */
    readonly stuck = false,
  ) {
    super(message)
  }
}

/** What finding by meaning took. It serves all stories at once, so it belongs to none. */
function noteEmbedding(provider: AiId, model: string, input: number, tries: number, totalMs: number) {
  const { owner } = store.getState().memory
  if (!owner) return
  import('./cloud')
    .then(({ memoryCloud }) => memoryCloud(owner).log('meaning', {
      job: 'meaning', provider, model: model.slice(provider.length + 1), input, output: 0, cached: 0, written: 0, context: 0, saved: 0, cost: null,
      relevance: null, outcome: 'done', tries, firstMs: null, totalMs, sent: [],
    }))
    .catch(error => console.error('Usage was not saved:', error))
}

/** Vectors as the database takes them, one for each text. */
export async function embed(texts: string[], purpose: 'query' | 'passage', signal: AbortSignal, by?: AiId) {
  const { ais: mine, desk } = store.getState()
  const id = by ?? embedderFor(mine, desk.prefs)
  if (!id) throw new EmbedError('Connect an AI that can search by meaning.')
  const ai = routeFor(mine, id, desk.prefs.localOnly).find(stop => stop.provider === id)
  if (!ai) throw new EmbedError(embedProblem(id, []), true)
  const token = ai.keys.some(key => 'sealed' in key) ? await signInToken(signal) : null
  const began = Date.now()
  const response = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL}/api/writer/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ ai, texts, purpose }),
    signal,
  })
  if (!response.ok) throw new EmbedError('We couldn’t reach HalfWriter’s server.')
  const reply: { model: string | null; vectors: number[][]; tokens: number; failures: Failure[] } = await response.json()
  reply.failures.forEach(f => store.dispatch(ais.keyFailed({ ...f, now: Date.now() })))
  if (!reply.model) throw new EmbedError(embedProblem(id, reply.failures), isStuck(reply.failures))
  noteEmbedding(id, reply.model, reply.tokens, reply.failures.length + 1, Date.now() - began)
  return { model: reply.model, vectors: reply.vectors.map(v => `[${v.join()}]`), tokens: reply.tokens }
}

const asked = new Map<string, string>()

/** The vector of a question. Asking the same thing twice costs nothing. */
export async function meaningOf(text: string, model: string, signal: AbortSignal) {
  const words = text.trim().slice(0, 2_000)
  const key = `${model} ${words}`
  let vector = asked.get(key)
  if (!vector) {
    const reply = await embed([words], 'query', signal)
    if (reply.model !== model) return null
    vector = reply.vectors[0]
  }
  asked.delete(key)
  asked.set(key, vector)
  if (asked.size > 60) asked.delete(asked.keys().next().value!)
  return vector
}
