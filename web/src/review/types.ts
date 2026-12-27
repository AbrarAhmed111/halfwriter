import type { Kind } from '@/edit/types'
import type { Made } from '@/utils/ais'
import type { Excerpt } from '@/utils/types'

export type Area = 'voice' | 'dialogue' | 'plot' | 'telling' | 'pacing'

/** `gone` once the author has dealt with it. `meant` and `ignored` are never brought up again. */
export type Standing = 'open' | 'meant' | 'ignored' | 'gone'

/** One thing an editor would say about the book. It always rests on words that are in it. */
export interface Finding {
  id: string
  area: Area
  kind: Kind
  text: string
  at: Excerpt
  /** An earlier passage it was held against. */
  against?: Excerpt
  /** Something raised and never answered, or planted and never used. Only the end of the book can tell. */
  loose?: boolean
  /** The entry of the person whose voice it is about. */
  who?: string
  idea?: string
  status: Standing
  ai?: Made
}

/** What a scene says that later ones could go against, or that waits for an answer. */
export interface Kept {
  id: string
  text: string
  scene: string
  quote: string
  /** A question it raises, or something it plants. */
  open?: boolean
  /** The scene that answers it. */
  closed?: string
}

/** What is known from reading the book as a whole. It is part of the story, so it goes wherever the story goes. */
export interface Review {
  /** The stamp of each scene as it was last read. */
  read: Record<string, string>
  facts: Kept[]
  findings: Finding[]
  /** Repetitions the author means, by their key. */
  meant: string[]
  /** The author says that the book has its ending. */
  finished?: boolean
  at?: number
  /** Findings that quoted words that aren't there. */
  lost?: number
  ai?: Made
}

export const blankReview: Review = { read: {}, facts: [], findings: [], meant: [] }
