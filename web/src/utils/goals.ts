import { crossed } from './text'

export interface Count {
  day: string
  /** Words written that day, and in the whole story. */
  today: number
  words: number
  /** How often someone wrote here. */
  wrote: number
}

/** The goal this bit of writing reached, if any. Text that came from elsewhere reaches none. */
export function met(was: Count, now: Count, goals: { dailyGoal: number; target: number }) {
  if (now.wrote === was.wrote) return undefined
  if (crossed(was.words, now.words, goals.target)) return 'length'
  // A new day starts from nothing.
  if (crossed(was.day === now.day ? was.today : 0, now.today, goals.dailyGoal)) return 'today'
  return undefined
}
