import type { Review } from '@/review/types'
import type { Found } from '@/told/types'
import type { Made } from './ais'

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
  /** Where it stands in story time, when that isn't right after the scene before it. The author's word. */
  time?: SceneTime
}

/** past: before the story began. The others stand by another scene, or by the one before it. now: where the book has it. */
export interface SceneTime {
  is: 'now' | 'past' | 'before' | 'after' | 'same'
  of?: string
}

/** A moment in story time, to stand someone in. */
export type Moment = { scene: string; edge: 'start' | 'end' } | { event: string; edge: 'before' | 'after' }

export interface Chapter {
  id: string
  title: string
  summary: string
  /** Stamp of the text the summary was made from, to notice when the chapter has moved on. */
  summaryOf?: string
  goal: number
  archived?: boolean
  /** Set before the other book, in a story that goes on both sides of it. See isPast in store/series.ts. */
  past?: boolean
  /** Notes about this chapter while it is put away. See utils/renumber.ts. */
  held?: string[]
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

/** Whether a story comes after or before that of another book. */
export type Way = 'after' | 'before'
/** The same for a whole book, which can go on both sides. Its chapters say which. */
export type Stand = Way | 'both'

/** The book this one belongs with. */
export interface Follows {
  book: string
  /** Kept, so the link still has a name when that book is deleted. */
  title: string
  way: Stand
  /** Where it stands to the books further back in the series, when that differs from `way`. */
  rest?: Record<string, Stand>
  /** Entries of other books, as “book/entry”, that only share a name with someone here. */
  apart?: string[]
}

/** What another book says about someone. A copy, so it outlives that book. */
export interface Layer {
  book: string
  title: string
  /** Where this book stands to that one. */
  way: Stand
  /** The entry in that book. */
  id: string
  name: string
  aliases: string[]
  role: string
  summary: string
  traits: string[]
  past?: string
  wants?: string
  speech?: string
  bonds: string[]
  /** What happened to them there, and what is true of them. */
  known: string[]
}

export interface Entity {
  id: string
  kind: EntityKind
  name: string
  aliases: string[]
  role: string
  summary: string
  /** A small square picture of them, kept in the story. */
  portrait?: string
  /** What happened to them before the story starts. */
  past?: string
  /** What drives them. */
  wants?: string
  /** How they talk. */
  speech?: string
  /** What they are like inside. See utils/nature.ts. */
  values?: string
  fears?: string
  triggers?: string
  pressure?: string
  hides?: string
  humour?: string
  traits: string[]
  /** Chapter numbers this entity appears in. */
  appears: number[]
  now?: string
  mood?: string
  tracks?: StateTrack[]
  knows?: string[]
  unaware?: string[]
  /** What they find out on the way, by the chapter it happens in. */
  learns?: Learned[]
  arc?: { stage: string; chapter: number; text: string }[]
  relationships?: Relationship[]
  /** The same one in other books, nearest book first. */
  from?: Layer[]
  /** The AI that noticed it, when one did. */
  ai?: Made
}

export interface Learned {
  text: string
  chapter: number
  /** They take it for true, and it isn't. */
  wrong?: boolean
  /** They take it for true, and the author leaves open whether it is. */
  belief?: boolean
  /** The chapter from which they know better, or have forgotten it. */
  until?: number
}

/** A talk someone from the story remembers. */
export interface Recalled {
  id: string
  who: string
  at: number
  /** The scene at whose end they stood, so that nobody earlier in the story remembers it. */
  scene: string
  lines: { from: 'you' | 'them'; text: string }[]
}

/** What kind of statement of the author's something rests on. */
export type Telling = 'canon' | 'explanation' | 'correction' | 'idea' | 'hypothesis' | 'belief' | 'rumour' | 'mystery' | 'decision'

/** What the author said about something the story's record holds. It always wins over what an AI read. */
export interface Ruling {
  id: string
  /** The record it is about, with its words, for when the record gets another name after a rewrite. */
  item: string
  text: string
  /** wrong: it isn't so. The last two are about one person. */
  says: 'right' | 'wrong' | 'knows' | 'unaware'
  who?: string
  /** The scene from which they know it. Without one, they always did. */
  from?: string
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
  /** People in the story say it. Whether it is so, nobody has said. */
  rumour?: boolean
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
  /** `earlier` isn't on a page. It is what the author's notes say, in the record with this id. */
  note?: { id: string; name: string }
  canon: string
  fix: string
  status: IssueStatus
  /** The AI that found it. */
  ai?: Made
}

/** One change to the notes that the pages call for. The author decides. */
export interface NoteUpdate {
  id: string
  /** The entry, or the name of one that isn't in the notes yet. */
  who: string
  why: string
  /** The words on the page it rests on. */
  excerpt: Excerpt
  /** What to do, the way the chat asks for changes to the notes. */
  ask?: Record<string, unknown>
  learns?: Learned
  ai?: Made
}

export interface Checked {
  at: number
  /** Stands for the prose as it was read, to tell whether it has changed since. */
  stamp: string
  /** The scenes that were read and a stamp of their words, so that only what changed has to be read again. */
  read?: Record<string, string>
  /** What was noted for later parts, kept for the next check. */
  known?: { text: string; scene: string; quote: string }[]
  /** Conflicts that couldn't be shown, because their words weren't quoted as written. */
  lost?: number
  ai?: Made
}

export type ThreadStatus = 'active' | 'unresolved' | 'dormant' | 'resolved'

/** A place in the story, and the words there that matter. */
export interface Spot {
  scene: string
  quote?: string
}

export interface Thread {
  id: string
  name: string
  question: string
  status: ThreadStatus
  beats: { chapter: number; text: string }[]
  payoff?: number
  note: string
  /** The author leaves it open on purpose, so nobody should try to answer it. */
  unclear?: boolean
  /** Where a clue is laid, comes up again, and is paid off. */
  planted?: Spot
  touched?: Spot[]
  paid?: Spot
  /** The AI that noticed it, when one did. */
  ai?: Made
}

export interface StoryEvent {
  id: string
  title: string
  detail: string
  /** Left out when the story gives no date. */
  year?: number
  season?: 'Winter' | 'Spring' | 'Summer' | 'Autumn'
  day: string
  /** Chapter that tells it, which may not match story order. */
  chapter: number
  who: string[]
  place: string
  /** The event that led to this one. */
  because?: string
  /** The AI that noticed it, when one did. */
  ai?: Made
}

export interface Snapshot {
  id: string
  scene: string
  at: number
  label: string
  by: 'you' | 'ai'
  /** Which AI, when that is known. */
  ai?: Made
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

export type PlanKind = 'event' | 'death' | 'twist' | 'secret' | 'foreshadowing' | 'outline'

/** How sure the author is. Left out means confirmed. */
export type Standing = 'confirmed' | 'proposed' | 'rejected'

/** Someone in the story who knows about it, from this chapter on. Without a chapter, from the start. */
export interface Knower {
  who: string
  from?: number
}

/** Something the author means to happen, or knows and keeps back. Without a chapter, it has no set time yet. */
export interface Plan {
  id: string
  text: string
  chapter?: number
  kind?: PlanKind
  status?: Standing
  /** Ids of the entries it is about. */
  who?: string[]
  /** The first chapter in which readers may learn it. 0 is never. Left out, it comes out when it happens. */
  reveal?: number
  /** Empty means that nobody does. Left out, nobody has said. */
  knows?: Knower[]
  why?: string
}

export interface Decision {
  id: string
  text: string
  reason: string
  date: string
  status?: Standing
}

/** The whole story in the author's own words. */
export interface Overview {
  premise?: string
  themes?: string
  conflicts?: string
  direction?: string
  ending?: string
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

export interface Project {
  /** Paragraphs that no edit may touch, by their words. */
  leave?: { scene: string; text: string }[]
  /** What each scene looked like when the notes were last held against it, by scene. */
  noticed?: Record<string, string>
  /** Changes to the notes that an AI suggests after reading what is new on the pages. */
  updates?: NoteUpdate[]
  /** Suggestions the author turned down, so they aren't made again. */
  unwanted?: string[]
  id: string
  title: string
  /** When the author deleted it. It waits in the bin for a while. */
  binned?: number
  genre: string
  /** Who wrote it, when that is known. */
  author?: string
  /** The book's own cover, as a small picture in a data address. */
  art?: string
  target: number
  planned: number
  dailyGoal: number
  /** Words written on each day, by its date where the writer was. Older stories have none. */
  days?: Record<string, number>
  /** The day the writer wants to be done, if they chose one. */
  due?: string
  editedAt: number
  current: string
  parts: Part[]
  entities: Entity[]
  facts: Fact[]
  issues: Issue[]
  /** The last time an AI read the whole story for conflicts. */
  checked?: Checked
  /** What reading the whole book brought up. See review/types.ts. */
  review?: Review
  threads: Thread[]
  events: StoryEvent[]
  snapshots: Snapshot[]
  style: StyleBible
  rules: Rule[]
  intents: Intent[]
  decisions: Decision[]
  /** Older stories have none of these two. */
  overview?: Overview
  plans?: Plan[]
  /** Set when it is a sequel or a prequel. */
  follows?: Follows
  /** Where a record came from, by its id, when a story bible told it. */
  origins?: Record<string, Origin[]>
  /** Whether an AI may read each scene once, to keep a record of what happens and who knows it. */
  reading?: 'auto' | 'off'
  rulings?: Ruling[]
  /** Talks with characters that the author asked them to remember. They are no part of the story, and nothing else reads them. */
  recalled?: Recalled[]
  /** Whether an AI may keep the chapter summaries up to date. Missing until the author was asked. */
  summaries?: 'auto' | 'off'
}

/** The place in a document that something in the story came from. */
/**
 * Why something took the place of what was noted before. changed: both were true, one after the other. lied: people in
 * the story say the old one, and it isn't so. corrected: the old one was never part of the story.
 */
export type Replaced = 'changed' | 'lied' | 'corrected'

export interface Origin {
  /** The import, and the change the author approved. */
  import: string
  proposal: string
  /** Empty when it was told in a conversation. */
  doc: string
  section: string
  quote?: string
  /** The conversation, and the author's own message in it. */
  talk?: string
  message?: string
  /** When the author said yes to it. */
  at?: number
  as?: Telling
  /** What the record said before, where this took its place. It is history, and never sent as true. */
  was?: Record<string, string | string[] | number>
  why?: Replaced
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
  /** The words of the story a question is about. */
  about?: string
  /** No answer came. The text says why. */
  failed?: boolean
  /** Nothing in Settings would have helped, only another try. */
  passing?: boolean
  /** The AI that answered. Ready-made answers have none. */
  ai?: Made
  /** Entries, plans and decisions the answer drew on. */
  refs?: string[]
  /** What it suggested remembering. Nothing here counts until the author says so. */
  notes?: Note[]
  /** What the author told in this exchange that the story doesn't hold. Nothing here counts until they save it. */
  found?: Found
  /** What it changed in the story's notes, because the author asked. */
  done?: Done[]
  /** The author took those changes back. Messages from before each change could be answered have only this. */
  undone?: boolean
  /** Changes to the pages it is suggesting, each as an edit the author decides about. */
  pages?: PageChange[]
  /** The answer is new text for the book, and this is where it would go. */
  draft?: Draft
  /** The answer whose changes it shows again. */
  recalls?: string
  /** The answer isn't whole: it ran out of room, the connection was lost, or the author stopped it. */
  cut?: 'length' | 'lost' | 'stopped'
  /** What was read of the story for this answer. */
  read?: Reading
  /** Taken out by the author. Only its id stays, so that another device doesn't bring it back. */
  gone?: boolean
}

/** One thing a character knew, and why. */
export interface Basis {
  id: string
  text: string
  /** How they come to know it, in words for the author. */
  how: string
  scene?: string
  quote?: string
  /** An AI worked it out, and nobody confirmed it. */
  unsure?: boolean
}

/** Where new text for the book belongs. The words are those of the message. */
export interface Draft {
  scene: string
  chapter: number
  /** The chapter isn't in the book yet, and comes with the text. */
  fresh?: boolean
  state: 'open' | 'kept'
  /** Something to look at before using it. */
  warning?: string
}

export interface PageChange {
  /** The edit that holds the changes. */
  edit: string
  scene: string
  /** As the co-writer asked for it. */
  ask: string
}

/** One thing in the notes, before and after. */
export interface Difference {
  label: string
  was: string
  now: string
}

/** What an answer rests on, by chapter. */
export interface Reading {
  /** Every word of these chapters. */
  full: number[]
  /** Some pages of these. */
  part: number[]
  /** Only a summary of these. */
  sum: number[]
  /** Only how these begin and end. */
  ends: number[]
  /** The question was about these, and they were not read in full. */
  short: number[]
}

/** One change an answer made, or couldn't make. */
export interface Done {
  /** As the co-writer asked for it. */
  ask: string
  /** In words for the author. */
  text: string
  failed?: boolean
  /** Exactly what is different now. */
  what?: Difference[]
  /** Not made yet: it deletes, merges or replaces something, so the author is asked first. */
  asks?: boolean
  /** What would be lost, or what it goes against. */
  why?: string
  /** The author said no to it. */
  declined?: boolean
  undone?: boolean
}

/** Something a conversation came up with, waiting for the author. */
export interface Note {
  id: string
  kind: PlanKind | 'decision' | 'person' | 'place' | 'rule'
  status: Standing
  text: string
  /** Names, because the story may not know them yet. */
  who: string[]
  chapter?: number
  reveal?: number
  knows: string[]
  why: string
  /** What the author did with it. */
  settled?: 'kept' | 'dropped'
}

/** A saved conversation about a story. */
export interface Talk {
  id: string
  title: string
  messages: Message[]
  at: number
}

/** Who the author talks with, and when in their life. It is never saved, and nothing said there is part of the story. */
export interface Meeting {
  who: string
  /** Left out, they speak from the last moment they are alive and on the page. */
  at?: Moment
  /** Records they may know here all the same, and ones kept from them. Only for this conversation. */
  allow?: string[]
  hide?: string[]
  /** Pages only from these chapters, by number. What they know stays the same. */
  only?: number[]
  /** Something they know here that the story doesn't say. */
  told?: string
}
