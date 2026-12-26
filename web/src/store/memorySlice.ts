import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Message, Talk } from '@/utils/types'

/** One answer from an AI: what it was given of the story, why, and what it took. */
export interface Run {
  at: number
  job: string
  provider: string
  model: string
  input: number
  output: number
  /** Part of the input the AI still had ready, at a fraction of the price. */
  cached: number
  context: number
  /** Against sending the whole story each time. */
  saved: number
  /** In dollars. Null when the price of the model isn't known. */
  cost: number | null
  relevance: number | null
  budget: number
  window: number
  sent: { id: string; name: string; tokens: number; short: boolean; why: string }[]
  left: { id: string; name: string; why: string }[]
}

export interface Indexing {
  /** Pieces that can be found by meaning, and all there are. */
  done: number
  total: number
  busy: boolean
  /** Why it stopped, in words for the writer. */
  problem?: string
}

export interface MemoryState {
  /** Whose stories these are. Null when signed out, undefined until that is known. */
  owner?: string | null
  talks: Record<string, Talk[]>
  runs: Record<string, Run[]>
  indexing: Record<string, Indexing>
}

const initialState: MemoryState = { talks: {}, runs: {}, indexing: {} }
const RUNS = 20

const memorySlice = createSlice({
  name: 'memory',
  initialState,
  reducers: {
    /** Another writer sits down. Nothing of the last one stays. */
    turned: (_, action: PayloadAction<string | null>) => ({ ...initialState, owner: action.payload }),
    talksPut(state, { payload }: PayloadAction<Record<string, Talk[]>>) {
      state.talks = payload
    },
    talkPut(state, { payload }: PayloadAction<{ project: string; talk: Talk }>) {
      const talks = (state.talks[payload.project] ??= [])
      const index = talks.findIndex(t => t.id === payload.talk.id)
      if (index >= 0) talks[index] = payload.talk
      else talks.unshift(payload.talk)
    },
    talkRemoved(state, { payload }: PayloadAction<{ project: string; id: string }>) {
      state.talks[payload.project] = (state.talks[payload.project] ?? []).filter(t => t.id !== payload.id)
    },
    told(state, { payload }: PayloadAction<{ project: string; talk: string; message: Message }>) {
      const talk = state.talks[payload.project]?.find(t => t.id === payload.talk)
      if (!talk) return
      const index = talk.messages.findIndex(m => m.id === payload.message.id)
      if (index >= 0) talk.messages[index] = payload.message
      else talk.messages.push(payload.message)
      talk.at = Date.now()
    },
    ran(state, { payload }: PayloadAction<{ project: string; run: Run }>) {
      state.runs[payload.project] = [payload.run, ...(state.runs[payload.project] ?? [])].slice(0, RUNS)
    },
    indexed(state, { payload }: PayloadAction<{ project: string; state: Indexing }>) {
      state.indexing[payload.project] = payload.state
    },
  },
})

export const memory = memorySlice.actions
export default memorySlice.reducer
