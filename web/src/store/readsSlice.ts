import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Reads, SceneRead } from '@/ledger/types'
import { memory } from './memorySlice'

export interface ReadRun {
  done: number
  total: number
  busy: boolean
  /** Why it stopped, in words for the writer. */
  problem?: string
}
export interface ReadsState {
  /** What was read of each story. Missing until it was fetched. */
  of: Record<string, Reads | undefined>
  runs: Record<string, ReadRun | undefined>
}
const initialState: ReadsState = { of: {}, runs: {} }

const readsSlice = createSlice({
  name: 'reads',
  initialState,
  reducers: {
    fetched(state, { payload }: PayloadAction<{ project: string; reads: Reads }>) {
      // What was read here meanwhile is newer.
      state.of[payload.project] = { ...payload.reads, ...state.of[payload.project] }
    },
    put(state, { payload }: PayloadAction<{ project: string; read: SceneRead }>) {
      state.of[payload.project] = { ...state.of[payload.project], [payload.read.scene]: payload.read }
    },
    cleared(state, { payload }: PayloadAction<string>) {
      state.of[payload] = {}
    },
    runSet(state, { payload }: PayloadAction<{ project: string; run?: ReadRun }>) {
      state.runs[payload.project] = payload.run
    },
  },
  // Another writer sits down. Nothing of the last one stays.
  extraReducers: builder => builder.addCase(memory.turned, () => initialState),
})
export const reads = readsSlice.actions
export default readsSlice.reducer
