import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Made } from '@/utils/ais'
import type { Basis } from '@/utils/types'
import { memory } from './memorySlice'

/** One line of a talk with a character. */
export interface Said {
  id: string
  from: 'you' | 'them'
  text: string
  /** Something they said that they can't know, as the story has it. */
  slip?: string
  /** What they had to go on for this, best first. */
  basis?: Basis[]
  failed?: boolean
  /** It stopped before it was done. */
  cut?: boolean
  ai?: Made
}

/** The one talk that is open. It is never saved, and it is gone when the author leaves it. */
export interface Meet {
  /** Stands for the person and the moment. Someone in chapter 3 isn't who they are in chapter 20. */
  key: string
  lines: Said[]
  busy?: boolean
}

export interface LivingState {
  /** Stories whose new pages are being held against the notes, and how far that is. */
  notices: Record<string, { done: number; total: number } | undefined>
  meet?: Meet
}

const initialState: LivingState = { notices: {} }

const livingSlice = createSlice({
  name: 'living',
  initialState,
  reducers: {
    noticeSet(state, { payload }: PayloadAction<{ project: string; run?: { done: number; total: number } }>) {
      state.notices[payload.project] = payload.run
    },
    /** Opens a talk, with whatever is said of it already. Another one that was open is forgotten. */
    meetSet(state, { payload }: PayloadAction<Meet | undefined>) {
      state.meet = payload
    },
    said(state, { payload }: PayloadAction<{ key: string; lines: Said[] }>) {
      if (state.meet?.key !== payload.key) state.meet = { key: payload.key, lines: [] }
      state.meet!.lines.push(...payload.lines)
      state.meet!.busy = true
    },
    lineSet(state, { payload }: PayloadAction<{ key: string; id: string; change: Partial<Said> }>) {
      const line = state.meet?.key === payload.key && state.meet.lines.find(l => l.id === payload.id)
      if (line) Object.assign(line, payload.change)
    },
    /** Takes back everything from this line on. */
    cutFrom(state, { payload }: PayloadAction<{ key: string; id: string }>) {
      if (state.meet?.key !== payload.key) return
      const at = state.meet.lines.findIndex(l => l.id === payload.id)
      if (at >= 0) state.meet.lines = state.meet.lines.slice(0, at)
    },
    quiet(state, { payload }: PayloadAction<string>) {
      if (state.meet?.key === payload) delete state.meet.busy
    },
  },
  // Another writer sits down. Nothing of the last one stays.
  extraReducers: builder => builder.addCase(memory.turned, () => initialState),
})

export const living = livingSlice.actions
export default livingSlice.reducer
