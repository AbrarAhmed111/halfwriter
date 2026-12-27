import fs from 'fs'
import { describe, expect, it } from '@jest/globals'
import { aeloria } from '@/ledger/__fixtures__/aeloria'
import { chaptersOf, countWords, toPlain } from '@/utils/text'
import { corrow, days } from '../corrow'
import { conversations } from '../questions'

const plain = (project: ReturnType<typeof aeloria>) => chaptersOf(project).map(c => c.scenes.map(s => toPlain(s.html)).join('\n'))

describe('the test of intelligence', () => {
  const book = corrow()
  it('has a long book that says each planted thing where it should', () => {
    const chapters = plain(book.project)
    expect(chapters.reduce((n, t) => n + countWords(t), 0)).toBeGreaterThan(30_000)
    for (const [n, day] of Object.entries(days)) for (const line of day.text) expect(chapters[Number(n) - 1]).toContain(line)
  })
  it('has a record that quotes the pages', () => {
    for (const [n, { told, text }] of Object.entries(days))
      for (const { quote } of [...(told?.items ?? []), ...(told?.learnt ?? []), ...(told?.feelings ?? [])]) expect({ n, found: text.join('\n').includes(quote), quote }).toMatchObject({ found: true })
  })
  it('has questions with names of their own, and people who are in the book', () => {
    const ids = conversations.flatMap(c => c.questions.map(q => q.id))
    expect(new Set(ids).size).toBe(ids.length)
    const people = { aeloria: aeloria().entities, corrow: book.project.entities }
    for (const c of conversations) if (c.meet) expect(people[c.book].map(e => e.id)).toContain(c.meet.who)
  })
  /** For evals/run.py, which reads the questions from here. */
  it('can be written down', () => {
    const all = JSON.stringify(conversations, (_, v) => (v instanceof RegExp ? { source: v.source, flags: v.flags } : v), 1)
    expect(JSON.parse(all)).toHaveLength(conversations.length)
    if (process.env.EVAL_QUESTIONS) fs.writeFileSync(process.env.EVAL_QUESTIONS, all)
  })
})
