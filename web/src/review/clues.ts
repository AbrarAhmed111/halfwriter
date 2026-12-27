import { excerptOf } from '@/check/conflicts'
import { locate, uid } from '@/utils/text'
import type { Project, Spot, Thread } from '@/utils/types'

/** A thread can say where a clue is planted, comes up again and is paid off. All of it is the author's word. */
export type Role = 'planted' | 'touched' | 'paid'

/** Planted, and still waiting for its payoff. */
export const isOpenClue = (t: Thread) => Boolean(t.planted && !t.paid && t.status !== 'resolved')

export interface Linked {
  role: Role
  spot: Spot
  /** Undefined when the scene is gone. */
  chapter?: number
  /** The words were there once, but aren't anymore. */
  lost: boolean
}

/** The places of a clue, in the order it is told. */
export function linksOf(project: Project, thread: Thread): Linked[] {
  const link = (role: Role, spot?: Spot): Linked[] =>
    spot ? [{ role, spot, chapter: locate(project, spot.scene)?.chapterNo, lost: Boolean(spot.quote && !excerptOf(project, spot.scene, spot.quote)) }] : []
  return [
    ...link('planted', thread.planted),
    ...(thread.touched ?? []).flatMap(s => link('touched', s)).sort((a, b) => (a.chapter ?? 0) - (b.chapter ?? 0)),
    ...link('paid', thread.paid),
  ]
}

/** The last chapter that mentions a thread. 0 when none does. */
export const lastChapter = (project: Project, thread: Thread) =>
  Math.max(0, ...thread.beats.map(b => b.chapter), ...linksOf(project, thread).map(l => l.chapter ?? 0))

/** The chapters that mention a thread. */
export const chaptersWith = (project: Project, thread: Thread) =>
  new Set([...thread.beats.map(b => b.chapter), ...linksOf(project, thread).flatMap(l => l.chapter ?? [])])

/** A place with the words as they stand there. Null when they don't. Without words, the scene is enough. */
export function spotFor(project: Project, scene: string, words: string): Spot | null {
  if (!words.trim()) return { scene }
  const found = excerptOf(project, scene, words)
  return found && { scene, quote: found.mark }
}

export function withSpot(thread: Thread, role: Role, spot: Spot): Thread {
  if (role === 'planted') return { ...thread, planted: spot }
  if (role === 'touched') return { ...thread, touched: [...(thread.touched ?? []), spot] }
  // Once it is paid off, readers have their answer.
  return { ...thread, paid: spot, status: 'resolved' }
}

export function withoutSpot(thread: Thread, { role, spot }: Linked): Thread {
  const { planted, touched, paid, ...rest } = thread
  const left = role === 'touched' ? touched?.filter(s => s !== spot) : touched
  return {
    ...rest,
    ...(planted && role !== 'planted' && { planted }),
    ...(left?.length && { touched: left }),
    ...(paid && role !== 'paid' && { paid }),
    ...(role === 'paid' && { status: 'active' as const }),
  }
}

export const newClue = (name: string, planted: Spot, question = ''): Thread =>
  ({ id: uid('thread'), name, question, status: 'active', beats: [], note: '', planted })
