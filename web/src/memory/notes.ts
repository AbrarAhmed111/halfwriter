import type { AppDispatch } from '@/store/store'
import { library } from '@/store/librarySlice'
import { uid } from '@/utils/text'
import type { Decision, Entity, Note, Plan, PlanKind, Project, Standing } from '@/utils/types'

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
