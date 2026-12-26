import { isPast } from '@/store/series'
import { findNames } from '@/utils/names'
import { firstName, locate, toPlain } from '@/utils/text'
import type { Project } from '@/utils/types'
import { namedIn, remember, type Chunk } from './chunks'
import { termsOf } from './search'

/** Whether readers of this chapter are still in the dark about it. */
export const isHidden = (chunk: Chunk, chapter: number) =>
  chunk.reveal !== undefined && (chunk.reveal === 0 || chunk.reveal > chapter)

/** Whether it has happened by this chapter, as far as the story goes. */
export const isAhead = (chunk: Chunk, chapter: number) => (chunk.chapter ?? 0) > chapter

/** One hidden thing, with who may know what. Written for an editor who must stay silent about it. */
export function warning(project: Project, chunk: Chunk, chapter: number, present: string[]) {
  const name = (id: string) => {
    const entity = project.entities.find(e => e.id === id)
    return entity && (entity.kind === 'character' ? firstName(entity.name) : entity.name)
  }
  const when =
    chunk.chapter && chunk.source !== 'overview'
      ? chunk.chapter > chapter
        ? `Chapter ${chunk.chapter} (still to come): `
        : chunk.chapter === chapter
          ? 'This chapter: '
          : `Chapter ${chunk.chapter} (earlier): `
      : ''
  const said = [chunk.title, chunk.body.replace(/([^.!?…”"])\n/g, '$1. ').replace(/\n/g, ' ')]
    .filter(Boolean)
    .join(': ')
  const hidden = isHidden(chunk, chapter)
  const readers = !hidden ? '' : chunk.reveal ? `Readers must not learn this before chapter ${chunk.reveal}.` : 'Readers must never be told this.'
  const knowers = new Map(chunk.knows.map(k => [k.who, k.from ?? 0]))
  const knows = [...knowers].filter(([, from]) => from <= chapter).map(([who]) => name(who)).filter(Boolean)
  const dark = knowers.size
    ? present
        .filter(id => project.entities.find(e => e.id === id)?.kind === 'character')
        .filter(id => (knowers.get(id) ?? Infinity) > chapter).map(name).filter(Boolean)
    : []
  return [
    `${when}${said}`.replace(/([^.!?…”"])$/, '$1.'),
    readers,
    knows.length > 0 && `Knows it by now: ${knows.join(', ')}.`,
    dark.length > 0 && `Doesn’t know it yet: ${dark.join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ')
}

export interface Slip {
  kind: 'new' | 'secret'
  text: string
}

/**
 * Reads what the co-writer wrote and says where it went further than it may: someone or something the passage
 * didn't have, or words that touch a secret readers aren't due yet. Needs no AI, so every change gets checked.
 */
export function slips(project: Project, sceneId: string, before: string, after: string): Slip[] {
  const at = locate(project, sceneId)
  if (!at) return []
  const page = `${toPlain(at.scene.html)}\n${before}`
  const found: Slip[] = []

  const had = new Set(namedIn(project.entities, page))
  const known = project.entities.filter(e => e.kind !== 'lore' && !had.has(e.id) && namedIn([e], after).length)
  known.forEach(e => found.push({ kind: 'new', text: e.name }))
  // Said twice, so that even one mention counts as a name.
  const lower = page.toLowerCase()
  findNames([after, after])
    .filter(n => !lower.includes(n.name.toLowerCase()) && !known.some(e => namedIn([e], n.name).length))
    .forEach(n => found.push({ kind: 'new', text: n.name }))

  const old = new Set(termsOf(page))
  const fresh = new Set(termsOf(after).filter(t => !old.has(t)))
  // A name on its own gives nothing away, and is reported above.
  const names = new Set(project.entities.flatMap(e => termsOf([e.name, ...e.aliases].join(' '))))
  for (const chunk of remember(project).chunks) {
    if (chunk.pastOnly && !isPast(project, at.chapter)) continue
    if (chunk.status !== 'canon' || !isHidden(chunk, at.chapterNo)) continue
    const telling = [...new Set(termsOf(chunk.body))].filter(t => !names.has(t))
    const said = telling.filter(t => fresh.has(t))
    if (said.length >= 2 || (said.length === 1 && telling.length <= 2))
      found.push({ kind: 'secret', text: chunk.body.split('\n')[0] })
  }
  return found
}

/** What to tell the author, or null when there is nothing to tell. */
export function slipNote(found: Slip[]) {
  const secret = found.find(s => s.kind === 'secret')
  const cut = (text: string) => (text.length > 80 ? `${text.slice(0, text.lastIndexOf(' ', 80))}…` : text)
  if (secret) return `Look closely before you keep this. It may give away: “${cut(secret.text)}”`
  const names = found.map(s => s.text)
  if (names.length) return `This brings in ${names.slice(0, 3).join(', ')}, which your passage didn’t have.`
  return null
}
