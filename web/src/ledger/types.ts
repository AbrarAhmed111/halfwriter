import type { Made } from '@/utils/ais'

/** How someone took part in a moment. unaware: there, but asleep or too young, so it is no memory of theirs. */
export type Part = 'did' | 'saw' | 'heard' | 'unaware'
export type How = 'lived' | 'saw' | 'told' | 'read' | 'worked out' | 'always'
export type Stance = 'knows' | 'believes' | 'suspects' | 'doubts' | 'unaware'
/** now: when the scene takes place. earlier: some time before it. past: before the story began. */
export type Told = 'now' | 'earlier' | 'past'

export interface Here {
  who: string
  as: Part
}

/** Something that happened, or that is so. */
export interface Item {
  id: string
  kind: 'event' | 'fact'
  text: string
  /** Everyone it concerns. */
  about: string[]
  /** Who was there when it happened. */
  present: Here[]
  time: Told
  /** Whose life ends here. */
  ends: string[]
  /** claimed: someone's own account, which may be wrong. false: the pages show that it isn't so. */
  truth: 'true' | 'claimed' | 'false'
  by?: string
  /** Those it concerns know it from their own life. */
  self: boolean
  /** Everybody in this world knows it. */
  common: boolean
  quote: string
  /** Worked out, not said on the page. */
  unsure?: boolean
}

/** That someone has come to know something, and how. */
export interface Learnt {
  id: string
  who: string
  /** The record of the same scene it is about, if there is one. */
  item?: string
  text: string
  how: How
  by?: string
  stance: Stance
  /** They take it for true, and it isn't. */
  wrong?: boolean
  /** What they have of it, when it isn't all. */
  part?: string
  hides: boolean
  /** What they believed until now. */
  corrects?: string
  /** The scene from which they know it, when that isn't this one. */
  since?: string
  time: Told
  quote: string
}

export interface Feeling {
  id: string
  who: string
  /** Set when it is towards someone. */
  to?: string
  text: string
  because: string
  quote: string
}

/** What an AI noted down about one scene. It can be thrown away and made again. */
export interface SceneRead {
  scene: string
  /** Stands for the words it was made from. */
  stamp: string
  at: number
  ai?: Made
  time: 'now' | 'past' | 'same' | 'later'
  /** Whose eyes the scene is told through. */
  pov?: string
  here: Here[]
  items: Item[]
  learnt: Learnt[]
  feelings: Feeling[]
  summary: string
}

export type Reads = Record<string, SceneRead>
