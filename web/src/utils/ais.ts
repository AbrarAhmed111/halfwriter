/**
 * The AIs a writer can connect, and what to do when one of their keys stops
 * working. A key stays in this browser or, sealed, in the writer’s account, and goes
 * along with each request.
 */

import type { Prefs } from '@/store/deskSlice'

export type AiId =
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'groq'
  | 'mistral'
  | 'cerebras'
  | 'cohere'
  | 'openrouter'
  | 'ollama'
  | 'lmstudio'

export interface AiInfo {
  id: AiId
  name: string
  by: string
  /** Whose website the key comes from. */
  account?: string
  /** Runs on the writer’s own computer, at this address, and needs no key. */
  start?: string
  model: string
  /** Where its keys are made. */
  keys?: string
  /** Tried when no key works on the main model. */
  backup: string
}

export const aiList: AiInfo[] = [
  { id: 'anthropic', name: 'Claude', by: 'Anthropic', account: 'Anthropic', model: 'claude-opus-5-6', backup: 'claude-sonnet-5-6', keys: 'https://console.anthropic.com/settings/keys' },
  { id: 'openai', name: 'ChatGPT', by: 'OpenAI', account: 'OpenAI', model: 'gpt-4o-mini', backup: 'gpt-6-luna', keys: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', name: 'Gemini', by: 'Google', account: 'Google', model: 'gemini-2.5-flash-lite', backup: 'gemini-3.5-flash-lite', keys: 'https://aistudio.google.com/apikey' },
  { id: 'groq', name: 'Groq', by: 'Open models, very fast', account: 'Groq', model: 'openai/gpt-oss-20b', backup: 'openai/gpt-oss-120b', keys: 'https://console.groq.com/keys' },
  { id: 'mistral', name: 'Mistral', by: 'Mistral AI', account: 'Mistral', model: 'mistral-small-latest', backup: '', keys: 'https://console.mistral.ai/api-keys' },
  { id: 'cerebras', name: 'Cerebras', by: 'Open models, very fast', account: 'Cerebras', model: 'qwen-3.8-27b', backup: '', keys: 'https://cloud.cerebras.ai' },
  { id: 'cohere', name: 'Cohere', by: 'Command models', account: 'Cohere', model: 'command-a-03-2025', backup: '', keys: 'https://dashboard.cohere.com/api-keys' },
  { id: 'openrouter', name: 'OpenRouter', by: 'Many AIs with one key', account: 'OpenRouter', model: 'openrouter/auto', backup: '', keys: 'https://openrouter.ai/settings/keys' },
  { id: 'ollama', name: 'Ollama', by: 'Free, on your own computer', start: 'localhost:11434', model: 'llama3.2', backup: '' },
  { id: 'lmstudio', name: 'LM Studio', by: 'Free, on your own computer', start: 'localhost:1234', model: '', backup: '' },
]

export const aiOf = (id: AiId) => aiList.find(a => a.id === id)!

/** The ones most writers want, by what matters to them. */
export const aiGroups: { title: string; hint: string; ids: AiId[] }[] = [
  { title: 'Start free', hint: 'A free key is enough to begin, within daily limits.', ids: ['gemini', 'groq'] },
  { title: 'Best quality', hint: 'You pay the AI company for what you use.', ids: ['anthropic', 'openai'] },
  { title: 'On my computer', hint: 'Free, and your writing never leaves it. Needs a strong computer.', ids: ['ollama', 'lmstudio'] },
]

export const otherAis = aiList.map(a => a.id).filter(id => !aiGroups.some(g => g.ids.includes(id)))

export const MAX_KEYS = 20

/** Why a key is sitting out, and until when. No end means until it is replaced. */
export interface Rest {
  state: 'empty' | 'daily' | 'resting' | 'missing' | 'wrong'
  until: number | null
}

/** Stands for every model in a key’s rests. */
export const EVERY_MODEL = '*'

/** A key sealed by the server and kept in an account. Only the server can open it. */
export interface SavedKey {
  user: string
  sealed: string
  last4: string
  fingerprint: string
  created_at: string
}

/** A saved key as the account lists it. */
export interface KeyRow extends Omit<SavedKey, 'user'> {
  id: string
  provider: AiId
}

/** Has exactly one of secret, for a key kept in this browser, and saved. */
export interface ApiKey {
  id: string
  secret?: string
  saved?: SavedKey
  /** It has answered at least once. */
  worked?: boolean
  /** By model, because most limits are counted per model. */
  rests: Record<string, Rest>
}

export interface AiAccess {
  keys: ApiKey[]
  address?: string
  /** Unset means the AI’s usual one. */
  model?: string
  backup?: string
}

export type Ais = Partial<Record<AiId, AiAccess>>

/** The last four characters, to tell keys apart. */
export const endOf = (key: ApiKey) => key.saved?.last4 ?? key.secret!.slice(-4)

/** The keys that only this browser has. */
export const browserKeys = (ais: Ais) =>
  aiList.flatMap(({ id }) =>
    (ais[id]?.keys ?? []).filter(k => !k.saved).map(key => ({ ai: id, key })),
  )

export const modelsOf = (id: AiId, access?: AiAccess) => ({
  model: access?.model || aiOf(id).model,
  backup: access?.backup ?? aiOf(id).backup,
})

export const isConnected = (id: AiId, access?: AiAccess) =>
  aiOf(id).start
    ? Boolean(access?.address && modelsOf(id, access).model)
    : Boolean(access?.keys.length)

const isOver = (rest: Rest, now: number) => rest.until !== null && rest.until <= now

const severity: Rest['state'][] = ['wrong', 'empty', 'daily', 'missing', 'resting']

export type KeyState = Rest['state'] | 'ok' | 'new'

/** The one thing worth showing about a key right now. */
export function keyState(key: ApiKey, now: number): KeyState {
  const active = Object.values(key.rests)
    .filter(r => !isOver(r, now))
    .map(r => r.state)
  return severity.find(s => active.includes(s)) ?? (key.worked ? 'ok' : 'new')
}

const MINUTE = 60_000

/** Until when a key rests, or null when that isn’t worth saying. */
export function restLabel(key: ApiKey, now: number, locale?: string) {
  const state = keyState(key, now)
  if (state !== 'resting' && state !== 'daily') return null
  const until = Math.min(
    ...Object.values(key.rests)
      .filter(r => r.state === state && !isOver(r, now))
      .map(r => r.until ?? Infinity),
  )
  if (state === 'resting' && until - now <= 1.5 * MINUTE) return 'Resting for a minute'
  const end = new Date(until)
  const time = end.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  const today = end.toDateString() === new Date(now).toDateString()
  // No rest is longer than a day.
  return state === 'resting'
    ? `Resting until ${today ? time : `tomorrow at ${time}`}`
    : `Daily limit, next try ${today ? '' : 'tomorrow '}at ${time}`
}

/** Why this key can’t be added, or null when it can. */
export function cantAdd(access: AiAccess | undefined, secret: string) {
  const next = secret.trim()
  if (!next) return 'Paste a key first'
  if (access?.keys.some(k => k.secret === next)) return 'You already added that key'
  if ((access?.keys.length ?? 0) >= MAX_KEYS) return `That’s all ${MAX_KEYS} keys. Remove one first`
  return null
}

export interface RouteStop {
  provider: AiId
  model: string
  backup: string
  address: string
  keys: ({ id: string; resting: Record<string, number> } & ({ secret: string } | { sealed: string }))[]
}

/** Every AI, the ones named first and the others after them as they are listed here. */
const inOrder = (order: string[]) =>
  [...new Set([...order, ...aiList.map(a => a.id)])].flatMap(id => aiList.find(a => a.id === id) ?? [])

/** The AIs that can be asked, in the order to ask them. */
export const usableOf = (ais: Ais, order: string[], localOnly: boolean) =>
  inOrder(order).filter(a => isConnected(a.id, ais[a.id]) && (!localOnly || a.start))

/**
 * What to save once the usable AIs stand in this order. Jobs done by the one on top go to the
 * new one there, and jobs the writer gave to another AI stay with it.
 */
export function rearranged(
  ais: Ais,
  { models, order, localOnly }: Pick<Prefs, 'models' | 'order' | 'localOnly'>,
  next: AiId[],
): Pick<Prefs, 'models' | 'order'> {
  const all = [models.writing, ...order]
  const before = usableOf(ais, all, localOnly).map(a => a.id)
  const connected = usableOf(ais, all, false).map(a => a.id)
  // AIs that are off for now keep their places between the others.
  const queue = [...next]
  const jobFor = (ai: string) =>
    ai === before[0] || !connected.some(id => id === ai) ? next[0] : ai
  return {
    order: connected.map(id => (before.includes(id) ? queue.shift()! : id)),
    models: {
      // Searching by meaning stays put, because another AI would have to read every story again.
      ...models,
      writing: jobFor(models.writing),
      analysis: jobFor(models.analysis),
      continuity: jobFor(models.continuity),
    },
  }
}

/** The AIs to try, in order, with the keys the server may use for this request. */
export function routeFor(
  ais: Ais,
  first: string,
  localOnly: boolean,
  now = Date.now(),
  /** Who takes over from the first. */
  order: string[] = [],
): RouteStop[] {
  return usableOf(ais, [first, ...order], localOnly)
    .map(a => {
      const access = ais[a.id]!
      return {
        provider: a.id,
        ...modelsOf(a.id, access),
        address: access.address ?? '',
        keys: access.keys
          .filter(k => keyState(k, now) !== 'wrong')
          // Two devices can add past the limit, and the server refuses the whole request.
          .slice(0, MAX_KEYS)
          .map(k => ({
            id: k.id,
            ...(k.saved ? { sealed: k.saved.sealed } : { secret: k.secret! }),
            resting: Object.fromEntries(
              Object.entries(k.rests)
                .filter(([, r]) => r.until !== null && !isOver(r, now))
                .map(([model, r]) => [model, Math.ceil((r.until! - now) / 1000)]),
            ),
          })),
      }
    })
    .filter(stop => stop.keys.length > 0 || aiOf(stop.provider).start)
}

export interface Used {
  provider: AiId
  key: string
  model: string
}

/** Which AI made something. */
export type Made = Pick<Used, 'provider' | 'model'>

/** A key, model or AI that didn’t work, as the server reports it. */
export interface Failure extends Used {
  reason: string
  state: Rest['state'] | null
  rest: number | null
  /** The whole AI can’t be reached, so its other keys would fail too. */
  outage?: boolean
}

const why = (f: Failure) =>
  ({
    out_of_balance: 'is out of balance',
    daily_limit: 'reached its limit for today',
    rate_limit_or_quota: 'is busy',
    provider_server_error: 'is having trouble',
    invalid_api_key: 'was refused',
    model_or_endpoint_not_found: `couldn’t find ${f.model}`,
    network_or_timeout: 'isn’t answering',
    refusal: 'wouldn’t answer that',
    bad_request: 'couldn’t take that request',
    local_off: 'only works on your own computer',
    bad_address: 'has an address that isn’t on this computer',
    unreadable_key: 'has to be added again',
  })[f.reason] ?? 'didn’t answer'

/** Tells the writer what stopped and what took over. Null when nothing did. */
export function switchNote(failures: Failure[], used: Used, ais: Ais) {
  const same = failures.filter(f => f.provider === used.provider)
  const failure = same[same.length - 1] ?? failures[0]
  if (!failure) return null
  const { name } = aiOf(failure.provider)
  if (!same.length) return `${name} ${why(failure)}. Using ${aiOf(used.provider).name}.`
  if (failure.key === used.key || failure.model !== used.model)
    return `${name} ${why(failure)}. Using ${used.model}.`
  const number = (id: string) =>
    (ais[used.provider]?.keys.findIndex(k => k.id === id) ?? -1) + 1
  return `${name} key ${number(failure.key)} ${why(failure)}. Using key ${number(used.key)}.`
}

const settle = {
  empty: 'All your keys have run out. Add another one in Settings.',
  busy: 'Your co-writer is busy right now. Try again in a minute.',
  wrong: 'Your key didn’t work. Check it in Settings.',
  mixed: 'None of your AIs could answer. Check your keys in Settings.',
  unreadable: 'Your saved key can’t be opened. Remove it in Settings and add it again.',
}

const kindOf: Record<string, keyof typeof settle> = {
  out_of_balance: 'empty',
  daily_limit: 'empty',
  rate_limit_or_quota: 'busy',
  provider_server_error: 'busy',
  unknown_error: 'busy',
  invalid_output: 'busy',
  invalid_api_key: 'wrong',
  unreadable_key: 'unreadable',
}

/** What to do now that nothing could answer. */
export function failureMessage(failures: Failure[]) {
  const [first] = failures
  if (!first) return settle.wrong
  const kinds = new Set(failures.map(f => kindOf[f.reason] ?? `${f.reason} ${f.provider}`))
  if (kinds.size > 1) return settle.mixed
  const kind = kindOf[first.reason]
  if (kind) return settle[kind]
  const { name, start } = aiOf(first.provider)
  switch (first.reason) {
    case 'model_or_endpoint_not_found':
      return `${name} doesn’t have a model called ${first.model}. Change it in Settings.`
    case 'network_or_timeout':
      return start
        ? `${name} isn’t answering. Check that it’s open on your computer.`
        : `${name} isn’t answering. Try again in a minute.`
    case 'refusal':
      return `${name} wouldn’t answer that. Try asking another way.`
    case 'bad_request':
      return `${name} couldn’t take that request. Try something shorter.`
    case 'local_off':
      return `${name} only works when HalfWriter runs on your own computer.`
    case 'bad_address':
      return `${name} has to be on this computer. Check its address in Settings.`
    default:
      return settle.busy
  }
}
