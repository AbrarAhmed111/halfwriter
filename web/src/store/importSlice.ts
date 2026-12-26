import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { BibleImport, ImportLine, Proposal } from '@/bible/types'
import type { Made } from '@/utils/ais'
import { memory } from './memorySlice'

export type ImportStep = 'read' | 'match' | 'compare'

/** How far the co-writer is with a story bible. */
export interface ImportRun {
  step: ImportStep
  done: number
  total: number
  busy: boolean
  ai?: Made
  /** Why it stopped, in words for the writer. */
  problem?: string
}

export interface ImportState {
  /** The bibles brought into each story, newest first. Undefined until they were looked up. */
  lists: Record<string, ImportLine[]>
  docs: Record<string, BibleImport & { project: string }>
  runs: Record<string, ImportRun>
  /** Imports whose latest state could not be stored yet. */
  unsaved: Record<string, boolean>
}

const initialState: ImportState = { lists: {}, docs: {}, runs: {}, unsaved: {} }

const importSlice = createSlice({
  name: 'imports',
  initialState,
  reducers: {
    listed(state, { payload }: PayloadAction<{ project: string; lines: ImportLine[] }>) {
      state.lists[payload.project] = payload.lines
    },
    opened(state, { payload: { project, doc } }: PayloadAction<{ project: string; doc: BibleImport }>) {
      state.docs[doc.id] = { ...doc, project }
      const { id, name, at, status } = doc
      const lines = (state.lists[project] ??= [])
      const index = lines.findIndex(l => l.id === id)
      if (index >= 0) lines[index] = { id, name, at, status }
      else lines.unshift({ id, name, at, status })
    },
    changed(state, { payload }: PayloadAction<{ id: string; change: Partial<Pick<BibleImport, 'status' | 'work' | 'proposals'>> }>) {
      const doc = state.docs[payload.id]
      if (!doc) return
      Object.assign(doc, payload.change)
      const line = state.lists[doc.project]?.find(l => l.id === payload.id)
      if (line) line.status = doc.status
    },
    proposalsSet(state, { payload }: PayloadAction<{ id: string; ids: string[]; change: Partial<Proposal> }>) {
      state.docs[payload.id]?.proposals.forEach(p => payload.ids.includes(p.id) && Object.assign(p, payload.change))
    },
    ran(state, { payload }: PayloadAction<{ id: string; run: ImportRun }>) {
      state.runs[payload.id] = payload.run
    },
    kept(state, { payload }: PayloadAction<{ id: string; saved: boolean }>) {
      state.unsaved[payload.id] = !payload.saved
    },
    removed(state, { payload }: PayloadAction<{ project: string; id: string }>) {
      delete state.docs[payload.id]
      delete state.runs[payload.id]
      delete state.unsaved[payload.id]
      state.lists[payload.project] = (state.lists[payload.project] ?? []).filter(l => l.id !== payload.id)
    },
  },
  // Another writer sits down. Nothing of the last one stays.
  extraReducers: builder => builder.addCase(memory.turned, () => initialState),
})

export const imports = importSlice.actions
export default importSlice.reducer
