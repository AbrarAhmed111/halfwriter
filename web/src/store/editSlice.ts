import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Change, EditLine, EditSession } from '@/edit/types'
import { memory } from './memorySlice'

/** How far the co-writer is with an edit. */
export interface EditRun {
  busy: boolean
  done: number
  total: number
  /** Why it stopped, in words for the author. */
  problem?: string
  /** The AI that began it can't go on, so another one may be asked. */
  stuck?: boolean
}

export interface EditState {
  /** The edits of each story, newest first. Undefined until they were looked up. */
  lists: Record<string, EditLine[]>
  docs: Record<string, EditSession & { project: string }>
  runs: Record<string, EditRun>
  /** Edits whose latest state could not be stored yet. */
  unsaved: Record<string, boolean>
}

const initialState: EditState = { lists: {}, docs: {}, runs: {}, unsaved: {} }

export const lineOf = ({ id, name, mode, at, status }: EditSession): EditLine => ({ id, name, mode, at, status })

const editSlice = createSlice({
  name: 'edits',
  initialState,
  reducers: {
    listed(state, { payload }: PayloadAction<{ project: string; lines: EditLine[] }>) {
      state.lists[payload.project] = payload.lines
    },
    opened(state, { payload: { project, doc } }: PayloadAction<{ project: string; doc: EditSession }>) {
      state.docs[doc.id] = { ...doc, project }
      const lines = (state.lists[project] ??= [])
      const index = lines.findIndex(l => l.id === doc.id)
      if (index >= 0) lines[index] = lineOf(doc)
      else lines.unshift(lineOf(doc))
    },
    changed(state, { payload }: PayloadAction<{ id: string; change: Partial<EditSession> }>) {
      const doc = state.docs[payload.id]
      if (!doc) return
      Object.assign(doc, payload.change)
      const line = state.lists[doc.project]?.find(l => l.id === payload.id)
      if (line) line.status = doc.status
    },
    /** What an AI suggests for some paragraphs. What the author already decided about them stays. */
    suggested(state, { payload }: PayloadAction<{ id: string; paras: string[]; changes: Change[]; whole: boolean }>) {
      const doc = state.docs[payload.id]
      if (!doc) return
      const here = new Set(payload.paras)
      const touches = (c: Change) => c.paras.some(p => here.has(p))
      const settled = new Set(doc.changes.filter(c => touches(c) && c.state !== 'open').flatMap(c => c.paras))
      const fresh = payload.changes.filter(c => !c.paras.some(p => settled.has(p)))
      const again = new Set(fresh.flatMap(c => c.paras))
      const order = new Map(doc.paras.map((p, i) => [p.id, i]))
      doc.changes = doc.changes
        .filter(c => !touches(c) || c.state !== 'open' || (!payload.whole && !c.paras.some(p => again.has(p))))
        .concat(fresh)
        .sort((a, b) => order.get(a.paras[0])! - order.get(b.paras[0])!)
    },
    changesSet(state, { payload }: PayloadAction<{ id: string; ids: string[]; change: Partial<Change> }>) {
      const ids = new Set(payload.ids)
      state.docs[payload.id]?.changes.forEach(c => ids.has(c.id) && Object.assign(c, payload.change))
    },
    ran(state, { payload }: PayloadAction<{ id: string; run: EditRun }>) {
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

export const edits = editSlice.actions
export default editSlice.reducer
