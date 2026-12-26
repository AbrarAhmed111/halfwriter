export type SceneStatus = 'outline' | 'drafting' | 'done'

export interface Scene {
  id: string
  title: string
  /** Paragraph HTML, exactly what the editor holds. */
  html: string
  /** Word count carried over for scenes whose mock text is only an opening. */
  words: number
  place: string
  who: string[]
  when: string
  status: SceneStatus
}

export interface Chapter {
  id: string
  title: string
  summary: string
  goal: number
  archived?: boolean
  scenes: Scene[]
}

export interface Part {
  id: string
  title: string
  chapters: Chapter[]
}

export type EntityKind = 'character' | 'location' | 'item' | 'faction' | 'lore'

export interface StateTrack {
  label: string
  points: { chapter: number; level: number; word: string; note: string }[]
}

export interface Relationship {
  to: string
  verb: string
  since: string
}

export interface Entity {
  id: string
  kind: EntityKind
  name: string
  aliases: string[]
  role: string
  summary: string
  traits: string[]
  /** Chapter numbers this entity appears in. */
  appears: number[]
  now?: string
  mood?: string
  tracks?: StateTrack[]
  knows?: string[]
  unaware?: string[]
  arc?: { stage: string; chapter: number; text: string }[]
  relationships?: Relationship[]
}

export type FactStatus = 'canon' | 'proposed' | 'draft' | 'conflict' | 'retconned'

export interface Fact {
  id: string
  entity: string
  text: string
  status: FactStatus
  scene: string
  quote: string
  confidence: number
}

export type IssueKind =
  | 'World rule'
  | 'Character'
  | 'Knowledge'
  | 'Location'
  | 'Timeline'
  | 'Object'

export interface Excerpt {
  scene: string
  before: string
  mark: string
  after: string
}

export type IssueStatus = 'open' | 'ignored' | 'intentional' | 'canon-updated' | 'fixed'

export interface Issue {
  id: string
  kind: IssueKind
  title: string
  why: string
  earlier: Excerpt
  now: Excerpt
  canon: string
  fix: string
  status: IssueStatus
}

export type ThreadStatus = 'active' | 'unresolved' | 'dormant' | 'resolved'

export interface Thread {
  id: string
  name: string
  question: string
  status: ThreadStatus
  beats: { chapter: number; text: string }[]
  payoff?: number
  note: string
}

export interface StoryEvent {
  id: string
  title: string
  detail: string
  year: number
  season: 'Winter' | 'Spring' | 'Summer' | 'Autumn'
  day: string
  /** Chapter that tells it, which may not match story order. */
  chapter: number
  who: string[]
  place: string
}

export interface Snapshot {
  id: string
  scene: string
  at: number
  label: string
  by: 'you' | 'ai'
  html: string
}

export interface Rule {
  id: string
  text: string
  on: boolean
}

export interface Intent {
  id: string
  text: string
  until?: number
  about: string
}

export interface Decision {
  id: string
  text: string
  reason: string
  date: string
}

export interface StyleBible {
  pov: string
  tense: string
  tone: string[]
  dialogue: string
  description: string
  exposition: string
  sentence: number
  sample: string
}

export type CoverId = 'crown' | 'city' | 'thriller' | 'plain'

export interface Project {
  id: string
  title: string
  genre: string
  /** Who wrote it, when that is known. */
  author?: string
  cover: CoverId
  /** The book's own cover, as a small picture in a data address. */
  art?: string
  target: number
  planned: number
  dailyGoal: number
  today: number
  editedAt: number
  current: string
  parts: Part[]
  entities: Entity[]
  facts: Fact[]
  issues: Issue[]
  threads: Thread[]
  events: StoryEvent[]
  snapshots: Snapshot[]
  style: StyleBible
  rules: Rule[]
  intents: Intent[]
  decisions: Decision[]
}

export interface Answer {
  text: string[]
  cites: string[]
}

export interface Message {
  id: string
  from: 'you' | 'ai'
  text: string[]
  cites: string[]
  /** No answer came. The text says why. */
  failed?: boolean
}
