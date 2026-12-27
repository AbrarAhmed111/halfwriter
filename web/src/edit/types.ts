import type { Made } from '@/utils/ais'

/** How far an edit may go. `develop` gives an opinion and changes nothing. */
export type Mode = 'proofread' | 'copy' | 'line' | 'deep' | 'develop'

/** One paragraph as it was when the edit began. */
export interface Para {
  /** The name the AI sees, such as P12. */
  id: string
  scene: string
  /** Its place among the written paragraphs of its scene. */
  n: number
  /** With the tags of format.ts. */
  text: string
  /** The author wants it exactly as it is. */
  leave?: boolean
}

export type Kind = 'mistake' | 'craft' | 'taste' | 'good'

export interface Change {
  id: string
  /** The paragraphs it replaces. More than one only when some are joined, split or moved. */
  paras: string[]
  to: string[]
  why: string
  kind: Exclude<Kind, 'good'>
  /** What may have changed in the story, in words for the author. */
  warnings: string[]
  /** Single word changes the author turned down, by their place in `hunksOf`. */
  without?: number[]
  /** Still being compared with the original. */
  checking?: boolean
  /** `gone` means the author has changed the paragraph since. */
  state: 'open' | 'kept' | 'refused' | 'gone'
}

export interface Flag {
  para?: string
  text: string
}

export interface Note {
  area: string
  kind: Kind
  text: string
  para?: string
  quote?: string
  idea?: string
}

/** A stretch of paragraphs sent at once. */
export interface Part {
  from: number
  to: number
  done?: boolean
  /** The second reading of this part didn't happen. */
  unread?: boolean
}

export interface EditSession {
  id: string
  name: string
  mode: Mode
  at: number
  status: 'working' | 'review' | 'finished'
  /** What the author asked for. */
  wish: string
  /** Asked for in the chat. It may change the story itself, as far as the wish says. */
  asked?: boolean
  /** Has a second reading compare each change with the original. */
  second: boolean
  paras: Para[]
  parts: Part[]
  changes: Change[]
  flags: Flag[]
  notes: Note[]
  /** Findings that quoted words that aren't there, and changes that would have harmed the layout. */
  lost: number
  /** Stays with one AI, so the voice doesn't shift halfway. */
  ai?: Made
}

export type EditLine = Pick<EditSession, 'id' | 'name' | 'mode' | 'at' | 'status'>
