import { bare } from '@/edit/format'
import type { EditSession } from '@/edit/types'
import { clip } from '@/utils/cowriter'
import { locate } from '@/utils/text'
import { noteLine } from '@/memory/notes'
import type { Message, Project } from '@/utils/types'
import type { Turn } from '@/utils/writer'

type Edits = Record<string, EditSession | undefined>
const short = (text: string) => clip(text, 400)

/** The changes an answer made, the way it asked for them. */
const changed = ({ done = [], undone }: Message) => {
  const made = done.filter(d => !d.failed).flatMap(d => [
    `@@ ${d.ask}`,
    ...(d.what ?? []).map(w => `(${w.label} was “${short(w.was)}” and is now “${short(w.now)}”.)`),
  ])
  const missed = done.filter(d => d.failed).map(d => `(This didn’t work: ${d.ask})`)
  return [...(undone && made.length ? ['(The author took these changes back:)'] : []), ...made, ...missed]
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

/** Stands in for an answer that never came. Without the question, a “?” sent after it would be about nothing. */
const UNANSWERED = '(This was never answered.)'

/** A question as it is sent, with the words of the story it is about. */
export const askedOf = (q: string, about?: string) => (about ? `About “${about}”: ${q}` : q)

/** What was asked and answered so far, for a follow-up question to build on. */
export const historyOf = (chat: Message[], edits: Edits = {}): Turn[] =>
  chat
    .flatMap((question, i) => {
      const reply = chat[i + 1]
      if (question.from !== 'you' || reply?.from !== 'ai') return []
      const content = askedOf(question.text.join('\n').trim(), question.about).slice(0, 20_000)
      // With what it suggested, or it wouldn't know what a “no” is about.
      const said = reply.failed ? '' : [...reply.text, ...(reply.notes ?? []).map(noteLine), ...changed(reply), ...onPages(reply, edits)].join('\n').trim().slice(0, 20_000)
      return [
        { role: 'user' as const, content },
        { role: 'assistant' as const, content: said || UNANSWERED },
      ]
    })
    .slice(-20)

/** One chip a chapter, however many of its scenes the answer drew on. */
export const chapters = (project: Project, scenes: string[]) => {
  const seen = new Set<string | undefined>()
  return scenes.filter(s => {
    const id = locate(project, s)?.chapter.id
    return seen.has(id) ? false : seen.add(id)
  })
}
