import type { BibleFact, Proposal } from '@/bible/types'

/** Something that was saved, in words for the author. */
export interface Saved {
  /** The record it went to. */
  id: string
  kind: Proposal['kind']
  title: string
  label: string
  was: string
  now: string
}

/** Something only the author can say before a point can be saved. */
export interface Unclear {
  question: string
  answer?: string
}

/**
 * What the author told in a conversation that the story doesn't hold. It lives only here, on the message, so no other
 * part of the app can take it for true before the author has said yes.
 */
export interface Found {
  /** In a few words each, for the card. */
  points: string[]
  /** The author's messages it rests on. */
  of: string[]
  state: 'open' | 'saved' | 'ignored' | 'nothing'
  /** The author said yes. What needs no answer from them is saved as soon as it has been compared. */
  saving?: boolean
  facts?: BibleFact[]
  proposals?: Proposal[]
  asks?: Unclear[]
  /** Why it couldn't be worked out, in words for the author. */
  problem?: string
  saved?: Saved[]
}
