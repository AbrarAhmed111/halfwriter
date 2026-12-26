import { locate } from '@/utils/text'
import { noteLine } from '@/memory/notes'
import type { Message, Project } from '@/utils/types'
import type { Turn } from '@/utils/writer'

/** The changes an answer made, the way it asked for them. */
const changed = ({ done = [], undone }: Message) => {
  const made = done.filter(d => !d.failed).map(d => `@@ ${d.ask}`)
  const missed = done.filter(d => d.failed).map(d => `(This didn’t work: ${d.ask})`)
  return [...(undone && made.length ? ['(The author took these changes back:)'] : []), ...made, ...missed]
}

/** What was asked and answered so far, for a follow-up question to build on. */
export const historyOf = (chat: Message[]): Turn[] =>
  chat
    .flatMap((question, i) => {
      const reply = chat[i + 1]
      if (question.from !== 'you' || reply?.from !== 'ai' || reply.failed) return []
      const content = question.text.join('\n').trim().slice(0, 20_000)
      // With what it suggested, or it wouldn't know what a “no” is about.
      const said = [...reply.text, ...(reply.notes ?? []).map(noteLine), ...changed(reply)].join('\n').trim().slice(0, 20_000)
      if (!said) return []
      return [
        { role: 'user' as const, content },
        { role: 'assistant' as const, content: said },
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
