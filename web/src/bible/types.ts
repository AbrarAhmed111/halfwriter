import type { Made } from '@/utils/ais'
import type { EntityKind, PlanKind, Standing, Telling } from '@/utils/types'

/** A piece of the document under one heading. Its id comes from its words, so the same text always has the same one. */
export interface Section {
  id: string
  /** The headings above it, outermost first. */
  path: string[]
  text: string
}

export type OverviewKey = 'premise' | 'themes' | 'conflicts' | 'direction' | 'ending'

/** One thing the document says, with where it says it. */
export interface BibleFact {
  id: string
  section: string
  /** The document's own words. Left out when they couldn't be found in it. */
  quote?: string
  kind: 'entry' | 'bond' | 'overview' | 'plan' | 'decision' | 'thread' | 'event' | 'style' | 'belief' | 'rumour'
  /** Which sort of entry, plan or part of the overview. */
  sort?: EntityKind | PlanKind | OverviewKey
  name?: string
  /** For an entry: the part of it this belongs to. */
  field?: EntryField
  /** For a bond: the other one. */
  to?: string
  text: string
  who?: string[]
  knows?: string[]
  chapter?: number
  reveal?: number
  why?: string
  year?: number
  season?: string
  place?: string
  standing: Standing
  /** The chapter from which someone in `knows` knows it, by their name. */
  from?: Record<string, number>
  /** What kind of statement of the author's it is, when it was told in a conversation. */
  as?: Telling
  /** For a belief: the author says it isn't true. */
  wrong?: boolean
  /** The author hasn't settled this. */
  open?: boolean
  sure: number
}

export type TextField = 'role' | 'summary' | 'past' | 'wants' | 'speech'
export type ListField = 'traits' | 'aliases' | 'knows' | 'unaware'
export type EntryField = TextField | ListField

/** What a record says, by the name of the part. Names stand in for ids, because the story may not know them yet. */
export type Fields = Record<string, string | string[] | number | undefined>

export type Verdict = 'new' | 'same' | 'updated' | 'conflict' | 'detail' | 'unsure'
export type Choice = 'use' | 'keep' | 'both' | 'open' | 'own'

/** Two versions that can't both be true. Only the author can say which one is. */
export interface Conflict {
  field: string
  existing: string
  imported: string
  /** The scene that says so, when it is on the page rather than in the notes. */
  scene?: string
  nature: 'contradiction' | 'development' | 'timeline' | 'narrator' | 'secret' | 'outdated'
  question: string
  /** The whole field, as it would read with each version. */
  use: string
  keep: string
  both: string
  choice?: Choice
  /** The author's own wording. */
  own?: string
}

export interface Change {
  how: 'added' | 'clarified' | 'changed' | 'kept'
  text: string
}

export type Category =
  | 'people' | 'places' | 'world' | 'plot' | 'secrets' | 'timeline' | 'bonds' | 'rules' | 'decisions' | 'other'

/** A change to the story, waiting for the author. */
export interface Proposal {
  id: string
  category: Category
  kind: BibleFact['kind']
  sort?: BibleFact['sort']
  name: string
  /** For a bond, the names of the two. */
  pair?: [string, string]
  /** The record it changes. Without one, it makes a new one. */
  record?: string
  verdict: Verdict
  /** What the record said when the two were compared, and what it would say. Only the parts that change. */
  before: Fields
  after: Fields
  standing: Standing
  changes: Change[]
  why: string
  sure: number
  /** The facts it rests on. */
  facts: string[]
  conflicts: Conflict[]
  /** What the co-writer needs to know first. */
  ask?: string
  answer?: string
  state: 'waiting' | 'approved' | 'rejected'
  /** Parts of it the author left out. */
  skip?: string[]
  /** Only for what was told in a conversation. The chapter from which each of `knows` knows it, by name. */
  from?: Record<string, number>
  /** The author says that nobody in the story knows it yet. */
  nobody?: boolean
  /** A belief that isn't true. */
  wrong?: boolean
  /** The author changed it before saying yes. */
  edited?: boolean
}

/** One name in the document that turned out to be another. */
export interface Same {
  a: string
  b: string
}

/** Facts that make one point, in one wording. */
export interface Joined {
  ids: string[]
  text: string
}

export interface Work {
  /** The way of reading the facts come from. */
  reading?: number
  facts: BibleFact[]
  /** Sections that were read, and ones no answer came for. */
  read: Record<string, 'read' | 'failed'>
  /** The groups that were matched, and what was found. Undefined until that is done. */
  same?: { of: string; pairs: Same[] }
  /** What was seen with all facts side by side: the ones that give the story away, and ones that are one point. */
  sift?: { of: string; hidden: string[]; joined: Joined[] }
  /** What was compared, with a stamp of the facts it was compared for. */
  done: Record<string, string>
  /** Facts the author had decided on in an earlier bible, so they weren't asked about again. */
  skipped?: number
  ai?: Made
}

export interface BibleImport {
  id: string
  name: string
  at: number
  source: string
  status: 'working' | 'review' | 'finished'
  work: Work
  proposals: Proposal[]
}

export type ImportLine = Pick<BibleImport, 'id' | 'name' | 'at' | 'status'>
