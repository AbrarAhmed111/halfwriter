import type { Prefs } from '@/store/deskSlice'
import { aiOf, failureMessage, isConnected, usableOf, type AiId, type Ais, type Failure } from '@/utils/ais'

/** AIs that can turn text into numbers. See EMBEDDERS in llm/src/app/gateway/embeddings.py. */
export const embedders: Partial<Record<AiId, string>> = {
  openai: 'text-embedding-3-small',
  gemini: 'gemini-embedding-001',
  mistral: 'mistral-embed',
  ollama: 'nomic-embed-text',
}

/** The AI that does it: the one the writer picked, or the first that can. */
export function embedderFor(mine: Ais, prefs: Prefs): AiId | undefined {
  const able = (Object.keys(embedders) as AiId[]).filter(
    id => isConnected(id, mine[id]) && (!prefs.localOnly || id === 'ollama'),
  )
  return able.find(id => id === prefs.models.embedding) ?? able[0]
}

/** Who takes over, in the writer's own order, once these have been tried. */
export const nextEmbedder = (mine: Ais, { models, order, localOnly }: Prefs, tried: AiId[]) =>
  usableOf(mine, [models.writing, ...order], localOnly).find(a => a.id in embedders && !tried.includes(a.id))?.id

/** Failures that waiting a minute won't fix. */
const lasting = [
  'invalid_api_key', 'unreadable_key', 'out_of_balance', 'daily_limit', 'model_or_endpoint_not_found', 'local_off',
  'bad_address',
]

/**
 * Whether another AI should take over. Not for a short outage: vectors of two models can't be compared, so the
 * next one has to read every story from the start.
 */
export const isStuck = (failures: Failure[]) => failures.every(f => lasting.includes(f.reason))

/** Why it stopped, in words for the writer. No failures means every key had been refused before. */
export function embedProblem(id: AiId, failures: Failure[]) {
  const { name, account } = aiOf(id)
  // The writer can't change this model in Settings, which is what the usual message suggests.
  if (failures.length && failures.every(f => f.reason === 'model_or_endpoint_not_found'))
    return account
      ? `Your ${name} key isn’t allowed to use ${embedders[id]}. Allow it in your ${account} account, or add another key.`
      : `${name} can’t search by meaning yet. Download ${embedders[id]}, then try again.`
  return failureMessage(failures)
}
