import { knownLines, unclearIn, type Turn } from '@/check/conflicts'
import { gently, namedIn, remember } from '@/memory/chunks'
import { chaptersOf, locate, writtenChapters } from '@/utils/text'
import type { Entity, Project } from '@/utils/types'
import { scanOf, speechIn } from './scan'
import type { Kept, Review } from './types'

/** Letters sent at once. Smaller parts than the check for contradictions has, because judging takes closer reading. */
export const SIZES = {
  online: { story: 40_000, known: 40_000, meant: 16_000, people: 12_000, cast: 12, facts: 12 },
  own: { story: 4_000, known: 1_200, meant: 800, people: 900, cast: 3, facts: 4 },
}
export type Size = (typeof SIZES)['online']

/** A passage an answer may point to by a short name. */
export type Refs = Map<string, { scene: string; quote: string }>

export interface Line {
  scene: string
  chapter: number
  text: string
}

/** What each person says, as far as the page makes it plain who is talking. */
export async function linesOf(project: Project): Promise<Map<string, Line[]>> {
  const people = project.entities.filter(e => e.kind === 'character')
  const lines = new Map<string, Line[]>()
  const scenes = chaptersOf(project).flatMap((c, i) => c.scenes.map(scene => ({ scene, chapter: i + 1 })))
  const paragraphs = scenes.flatMap(s => scanOf(s.scene).paragraphs.map(text => ({ ...s, text })))
  await gently(people.length ? paragraphs : [], ({ scene, chapter, text }) => {
    const speech = speechIn(text)
    if (!speech.length) return
    let told = ''
    let at = 0
    for (const [from, to] of speech) {
      told += `${text.slice(at, from)} `
      at = to
    }
    told += text.slice(at)
    // With two people around, or a long description, it could be anyone.
    if (!told.trim() || told.length > 200) return
    const [who, other] = namedIn(people, told)
    // The first stretch is one piece of the text as written, so it can be quoted back.
    const said = text.slice(...speech[0]).replace(/^[“"«„‘'\s]+|[”"»’'\s]+$/g, '')
    if (!who || other || said.length < 12 || said.length > 260 || said.includes('\n')) return
    lines.set(who, [...(lines.get(who) ?? []), { scene: scene.id, chapter, text: said }])
  })
  return lines
}

const spreadOut = <T,>(list: T[], most: number) =>
  list.length <= most ? list : Array.from({ length: most }, (_, i) => list[Math.floor((i * list.length) / most)])

const LINES = 5

/** The people of a part: how they are meant to talk, and how they talked before. */
function peopleIn(project: Project, turn: Turn, lines: Map<string, Line[]>, size: Size, refs: Refs) {
  const here = new Set(turn.scenes.values())
  const first = Math.min(...[...here].map(s => locate(project, s)?.chapterNo ?? Infinity))
  const saysHere = (e: Entity) => lines.get(e.id)?.filter(l => here.has(l.scene)).length ?? 0
  const cast = project.entities
    .filter(e => e.kind === 'character' && saysHere(e))
    .sort((a, b) => saysHere(b) - saysHere(a)).slice(0, size.cast)
  const out: string[] = []
  let left = size.people
  for (const e of cast) {
    const others = lines.get(e.id)!.filter(l => !here.has(l.scene))
    const before = others.filter(l => l.chapter <= first)
    const picked = spreadOut(before.length > 1 ? before : others, LINES)
    const about = [
      `## ${e.name}`,
      e.role && `Role: ${e.role}`,
      e.traits.length && `Traits: ${e.traits.join(', ')}`,
      e.wants && `Wants: ${e.wants}`,
      e.speech && `Talks like this: ${e.speech}`,
    ].filter(Boolean).join('\n')
    const text = [about, ...picked.map((l, i) => `V${refs.size + i + 1}. Chapter ${l.chapter}: "${l.text}"`)].join('\n')
    if ((left -= text.length) < 0) break
    picked.forEach(l => refs.set(`V${refs.size + 1}`, { scene: l.scene, quote: l.text }))
    out.push(text)
  }
  return out.join('\n\n')
}

/** What the author plans, keeps back or leaves open on purpose. None of it is a fault. */
export function meantIn(project: Project, room: number) {
  let left = room
  return remember(project).chunks
    .filter(c => ['plan', 'secret'].includes(c.kind) && c.status !== 'rejected' && c.status !== 'written')
    .flatMap(c => {
      const when = c.reveal === 0 ? ' (readers are never told)' : c.reveal ? ` (readers learn it in chapter ${c.reveal})` : ''
      const line = `- ${[c.title, c.body.replace(/\s*\n\s*/g, ' ')].filter(Boolean).join(': ')}${when}`
      return (left -= line.length) >= 0 ? [line] : []
    })
}

const linkedTo = (project: Project) =>
  project.threads.flatMap(t => {
    if (!t.planted) return []
    const no = (scene: string) => locate(project, scene)?.chapterNo ?? '?'
    const later = [
      ...(t.touched ?? []).map(s => `comes up again in chapter ${no(s.scene)}`),
      t.paid && `is paid off in chapter ${no(t.paid.scene)}`,
      !t.paid && t.payoff && `will be paid off in chapter ${t.payoff}`,
    ].filter(Boolean)
    return [`- ${t.name}: planted in chapter ${no(t.planted.scene)}${later.length ? `, ${later.join(', ')}` : ', still open, and the author knows'}`]
  })

/** What one request says. `facts` come from other parts, and are named K1, K2 by their place in the list. */
export function contextOf(
  project: Project, review: Review, turn: Turn, facts: Kept[], lines: Map<string, Line[]>, last: boolean, size: Size,
): { context: string; refs: Refs } {
  const refs: Refs = new Map()
  const people = peopleIn(project, turn, lines, size, refs)
  facts.forEach((f, i) => refs.set(`K${i + 1}`, f))
  const waits = (f: Kept) => Boolean(f.open && !f.closed)
  const known = knownLines(project, turn, facts, size.known, f => (waits(f) ? '[still open] ' : ''), waits)
  const meant = [...meantIn(project, size.meant), ...linkedTo(project), ...unclearIn(project)]
  const here = new Set(turn.scenes.values())
  const settled = [
    ...review.findings.filter(f => f.status !== 'open' && f.status !== 'gone' && (f.loose || here.has(f.at.scene)))
      .map(f => `- "${f.at.mark}": ${f.text}`),
    ...project.issues.filter(i => i.status === 'intentional' && [i.earlier, i.now].some(x => here.has(x.scene)))
      .map(i => `- "${i.earlier.mark}" and "${i.now.mark}": ${i.title}`),
  ].slice(size === SIZES.own ? -5 : -60)
  const context = [
    people && `<people>\n${people}\n</people>`,
    known.length && `<known>\n${known.join('\n')}\n</known>`,
    meant.length && `<meant>\n${meant.join('\n')}\n</meant>`,
    settled.length && `<settled>\n${settled.join('\n')}\n</settled>`,
    `<story>\n${turn.text.trim()}\n</story>`,
    !last
      ? `More of the story follows. Add up to ${size.facts} facts for it.`
      : review.finished
        ? `There is nothing more to read, and the book is finished. Add up to ${size.facts} facts, and say what was left open.`
        : `There is nothing more to read so far: ${writtenChapters(project)} chapters are written, and more will follow. Add up to ${size.facts} facts. Nothing can be called left open yet.`,
  ].filter(Boolean).join('\n\n')
  return { context, refs }
}
