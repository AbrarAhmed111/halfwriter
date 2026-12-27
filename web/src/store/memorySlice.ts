import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Message, Talk } from '@/utils/types'

/** The conversation beside the page. */
export const CHAT = 'chat'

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
  /** Part of the input that was kept ready for the next request, at a little more than the price. */
  written: number
  /** Stopped by the author or broken off, an answer is paid for all the same. No AI says how much, so it is an estimate. */
  outcome: 'done' | 'cut' | 'stopped' | 'broken'
  /** Keys and models that were tried, this one included. */
  tries: number
  /** Until the first word, and in all. */
  firstMs: number | null
  totalMs: number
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

/** An answer on its way in. It joins its conversation when it is whole, so nothing is saved word by word. */
export interface Live {
  message: Message
  /** What is going on, for as long as there are no words yet. */
  stage: string
}

/** Names an answer on its way in by its story and its conversation. */
export const liveKey = (project: string, talk: string) => `${project}/${talk}`

export interface MemoryState {
  /** Whose stories these are. Null when signed out, undefined until that is known. */
  owner?: string | null
  talks: Record<string, Talk[]>
  live: Record<string, Live>
  runs: Record<string, Run[]>
  indexing: Record<string, Indexing>
  /** Messages whose news for the story is being worked out right now. */
  looking: Record<string, true>
}

const initialState: MemoryState = { talks: {}, live: {}, runs: {}, indexing: {}, looking: {} }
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
    /** Takes a message and everything after it out, so its question can be asked again. */
    untold(state, { payload }: PayloadAction<{ project: string; talk: string; from: string }>) {
      const talk = state.talks[payload.project]?.find(t => t.id === payload.talk)
      const index = talk?.messages.findIndex(m => m.id === payload.from) ?? -1
      if (!talk || index < 0) return
      talk.messages = talk.messages.map((m, i) => (i < index ? m : { id: m.id, from: m.from, text: [], cites: [], gone: true, ...(m.found?.state === 'ignored' && { found: m.found }) }))
      // What the author didn't want saved isn't offered again, even when the question is asked anew.
      talk.at = Date.now()
    },
    liveSet(state, { payload }: PayloadAction<{ project: string; talk: string; live?: Live }>) {
      const key = liveKey(payload.project, payload.talk)
      if (payload.live) state.live[key] = payload.live
      else delete state.live[key]
    },
    ran(state, { payload }: PayloadAction<{ project: string; run: Run }>) {
      state.runs[payload.project] = [payload.run, ...(state.runs[payload.project] ?? [])].slice(0, RUNS)
    },
    looked(state, { payload }: PayloadAction<{ id: string; busy: boolean }>) {
      if (payload.busy) state.looking[payload.id] = true
      else delete state.looking[payload.id]
    },
    indexed(state, { payload }: PayloadAction<{ project: string; state: Indexing }>) {
      state.indexing[payload.project] = payload.state
    },
  },
})

export const memory = memorySlice.actions
export default memorySlice.reducer
