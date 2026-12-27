import { describe, expect, it } from '@jest/globals'
import type { Message } from '@/utils/types'
import { novel } from '../__fixtures__/story'
import { aimOf, seeking } from '../ask'
import { termsOf } from '../search'

const you = (text: string): Message => ({ id: text, from: 'you', text: [text], cites: [] })
const ai = (text: string, failed?: boolean): Message => ({ id: `ai-${text}`, from: 'ai', text: [text], cites: [], failed })
const project = novel()

describe('what a question is looked up by', () => {
  it('goes back to the question a “?” is still waiting on', () => {
    const text = seeking(project, '?', [you('how do john dies?'), ai('We couldn’t reach the server.', true)])
    expect(text).toContain('how do john dies?')
    expect(text).not.toContain('server')
    expect(aimOf(project, text, 5).who).toEqual(['john'])
  })
  it('follows “he” and “why” back to who was talked about', () => {
    const chat = [you('Who keeps the lighthouse?'), ai('Fenn keeps it.')]
    expect(aimOf(project, seeking(project, 'why does he do it?', chat), 5).who).toEqual(['fenn'])
    const longer = [...chat, you('why?'), ai('Nobody says.')]
    expect(seeking(project, 'and then?', longer)).toContain('Who keeps the lighthouse?')
  })
  it('leaves a question that stands on its own alone', () => {
    const chat = [you('Who keeps the lighthouse?'), ai('Fenn keeps it.')]
    for (const q of ['Who is Mara?', 'What happens in chapter 3?', 'When does the ferry leave the harbour?'])
      expect(seeking(project, q, chat)).toBe(q)
  })
  it('finds a death however it is put', () => {
    expect(new Set(['die', 'dies', 'died', 'dying', 'dead', 'death'].flatMap(termsOf)).size).toBe(1)
    expect(aimOf(project, 'who died?', 5).kinds).toContain('plan')
  })
})
