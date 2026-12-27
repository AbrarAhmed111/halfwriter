import { excerptOf } from '@/check/conflicts'
import { chapterOf } from '@/ledger/brief'
import { ledgerOf } from '@/ledger/ledger'
import { sharesWords } from '@/ledger/mind'
import type { Reads } from '@/ledger/types'
import { uid } from '@/utils/text'
import type { NoteUpdate, Project } from '@/utils/types'
import { refusalOf } from './notice'

const MOST = 20
/** This much alike, two lines say the same thing. */
const ALIKE = 3

/**
 * What people find out on the pages that the notes don't have. Taken from the readings, so no AI is asked. Only what
 * others kept secret or what somebody has to be told counts: the notes are the author's, not a list of everything.
 */
export function findOuts(project: Project, reads: Reads): NoteUpdate[] {
  const ledger = ledgerOf(project, reads)
  const known = new Set([...(project.updates ?? []).map(refusalOf), ...(project.unwanted ?? [])])
  const out: NoteUpdate[] = []
  for (const k of ledger.knowings) {
    const item = k.item ? ledger.byId.get(k.item) : undefined
    const person = project.entities.find(e => e.id === k.who)
    if (!person || item?.kind !== 'fact' || item.common || item.unsure || item.truth !== 'true') continue
    if (k.stance !== 'knows' || k.wrong || k.part || !['told', 'read', 'worked out'].includes(k.how)) continue
    const chapter = chapterOf(ledger, k.span)
    const excerpt = k.quote ? excerptOf(project, k.scene, k.quote) : null
    if (!chapter || !excerpt) continue
    const noted = [...(person.knows ?? []), ...(person.learns ?? []).map(l => l.text)]
    if (noted.some(n => n === item.text || sharesWords(n, item.text) >= ALIKE)) continue
    const update: NoteUpdate = { id: uid('update'), who: k.who, why: '', excerpt, learns: { text: item.text, chapter } }
    if (known.has(refusalOf(update))) continue
    known.add(refusalOf(update))
    out.push(update)
  }
  return out.slice(0, MOST)
}
