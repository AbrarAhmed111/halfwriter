import { bare } from '@/edit/format'
import type { EditSession } from '@/edit/types'
import { clip } from '@/utils/cowriter'
import { locate } from '@/utils/text'
import { startOf } from '@/memory/window'
import { refusesToWrite } from './asks'
import { claimsSaved } from './follow'
import { unlabelled } from './context'
import type { Done, Message, Note, Project } from '@/utils/types'
import type { Turn } from '@/utils/writer'

type Edits = Record<string, EditSession | undefined>
const short = (text: string) => clip(text, 400)

/** The changes an answer made, the way it asked for them, with what became of each. */
const changed = ({ done = [], undone }: Message) => {
  const made = done.filter(d => !d.failed && !d.asks && !d.declined)
  const back = made.filter(d => undone || d.undone)
  const lines = (all: Done[]) => all.flatMap(d => [
    `@@ ${d.ask}`,
    ...(d.what ?? []).map(w => `(${w.label} was “${short(w.was)}” and is now “${short(w.now)}”.)`),
  ])
  return [
    ...(back.length ? ['(The author took these changes back:)', ...lines(back)] : []),
    ...lines(made.filter(d => !back.includes(d))),
    ...done.filter(d => d.asks).map(d => `(The author hasn’t agreed to this yet, so it isn’t done: ${d.ask})`),
    ...done.filter(d => d.declined).map(d => `(The author said no to this: ${d.ask})`),
    ...done.filter(d => d.failed).map(d => `(This didn’t work: ${d.ask})`),
  ]
}

/** What an answer of an earlier version suggested keeping, with what the author made of it. */
const suggested = ({ kind, status, text, chapter, settled }: Note) => {
  const what = `${kind}${chapter ? ` in chapter ${chapter}` : ''}: ${text}`
  if (settled === 'dropped') return `(You suggested this, and the author didn’t want it kept. ${what})`
  if (settled) return `(You suggested this, and the author kept it as ${status}. ${what})`
  return `(Only your suggestion. The author hasn’t answered it. ${what})`
}

/** What became of what the author told, so that it isn't brought up again. */
const heard = ({ found, done, text }: Message) => {
  // An AI that reads that it saved something believes it.
  if (!found && !done?.length && claimsSaved(text.join('\n'))) return ['(That was wrong: nothing was saved by this.)']
  if (!found || found.state === 'nothing') return []
  const what = found.points.join('; ') || short([...new Set(found.saved?.map(s => `${s.title}, ${s.label}: ${s.now}`))].join('; '))
  if (!what) return []
  return [found.state === 'saved' ? `(The author saved this to the notes: ${what})` : found.state === 'ignored' ? `(The author didn’t want this saved, so don’t offer it again: ${what})` : `(The author is being asked whether to save this. It isn’t in the notes yet: ${what})`]
}

/** What became of the changes it suggested for the pages, so it can say exactly what they were. */
const onPages = ({ pages = [] }: Message, edits: Edits) =>
  pages.flatMap(({ edit, ask }) => {
    const doc = edits[edit]
    const stands = { open: 'the author hasn’t decided yet', kept: 'now in the story', refused: 'turned down by the author', gone: 'not made' }
    return [
      `@@ ${ask}`,
      ...(doc?.changes ?? []).slice(0, 8).map(c => {
        const was = c.paras.map(p => doc!.paras.find(x => x.id === p)?.text ?? '').join(' ')
        return `(On the page, ${stands[c.state]}: “${short(bare(was))}” becomes “${short(bare(c.to.join(' ')))}”.)`
      }),
      ...(doc && !doc.changes.length ? ['(Nothing on the page was changed.)'] : []),
    ]
  })

/** Letters of an older draft that go along. The last one is sent whole. */
const DRAFTED = 700

/** A draft with what became of it, so that it isn't taken for a part of the book. */
const drafted = ({ text, draft }: Message, whole: boolean) => {
  const all = text.join('\n\n').trim()
  const words = whole || all.length <= DRAFTED * 2 ? all.slice(0, 19_000) : `${all.slice(0, DRAFTED)}\n[…]\n${all.slice(-DRAFTED)}`
  return `(You wrote this draft for chapter ${draft!.chapter}. ${draft!.state === 'kept' ? 'The author put it in the book.' : 'It isn’t in the book yet.'})\n${words}`
}

/** Stands in for an answer that never came. Without the question, a “?” sent after it would be about nothing. */
const UNANSWERED = '(This was never answered.)'

/** A question as it is sent, with the words of the story it is about. */
export const askedOf = (q: string, about?: string) => (about ? `About “${about}”: ${unmarked(q)}` : unmarked(q))

/** “@Mara Voss” picks a name from a list while typing. What is meant is only the name. */
export const unmarked = (q: string) => q.replace(/(^|[\s(“"'‘])@(?=[\p{L}\d])/gu, '$1')

/** Questions with their answers that are sent along whole, at least. What was said before those can be looked up. */
export const RECENT = 10

/** Without what the author took out. */
export const present = (chat: Message[]) => chat.filter(m => !m.gone)

/** The questions whose exchanges are sent along whole, and those before them in a line each. */
export function apart(chat: Message[]) {
  const questions = present(chat).filter(m => m.from === 'you')
  const start = startOf(questions.length, RECENT)
  const older = questions.slice(0, start)
  return {
    recent: questions.slice(start).map(m => m.id),
    older: older.slice(-60).map(m => clip(askedOf(m.text.join(' '), m.about && clip(m.about, 60)), 160)),
  }
}

/** What was asked and answered so far, for a follow-up question to build on. */
export const historyOf = (chat: Message[], edits: Edits = {}, project?: Project): Turn[] => {
  const newest = present(chat).filter(m => m.draft).pop()
  const turns = present(chat)
    .flatMap((question, i, all) => {
      const reply = all[i + 1]
      if (question.from !== 'you' || reply?.from !== 'ai') return []
      const content = askedOf(question.text.join('\n').trim(), question.about).slice(0, 20_000)
      // With what it suggested, or it wouldn't know what a “no” is about.
      // An AI that reads that it once refused refuses again.
      const said = reply.failed || (!reply.draft && refusesToWrite(reply.text.join(' '))) ? '' : reply.draft ? drafted(reply, reply === newest) : [...reply.text.map(t => unlabelled(t, project)), ...(reply.notes ?? []).map(suggested), ...changed(reply), ...heard(reply), ...onPages(reply, edits)].join('\n').trim().slice(0, 20_000)
      return [
        { role: 'user' as const, content },
        { role: 'assistant' as const, content: said || UNANSWERED },
      ]
    })
  return turns.slice(startOf(turns.length / 2, RECENT) * 2)
}

/** One chip a chapter, however many of its scenes the answer drew on. */
export const chapters = (project: Project, scenes: string[]) => {
  const seen = new Set<string | undefined>()
  return scenes.filter(s => {
    const id = locate(project, s)?.chapter.id
    return seen.has(id) ? false : seen.add(id)
  })
}
