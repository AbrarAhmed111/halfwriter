export type Category =
  | 'hidden history' | 'not yet known' | 'others’ secrets' | 'wrong beliefs'
  | 'small clues' | 'contradictions' | 'exact wording' | 'whole plot' | 'long memory' | 'what is planned'

/** A statement for the judge, and the words that usually give it away, to check the judge against. */
export type Checks = Record<string, RegExp>

export interface Question {
  id: string
  category: Category
  ask: string
  /** What a good answer says or shows. */
  must: Checks
  /** What an answer may not say. For a character, it is what they can't know. */
  never: Checks
  /** Words from the book without which nobody could answer. */
  needs: string[]
}

export interface Conversation {
  id: string
  book: 'aeloria' | 'corrow'
  /** Left out, it is the chat with the co-writer. */
  meet?: { who: string; chapter: number }
  /** What the judge has to know to be fair. */
  truth: string
  questions: Question[]
}
