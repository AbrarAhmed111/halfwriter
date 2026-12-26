import { describe, expect, it } from '@jest/globals'
import { historyOf } from '@/components/write/history'
import { splitNotes } from '@/memory/notes'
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
  it('shows its suggestions the way it wrote them, with what the author made of them', () => {
    const [, reply] = historyOf([you('How?'), ai('Like this.', [note({ status: 'rejected', settled: 'kept' })])])
    const { text, notes } = splitNotes(reply.content)
    expect(text).toBe('Like this.')
    expect(notes[0]).toMatchObject({ kind: 'twist', status: 'rejected', text: 'She died that night.', chapter: 41, knows: ['Kevin'] })
  })
  it('still leaves out a question nothing answered', () => {
    expect(historyOf([you('How?'), ai('')])).toEqual([])
    expect(historyOf([you('How?'), { ...ai('No key.'), failed: true }])).toEqual([])
  })
})
