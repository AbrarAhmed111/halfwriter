import { projectWords } from './text'
import type { Project } from './types'

/** The day it is where the writer is, like 2026-12-27. */
export const dayOf = (at: Date | number = Date.now()) => {
  const d = new Date(at)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

// Counted in UTC, where every day has 24 hours.
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`)
const DAY = 86_400_000

export const shiftDay = (day: string, by: number) => new Date(utc(day) + by * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY)

/** A day in words. */
export const dayName = (day: string, style: Intl.DateTimeFormatOptions = { month: 'long', day: 'numeric' }) =>
  new Date(utc(day)).toLocaleDateString('en-US', { ...style, timeZone: 'UTC' })

/** Until the date changes here, which on some days takes 23 or 25 hours. */
export const untilMidnight = (now = Date.now()) => {
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - now
}

export const wordsOn = (project: Pick<Project, 'days'>, day: string) => project.days?.[day] ?? 0

/** Days written without a break. One day off is no break, and today still has time. */
export function streakOf(days: Project['days'], today: string) {
  const wrote = (day: string) => (days?.[day] ?? 0) > 0
  let count = 0
  let off = 0
  for (let day = wrote(today) ? today : shiftDay(today, -1); off < 2; day = shiftDay(day, -1)) {
    if (wrote(day)) {
      count++
      off = 0
    } else off++
  }
  return count
}

/** Words a day, from today to the deadline, to reach the story’s length. Steady while today’s are written. */
export function paceOf(project: Project, today: string) {
  if (!project.due) return undefined
  const left = daysBetween(today, project.due) + 1
  const words = projectWords(project)
  const before = Math.max(0, words - wordsOn(project, today))
  return {
    days: left,
    done: words >= project.target,
    words: left > 0 ? Math.max(0, Math.ceil((project.target - before) / left)) : 0,
  }
}
