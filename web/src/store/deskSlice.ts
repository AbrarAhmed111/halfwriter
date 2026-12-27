import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Message } from '@/utils/types'

export type Theme = 'light' | 'dark'
export type Font = 'modern' | 'classic' | 'typewriter'
export type Panel = 'chat' | 'notes'

/** How the writer has arranged their desk. Saved in this browser. */
export interface Prefs {
  theme: Theme
  sidebar: boolean
  panel: Panel | null
  typewriter: boolean
  dim: boolean
  entities: boolean
  font: Font
  size: number
  measure: number
  /** Words of prose sent around the cursor. */
  reach: number
  contextOff: string[]
  models: Record<'writing' | 'analysis' | 'continuity' | 'embedding', string>
  /** The AIs that take over when the first can’t, by id. Those not named come after. */
  order: string[]
  localOnly: boolean
  /** Lets an AI turn the story into numbers, to find things that are said in other words. */
  meaning: boolean
  autoRead: boolean
}

export interface DeskState {
  /** True once the stories on the desk belong to whoever is here. */
  ready: boolean
  /** True while the writer's account can't be reached. */
  offline: boolean
  prefs: Prefs
  focus: boolean
  palette: boolean
  /** Find and replace: 0 when closed, and one more each time it is asked for. */
  find: number
  saving: 'saved' | 'saving'
  /** Whether what was written is stored. Failed means it is only in this tab. */
  keeping: 'safe' | 'waiting' | 'failed'
  /** True while this browser can't store or open stories. */
  failing: boolean
  engine: 'ready' | 'reading' | 'writing'
  /** Stories an AI is checking right now, and how many parts of each it has read. */
  checks: Record<string, { done: number; total: number } | undefined>
  chats: Record<string, Message[]>
  /** Passage to scroll to once its scene is open. */
  jump: { scene: string; text: string } | null
  /** Text quoted into the next question to the co-writer. */
  quoted: string
  /** A question typed under the page, waiting for the chat to open and answer it. */
  asked: string
  /** The sidebar on small screens, where it slides over the page. */
  drawer: boolean
}

export const defaultPrefs: Prefs = {
  theme: 'light',
  sidebar: true,
  panel: null,
  typewriter: false,
  dim: false,
  entities: false,
  font: 'modern',
  size: 18,
  measure: 66,
  reach: 2000,
  contextOff: [],
  models: {
    writing: 'anthropic',
    analysis: 'openai',
    continuity: 'gemini',
    embedding: 'ollama',
  },
  order: [],
  localOnly: false,
  meaning: false,
  autoRead: true,
}

const initialState: DeskState = {
  ready: false,
  offline: false,
  prefs: defaultPrefs,
  focus: false,
  palette: false,
  find: 0,
  saving: 'saved',
  keeping: 'safe',
  failing: false,
  engine: 'ready',
  checks: {},
  chats: {},
  jump: null,
  quoted: '',
  asked: '',
  drawer: false,
}

const deskSlice = createSlice({
  name: 'desk',
  initialState,
  reducers: {
    prefsRestored(state, action: PayloadAction<Partial<Prefs> | undefined>) {
      // Settings saved by an older version may hold names this one dropped.
      const saved = Object.entries(action.payload ?? {}).filter(([key]) => key in defaultPrefs)
      state.prefs = { ...state.prefs, ...Object.fromEntries(saved) }
    },
    readySet(state, action: PayloadAction<boolean>) {
      state.ready = action.payload
    },
    offlineSet(state, action: PayloadAction<boolean>) {
      state.offline = action.payload
    },
    prefsSet(state, action: PayloadAction<Partial<Prefs>>) {
      Object.assign(state.prefs, action.payload)
      // Both stand beside the page.
      if (action.payload.panel) state.find = 0
    },
    focusSet(state, action: PayloadAction<boolean>) {
      state.focus = action.payload
    },
    paletteSet(state, action: PayloadAction<boolean>) {
      state.palette = action.payload
    },
    findSet(state, action: PayloadAction<boolean>) {
      state.find = action.payload ? state.find + 1 : 0
      if (action.payload) state.focus = false
    },
    savingSet(state, action: PayloadAction<DeskState['saving']>) {
      state.saving = action.payload
    },
    keepingSet(state, action: PayloadAction<Pick<DeskState, 'keeping' | 'failing'>>) {
      Object.assign(state, action.payload)
    },
    engineSet(state, action: PayloadAction<DeskState['engine']>) {
      state.engine = action.payload
    },
    checkSet(state, action: PayloadAction<{ project: string; check?: { done: number; total: number } }>) {
      state.checks[action.payload.project] = action.payload.check
    },
    jumpSet(state, action: PayloadAction<DeskState['jump']>) {
      state.jump = action.payload
    },
    quotedSet(state, action: PayloadAction<string>) {
      state.quoted = action.payload
    },
    askedSet(state, action: PayloadAction<string>) {
      state.asked = action.payload
    },
    drawerSet(state, action: PayloadAction<boolean>) {
      state.drawer = action.payload
    },
    contextToggled(state, action: PayloadAction<string>) {
      const off = state.prefs.contextOff
      state.prefs.contextOff = off.includes(action.payload)
        ? off.filter(id => id !== action.payload)
        : [...off, action.payload]
    },
    said(state, action: PayloadAction<{ project: string; message: Message }>) {
      const { project, message } = action.payload
      const chat = (state.chats[project] ??= [])
      const index = chat.findIndex(m => m.id === message.id)
      if (index >= 0) chat[index] = message
      else chat.push(message)
    },
    /** Takes a message and everything after it out, so its question can be asked again. */
    unsaid(state, action: PayloadAction<{ project: string; from: string }>) {
      const chat = state.chats[action.payload.project]
      const index = chat?.findIndex(m => m.id === action.payload.from) ?? -1
      if (index >= 0) chat.splice(index)
    },
    chatCleared(state, action: PayloadAction<string>) {
      state.chats[action.payload] = []
    },
  },
})

export const desk = deskSlice.actions
export default deskSlice.reducer
