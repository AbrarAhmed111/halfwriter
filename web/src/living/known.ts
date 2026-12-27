import { chaptersOf, firstName, writtenChapters } from '@/utils/text'
import { namedIn, remember } from '@/memory/chunks'
import { termsOf } from '@/memory/search'
import type { Entity, Project } from '@/utils/types'

/** Letters of memory sent with a question. Models on the writer's own computer hold far less. */
export const ROOM = { online: 60_000, own: 6_000 }

/** What someone doesn't know at a point in the story: the author's own list, what they learn later, and plans kept from them. */
export function darkTo(project: Project, person: Entity, chapter: number): string[] {
  const plans = (project.plans ?? []).filter(p => {
    if (p.status === 'rejected') return false
    const knower = p.knows?.find(k => k.who === person.id)
    if (knower) return (knower.from ?? 0) > chapter
    return p.kind === 'secret' || p.reveal !== undefined || (p.chapter ?? 0) > chapter
  })
  return [
    ...(person.unaware ?? []),
    ...(person.learns ?? []).filter(l => l.chapter > chapter).map(l => l.text),
    ...(person.arc ?? []).filter(a => a.chapter > chapter).map(a => a.text),
    ...plans.map(p => p.text),
    ...project.intents.map(i => i.text),
    ...(project.overview?.ending ? [project.overview.ending] : []),
  ]
}

const sentences = (text: string) => text.match(/[^.!?…]+(?:[.!?…]+[”"’']?|$)\s*/g) ?? []

/** Leaves out the sentences of a note that say something they don't know. An AI can't give away what it never gets. */
export function without(text: string | undefined, dark: string[], names: Set<string>) {
  const secrets = dark.map(d => [...new Set(termsOf(d))].filter(t => !names.has(t))).filter(s => s.length)
  return sentences(text ?? '')
    .filter(s => {
      const said = new Set(termsOf(s))
      return !secrets.some(secret => {
        const shared = secret.filter(t => said.has(t)).length
        return shared >= 2 || (shared === 1 && secret.length <= 2)
      })
    })
    .join('')
    .trim()
}

/** Everything a character has to go on at the end of a chapter, and nothing that comes later or is kept from them. */
export function mindOf(project: Project, person: Entity, chapter: number, room: number) {
  const dark = darkTo(project, person, chapter)
  const names = new Set(project.entities.flatMap(e => termsOf([e.name, ...e.aliases].join(' '))))
  const open = (text?: string) => without(text, dark, names)
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name
  const list = (title: string, lines: string[]) => {
    const kept = lines.map(open).filter(Boolean)
    return kept.length ? `${title}\n${kept.map(l => `- ${l}`).join('\n')}` : ''
  }
  const about = [
    `Your name: ${person.name}`,
    ...([
      ['Who you are', [person.role, person.summary].filter(Boolean).join('. ')],
      ['Before the story', person.past],
      ['What you want', person.wants],
      ['How you talk', person.speech],
    ] as const).map(([label, text]) => {
      const said = open(text)
      return said && `${label}: ${said}`
    }),
    list('What you are like:', person.traits),
    list('People in your life:', (person.relationships ?? []).map(r => `You: ${r.verb} ${nameOf(r.to) ?? 'someone'}`)),
    list('What you know:', [
      ...(person.knows ?? []),
      ...(person.learns ?? []).filter(l => l.chapter <= chapter).map(l => l.text),
    ]),
    // The author said in so many words that they know these, so nothing is taken out.
    (project.plans ?? [])
      .filter(p => p.status !== 'rejected' && p.status !== 'proposed' && p.knows?.some(k => k.who === person.id && (k.from ?? 0) <= chapter))
      .map(p => `- You are in on this, and keep it to yourself unless you have a reason not to: ${p.text}`)
      .join('\n'),
  ].filter(Boolean).join('\n').slice(0, Math.floor(room / 2))

  // How someone has talked so far says more than any note. The latest passages come first when there isn't room for all.
  let left = room - about.length
  const lived = remember(project).chunks
    .filter(c => c.kind === 'prose' && (c.chapter ?? 0) <= chapter && c.who.includes(person.id))
    .reverse()
    .filter(c => (left -= c.body.length + 20) >= 0)
    .reverse()
  const pages = lived.map(c => `(Chapter ${c.chapter})\n${c.body}`).join('\n\n')
  return { text: [`<you>\n${about}\n</you>`, pages && `<pages>\n${pages}\n</pages>`].filter(Boolean).join('\n\n'), dark, passages: lived.length }
}

/** Words of an answer that touch something the character can't know yet, to tell the author about. */
export function letsSlip(project: Project, person: Entity, chapter: number, asked: string, answer: string) {
  const names = new Set(project.entities.flatMap(e => termsOf([e.name, ...e.aliases].join(' '))))
  const said = new Set(termsOf(asked))
  // What the author brought up themself is no slip.
  const fresh = new Set(termsOf(answer).filter(t => !said.has(t)))
  return darkTo(project, person, chapter).find(d => {
    const telling = [...new Set(termsOf(d))].filter(t => !names.has(t))
    const hit = telling.filter(t => fresh.has(t)).length
    return hit >= 2 || (hit === 1 && telling.length <= 2)
  })
}

/** Chapters someone can be met at the end of. */
export const chaptersToMeet = (project: Project) =>
  chaptersOf(project).slice(0, writtenChapters(project)).map((c, i) => ({ no: i + 1, title: c.title }))

/** Who and what a text names. */
export const castOf = (project: Project, text: string) => {
  const here = new Set(namedIn(project.entities, text))
  return project.entities.filter(e => here.has(e.id))
}

export const shortName = (e: Entity) => (e.kind === 'character' ? firstName(e.name) : e.name)
