import { excerptOf, line, objectsIn, touch, type Turn } from '@/check/conflicts'
import type { Kind } from '@/edit/types'
import { namesFor } from '@/memory/chunks'
import { uid, writtenChapters } from '@/utils/text'
import type { Excerpt, Project } from '@/utils/types'
import type { Refs } from './gather'
import type { Area, Finding, Kept } from './types'

export const AREAS: Area[] = ['voice', 'dialogue', 'plot', 'telling', 'pacing']
const KINDS: Kind[] = ['good', 'mistake', 'craft', 'taste']
/** No part of a book has this many things worth saying about it. */
const MOST = 14

export interface Answer {
  findings: Finding[]
  facts: Kept[]
  /** Open facts that this part answers, by their short name. */
  closed: { ref: string; scene: string }[]
  /** Findings whose words aren't in the story as quoted. */
  lost: number
  /** Said that it was finished. */
  done: boolean
  /** Said anything that can be read. */
  clear: boolean
}

/** Reads the whole lines of an answer. A finding that quotes words that aren't in the story is left out. */
export function readAnswer(text: string, project: Project, turn: Turn, refs: Refs): Answer {
  const answer: Answer = { findings: [], facts: [], closed: [], lost: 0, done: false, clear: false }
  const passage = (label: unknown, quote: unknown): Excerpt | null => {
    const name = line(label).replace(/[[\]]/g, '')
    const words = line(quote)
    // Some put marks of their own around what they quote.
    const find = (scene: string) =>
      excerptOf(project, scene, words) ?? excerptOf(project, scene, words.replace(/^["“”]+|["“”]+$/g, ''))
    const ref = refs.get(name)
    if (ref) return find(ref.scene) ?? excerptOf(project, ref.scene, ref.quote)
    const named = turn.scenes.get(name)
    // The label can be off by one, but the words have to be there.
    for (const scene of new Set([...(named ? [named] : []), ...turn.scenes.values()])) {
      const found = find(scene)
      if (found) return found
    }
    return null
  }
  for (const said of objectsIn(text)) {
    if (said.done === true) answer.done = answer.clear = true
    else if (typeof said.fact === 'string') {
      answer.clear = true
      const scene = turn.scenes.get(line(said.s).replace(/[[\]]/g, ''))
      const at = scene && excerptOf(project, scene, line(said.q))
      const words = line(said.fact, 240)
      if (at && words) answer.facts.push({ id: uid('kept'), text: words, scene: at.scene, quote: at.mark, ...(said.open === true && { open: true }) })
    } else if (typeof said.answers === 'string') {
      answer.clear = true
      const scene = turn.scenes.get(line(said.s).replace(/[[\]]/g, ''))
      if (scene && refs.has(said.answers) && said.answers.startsWith('K')) answer.closed.push({ ref: said.answers, scene })
    } else if (typeof said.find === 'string') {
      answer.clear = true
      const area = AREAS.find(a => a === said.area)
      const words = line(said.find, 800)
      const at = passage(said.s, said.q)
      const other = said.against as Record<string, unknown> | undefined
      const compared = Boolean(other && typeof other === 'object' && line(other.q))
      const against = compared ? passage(other!.s, other!.q) : null
      // A comparison with something that was never written is as false as a false quote.
      if (!area || !words || !at || (compared && !against)) {
        answer.lost++
        continue
      }
      if (answer.findings.length >= MOST) continue
      const who = line(said.who).toLowerCase()
      const person = who && project.entities.find(e => namesFor(e).some(n => n.toLowerCase() === who))
      const idea = line(said.idea, 500)
      answer.findings.push({
        id: uid('finding'), area, text: words, at, status: 'open',
        kind: KINDS.find(k => k === said.kind) ?? 'craft',
        ...(against && !touch(against, at) && { against }),
        ...(said.loose === true && { loose: true }),
        ...(person && { who: person.id }),
        ...(idea && { idea }),
      })
    }
  }
  return answer
}

/** Whether two findings say the same kind of thing about the same words. */
export const sameFinding = (a: Finding, b: Finding) =>
  a.area === b.area && (a.kind === 'good') === (b.kind === 'good') && touch(a.at, b.at)

/**
 * Whether the author has already said that this is how it should be. The AI is told too, but this doesn't depend on
 * it listening: what was marked as meant or ignored, a clue the author is following, and an end that isn't written yet.
 */
export function isMeant(project: Project, finding: Finding) {
  const { findings = [], finished } = project.review ?? {}
  if (findings.some(f => (f.status === 'meant' || f.status === 'ignored') && sameFinding(f, finding))) return true
  if (finding.kind === 'good' || finding.area !== 'plot') return false
  if (finding.loose && !finished) return true
  if (project.issues.some(i => i.status === 'intentional' && (touch(i.earlier, finding.at) || touch(i.now, finding.at)))) return true
  const written = writtenChapters(project)
  return project.threads.some(t => {
    const open = finding.loose || (t.payoff ?? 0) > written
    return open && [t.planted, ...(t.touched ?? [])].some(spot => {
      const at = spot?.quote && excerptOf(project, spot.scene, spot.quote)
      return at && touch(at, finding.at)
    })
  })
}
