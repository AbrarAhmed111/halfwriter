import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import {
  aiList,
  aiOf,
  EVERY_MODEL,
  isConnected,
  modelsOf,
  type AiAccess,
  type AiId,
  type Ais,
  type ApiKey,
  type Failure,
  type KeyRow,
  type SavedKey,
  type Used,
} from '@/utils/ais'
import { uid } from '@/utils/text'

/** The writer’s AIs and keys. Kept in this browser, apart from their stories. */
export type AisState = Ais

const initialState: AisState = {}

const aisSlice = createSlice({
  name: 'ais',
  initialState,
  reducers: {
    restored: (_, action: PayloadAction<AisState>) => action.payload,
    keyAdded: {
      prepare: (ai: AiId, secret: string) => ({
        payload: { ai, key: { id: uid('key'), secret: secret.trim(), rests: {} } as ApiKey },
      }),
      reducer(state, action: PayloadAction<{ ai: AiId; key: ApiKey }>) {
        ;(state[action.payload.ai] ??= { keys: [] }).keys.push(action.payload.key)
      },
    },
    keyRemoved(state, action: PayloadAction<{ ai: AiId; key: string }>) {
      const access = state[action.payload.ai]
      if (access) access.keys = access.keys.filter(k => k.id !== action.payload.key)
    },
    /** Puts a removed key back in its place. */
    keyPut(state, action: PayloadAction<{ ai: AiId; key: ApiKey; index: number }>) {
      const { ai, key, index } = action.payload
      const { keys } = (state[ai] ??= { keys: [] })
      // Saved keys have no secret, so only their ids can tell them apart.
      const same = (k: ApiKey) => k.id === key.id || (k.secret !== undefined && k.secret === key.secret)
      if (!keys.some(same)) keys.splice(index, 0, key)
    },
    /** The account has this key now, so the plain copy goes. */
    keySaved(state, action: PayloadAction<{ ai: AiId; id: string; saved: SavedKey }>) {
      const { ai, id, saved } = action.payload
      const { keys } = (state[ai] ??= { keys: [] })
      const key = keys.find(k => k.id === id)
      if (!key) {
        keys.push({ id, saved, rests: {} })
        return
      }
      delete key.secret
      key.saved = saved
    },
    /** Drops saved keys that belong to anyone but this writer. */
    savedKept(state, action: PayloadAction<string | null>) {
      const isKept = (k: ApiKey) => !k.saved || k.saved.user === action.payload
      for (const access of Object.values(state))
        // Even an equal list would count as a change, and be written over newer keys.
        if (!access.keys.every(isKept)) access.keys = access.keys.filter(isKept)
    },
    /** Makes the saved keys exactly the ones the account lists. */
    savedLoaded(state, action: PayloadAction<{ user: string; rows: KeyRow[] }>) {
      const { user, rows } = action.payload
      // Going through our own list skips AIs this version doesn’t know.
      for (const { id: ai } of aiList) {
        const mine = rows
          .filter(r => r.provider === ai)
          .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
        if (!state[ai] && !mine.length) continue
        const access = (state[ai] ??= { keys: [] })
        const here = new Map(access.keys.map(k => [k.id, k]))
        const listed = new Set(mine.map(r => r.id))
        access.keys = [
          ...access.keys.filter(k => !k.saved && !listed.has(k.id)),
          ...mine.map(({ id, sealed, last4, fingerprint, created_at }) => {
            const { worked, rests = {} } = here.get(id) ?? {}
            const saved = { user, sealed, last4, fingerprint, created_at }
            return { id, saved, rests, ...(worked && { worked }) }
          }),
        ]
      }
    },
    keyRetried(state, action: PayloadAction<{ ai: AiId; key: string }>) {
      const key = state[action.payload.ai]?.keys.find(k => k.id === action.payload.key)
      if (key) key.rests = {}
    },
    keyFailed(state, action: PayloadAction<Failure & { now: number }>) {
      const { provider, key: id, model, state: why, rest, outage, now } = action.payload
      const key = state[provider]?.keys.find(k => k.id === id)
      if (!key || !why) return
      if (outage && rest !== null) {
        const until = now + rest * 1000
        for (const { rests } of state[provider]!.keys) {
          const already = rests[EVERY_MODEL]
          if (!already || (already.until !== null && already.until < until))
            rests[EVERY_MODEL] = { state: why, until }
        }
        return
      }
      const whole = why === 'empty' || why === 'wrong'
      key.rests[whole ? EVERY_MODEL : model] = {
        state: why,
        until: rest === null ? null : now + rest * 1000,
      }
    },
    keyWorked(state, action: PayloadAction<Used>) {
      const { provider, key: id, model } = action.payload
      const key = state[provider]?.keys.find(k => k.id === id)
      if (!key) return
      key.worked = true
      delete key.rests[EVERY_MODEL]
      delete key.rests[model]
    },
    modelsSet(state, action: PayloadAction<{ ai: AiId; model: string; backup: string }>) {
      const { ai, model, backup } = action.payload
      const usual = aiOf(ai)
      const access = (state[ai] ??= { keys: [] })
      // Keeping the usual names unset lets them move on when the list here does.
      if (!model.trim() || model.trim() === usual.model) delete access.model
      else access.model = model.trim()
      if (backup.trim() === usual.backup) delete access.backup
      else access.backup = backup.trim()
      // What happened on a model that is no longer used says nothing about the key.
      const kept = [EVERY_MODEL, ...Object.values(modelsOf(ai, access))]
      for (const key of access.keys)
        for (const name of Object.keys(key.rests)) if (!kept.includes(name)) delete key.rests[name]
    },
    addressSet(state, action: PayloadAction<{ ai: AiId; address: string }>) {
      ;(state[action.payload.ai] ??= { keys: [] }).address = action.payload.address.trim()
    },
    disconnected(state, action: PayloadAction<AiId>) {
      delete state[action.payload]
    },
  },
})

const isSaved = (saved: unknown) =>
  ['user', 'sealed', 'last4', 'fingerprint', 'created_at'].every(
    field => typeof (saved as Record<string, unknown> | null)?.[field] === 'string',
  )

/** A browser key has a secret and a saved one has its sealed copy, never both. */
const isKey = (k: ApiKey) =>
  typeof k?.id === 'string' &&
  (k.saved === undefined ? typeof k.secret === 'string' : k.secret === undefined && isSaved(k.saved))

/** Whatever was in storage, down to the parts that make sense. */
export function cleaned(saved: unknown): AisState {
  if (!saved || typeof saved !== 'object') return {}
  const state: AisState = {}
  for (const { id } of aiList) {
    const access = (saved as Record<string, Partial<AiAccess> | undefined>)[id]
    if (!access || !Array.isArray(access.keys)) continue
    const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
    const { address, model, backup } = access
    state[id] = {
      keys: access.keys
        .filter(isKey)
        .map(k => ({ ...k, rests: k.rests ?? {} })),
      ...(text(address) !== undefined && { address }),
      ...(text(model) !== undefined && { model }),
      ...(text(backup) !== undefined && { backup }),
    }
  }
  return state
}

export const anyConnected = (state: AisState) =>
  aiList.some(a => isConnected(a.id, state[a.id]))

export const ais = aisSlice.actions
export default aisSlice.reducer
