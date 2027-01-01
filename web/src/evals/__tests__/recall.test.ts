import { expect, it } from '@jest/globals'
import { recordFor } from '@/ledger/brief'
import { seeking } from '@/memory/ask'
import { gather } from '@/memory/gather'
import type { Message } from '@/utils/types'
import { corrow } from '../corrow'
import { conversations } from '../questions'

/** Said in the conversation itself, which is sent along and never looked up. */
const SAID = ['the last line of the book has to be about the small door', 'the Long Night']

it('finds nearly every passage that a question about a whole book needs, without an account or an AI', async () => {
  const { project, reads } = corrow()
  const before: Message[] = []
  const missing: string[] = []
  let all = 0
  for (const q of conversations.find(c => c.id === 'chat-corrow')!.questions) {
    const text = seeking(project, q.ask, before)
    before.push({ id: q.id, from: 'you', text: [q.ask], cites: [] })
    const { pieces } = await gather(project, { job: 'chat', scene: project.current, text, ask: q.ask, off: [] })
    const given = pieces.map(p => p.text).join('\n') + recordFor(project, reads, text)
    const needs = q.needs.filter(n => !SAID.includes(n))
    all += needs.length
    missing.push(...needs.filter(n => !given.includes(n)))
  }
  expect(all).toBe(30)
  // 20 of 30 before there was a second look. Whoever makes it worse has to say so here.
  expect(missing.length).toBeLessThanOrEqual(3)
}, 30_000)
