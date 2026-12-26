import type { AppDispatch } from '@/store/store'
import { library } from '@/store/librarySlice'
import { uid } from '@/utils/text'
import type { Decision, Entity, Note, Plan, PlanKind, Project, Standing } from '@/utils/types'

const KINDS: Note['kind'][] = ['event', 'death', 'twist', 'secret', 'foreshadowing', 'outline', 'decision', 'person', 'place', 'rule']
const STANDINGS: Standing[] = ['confirmed', 'proposed', 'rejected']

const line = (value: unknown, max = 600) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
const names = (value: unknown) =>
  Array.isArray(value) ? value.map(v => line(v, 80)).filter(Boolean).slice(0, 12) : []
const chapter = (value: unknown, least = 1) => {
  const n = value === null || value === '' ? NaN : Number(value)
  return Number.isInteger(n) && n >= least && n <= 999 ? n : undefined
}

/**
 * Splits a planning answer into what to read and what it suggests remembering. The suggestions are lines that
 * start with @@. Nothing in them can be trusted to be there, and none of it counts until the author says so.
 */
export function splitNotes(reply: string): { text: string; notes: Note[] } {
  const said: string[] = []
  const notes: Note[] = []
  for (const l of reply.split('\n')) {
    // Half a marker, still on its way in.
    if (/^\s*@$/.test(l)) continue
    if (!/^\s*@@/.test(l)) {
      said.push(l)
      continue
    }
    try {
      const n = JSON.parse(l.slice(l.indexOf('{'), l.lastIndexOf('}') + 1))
      const kind = KINDS.find(k => k === n.kind)
      const text = line(n.text)
      if (!kind || !text || notes.some(o => o.text === text) || notes.length >= 5) continue
      const at = chapter(n.chapter)
      const reveal = chapter(n.reveal, 0)
      notes.push({
        id: uid('note'),
        kind,
        text,
        status: STANDINGS.find(s => s === n.status) ?? 'proposed',
        who: names(n.who),
        knows: names(n.knows),
        why: line(n.why, 300),
        ...(at !== undefined && { chapter: at }),
        ...(reveal !== undefined && { reveal }),
      })
    } catch {
      // A line cut off halfway says nothing worth keeping.
    }
  }
  return { text: said.join('\n').trim(), notes }
}

/** A suggestion as the co-writer wrote it, but with the standing the author gave it. */
export const noteLine = ({ kind, status, text, who, chapter, reveal, knows, why }: Note) =>
  `@@ ${JSON.stringify({ kind, status, text, who, chapter, reveal, knows, why: why || undefined })}`

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
export const findEntity = (project: Project, name: string): Entity | undefined =>
  project.entities.find(e => [e.name, ...e.aliases, ...(e.from ?? []).flatMap(l => [l.name, ...l.aliases])].some(n => same(n, name))) ??
  project.entities.find(e => e.kind === 'character' && e.name.split(' ').some(part => same(part, name)))

export const today = () => new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric' })

/** Puts a suggestion into the story, as the author judged it. Returns how to take it back out. */
export function keepNote(app: AppDispatch, project: Project, note: Note, status: Standing): () => void {
  const at = { project: project.id }
  const kinds = { person: 'character', place: 'location', rule: 'lore' } as const
  if (note.kind in kinds && status === 'confirmed') {
    const kind = kinds[note.kind as keyof typeof kinds]
    const name = note.who[0] ?? ''
    const known = name ? findEntity(project, name) : undefined
    const entity: Entity = known
      ? { ...known, summary: [known.summary, note.text].filter(Boolean).join(' ') }
      : {
          id: uid(kind), kind, name: name || note.text.split(' ').slice(0, 4).join(' '), aliases: [], role: '',
          summary: note.text, traits: [], appears: [],
        }
    app(library.entityPut({ ...at, entity }))
    return () => app(known ? library.entityPut({ ...at, entity: known }) : library.entityRemoved({ ...at, id: entity.id }))
  }
  if (note.kind === 'decision' || note.kind in kinds) {
    const decision: Decision = { id: uid('decision'), text: note.text, reason: note.why, date: today(), status }
    app(library.decisionPut({ ...at, decision }))
    return () => app(library.decisionRemoved({ ...at, id: decision.id }))
  }
  const ids = (list: string[]) => [...new Set(list.flatMap(n => findEntity(project, n)?.id ?? []))]
  const who = ids(note.who)
  const knows = ids(note.knows)
  const plan: Plan = {
    id: uid('plan'),
    text: note.text,
    kind: note.kind as PlanKind,
    status,
    ...(note.chapter && { chapter: note.chapter }),
    ...(note.reveal !== undefined && { reveal: note.reveal }),
    ...(who.length && { who }),
    ...(knows.length && { knows: knows.map(id => ({ who: id })) }),
    ...(note.why && { why: note.why }),
  }
  app(library.planPut({ ...at, plan }))
  return () => app(library.planRemoved({ ...at, id: plan.id }))
}
