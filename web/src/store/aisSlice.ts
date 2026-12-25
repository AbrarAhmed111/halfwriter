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
  type Used,
} from '@/utils/ais'
import { uid } from '@/utils/text'

/** The writer’s AIs and keys. Saved in this browser, apart from their stories. */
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
      if (!keys.some(k => k.secret === key.secret)) keys.splice(index, 0, key)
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
        .filter(k => k && typeof k.id === 'string' && typeof k.secret === 'string')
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
