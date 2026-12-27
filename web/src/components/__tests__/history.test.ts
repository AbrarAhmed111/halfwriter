import { describe, expect, it } from '@jest/globals'
import { historyOf } from '@/components/write/history'
import type { Message, Note } from '@/utils/types'

const note = (more: Partial<Note> = {}): Note => ({
  id: 'n1', kind: 'twist', status: 'proposed', text: 'She died that night.', who: [], knows: ['Kevin'], why: '', chapter: 41, ...more,
})
const you = (text: string): Message => ({ id: text, from: 'you', text: [text], cites: [] })
const ai = (text: string, notes?: Note[]): Message => ({ id: `ai-${text}`, from: 'ai', text: [text], cites: [], ...(notes && { notes }) })

describe('what the co-writer remembers of a conversation', () => {
  it('keeps a turn that was answered with nothing but a suggestion', () => {
    const turns = historyOf([you('naa'), ai('', [note()])])
    expect(turns.map(t => t.role)).toEqual(['user', 'assistant'])
    expect(turns[0].content).toBe('naa')
    expect(turns[1].content).toContain('She died that night.')
  })
  it('says what the author made of its earlier suggestions, in no form that it could copy', () => {
    const [, reply] = historyOf([you('How?'), ai('Like this.', [note({ status: 'rejected', settled: 'kept' })])])
    expect(reply.content).toContain('Like this.')
    expect(reply.content).toMatch(/kept it as rejected.*twist in chapter 41: She died that night\./)
    expect(reply.content).not.toContain('@@')
  })
  it.each<['saved' | 'ignored' | 'open', string]>([
    ['saved', 'saved this'], ['ignored', 'didn’t want this saved'], ['open', 'isn’t in the notes yet'],
  ])('says what became of what the author told: %s', (state, said) => {
    const [, reply] = historyOf([you('She is his aunt.'), { ...ai('I see.'), found: { points: ['Mara is his aunt'], of: [], state } }])
    expect(reply.content).toContain(said)
    expect(reply.content).toContain('Mara is his aunt')
  })
  it('keeps a question nothing answered, so a “?” after it makes sense', () => {
    for (const nothing of [ai(''), { ...ai('We couldn’t reach the server.'), failed: true }]) {
      const turns = historyOf([you('How does Jay die?'), nothing])
      expect(turns.map(t => t.role)).toEqual(['user', 'assistant'])
      expect(turns[0].content).toBe('How does Jay die?')
      expect(turns[1].content).toContain('never answered')
      expect(turns[1].content).not.toContain('server')
    }
  })
  it('leaves out made-up sources of older answers, so they aren’t copied', () => {
    expect(historyOf([you('Why?'), ai('He was selfish [door use, 1].')])[1].content).toBe('He was selfish.')
  })
  it('keeps all of the words a question was about', () => {
    const quote = 'The tide came in. '.repeat(20).trim()
    expect(historyOf([{ ...you('Is this right?'), about: quote }, ai('Yes.')])[0].content).toBe(`About “${quote}”: Is this right?`)
  })
})
