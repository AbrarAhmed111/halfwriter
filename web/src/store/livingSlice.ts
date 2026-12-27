import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Made } from '@/utils/ais'
import { memory } from './memorySlice'

/** One line of a talk with a character. */
export interface Said {
  id: string
  from: 'you' | 'them'
  text: string
  /** Something they said that they can't know yet, as the author's notes have it. */
  slip?: string
  failed?: boolean
  /** It stopped before it was done. */
  cut?: boolean
  ai?: Made
}

export interface LivingState {
  /** Stories whose new pages are being held against the notes, and how far that is. */
  notices: Record<string, { done: number; total: number } | undefined>
  /** Talks with characters, by story, person and chapter. They last as long as the tab does. */
  meets: Record<string, Said[]>
}

const initialState: LivingState = { notices: {}, meets: {} }

const livingSlice = createSlice({
  name: 'living',
  initialState,
  reducers: {
    noticeSet(state, { payload }: PayloadAction<{ project: string; run?: { done: number; total: number } }>) {
      state.notices[payload.project] = payload.run
    },
    said(state, { payload }: PayloadAction<{ key: string; lines: Said[] }>) {
      ;(state.meets[payload.key] ??= []).push(...payload.lines)
    },
    lineSet(state, { payload }: PayloadAction<{ key: string; id: string; change: Partial<Said> }>) {
      const line = state.meets[payload.key]?.find(l => l.id === payload.id)
      if (line) Object.assign(line, payload.change)
    },
    /** Takes back everything from this line on. */
    cutFrom(state, { payload }: PayloadAction<{ key: string; id: string }>) {
      const lines = state.meets[payload.key] ?? []
      const at = lines.findIndex(l => l.id === payload.id)
      if (at >= 0) state.meets[payload.key] = lines.slice(0, at)
    },
    talkSet(state, { payload }: PayloadAction<{ key: string; lines: Said[] }>) {
      state.meets[payload.key] = payload.lines
    },
  },
  // Another writer sits down. Nothing of the last one stays.
  extraReducers: builder => builder.addCase(memory.turned, () => initialState),
})

export const living = livingSlice.actions
export default livingSlice.reducer
