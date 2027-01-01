import { describe, expect, it } from '@jest/globals'
import { asksToSave, tellsMore } from '@/components/write/asks'
import { agreedTo, agrees, asksToRework, asksWhere, claimsSaved, placeOf, promisesPage, unclaimed } from '@/components/write/follow'
import { novel } from '@/memory/__fixtures__/story'
import type { Message } from '@/utils/types'

const each = (test: (q: string) => unknown, yes: string[], no: string[]) => {
  for (const q of yes) expect([q, test(q)]).toEqual([q, true])
  for (const q of no) expect([q, test(q)]).toEqual([q, false])
}
const you = (text: string): Message => ({ id: text, from: 'you', text: [text], cites: [] })
const ai = (text: string, more: Partial<Message> = {}): Message => ({ id: `a-${text}`, from: 'ai', text: [text], cites: [], ...more })

describe('what a few words settle', () => {
  it('knows a plain request to reword a chapter or a scene', () => each(asksToRework, [
    'can you make the english little bit not use complex english words in this entire chaper',
    'Rewrite this chapter in simple words', 'simplify the whole chapter', 'Please fix the grammar in chapter 3', 'make this scene shorter', 'Can you improve this chapter?',
  ], [
    'How can I improve this chapter?', 'Don’t rewrite this chapter', 'Change the title of this chapter', 'Write chapter 3', 'Make Fenn colder',
    'Rewrite the first paragraph', 'Summarise this chapter in simple words', 'Edit Mara’s role', 'Fix the plot hole in chapter 2', 'The words in this chapter feel heavy',
  ]))

  it('finds the chapter that is meant, and doesn’t guess between two', () => {
    const at = (q: string, answer?: string) => placeOf(novel(), 'c5s1', q, answer)
    expect(at('simplify this entire chaper')?.chapter).toBe(5)
    expect(at('simplify chapter 3')?.chapter).toBe(3)
    expect(at('make it simpler', 'I will rewrite Chapter 3.')?.chapter).toBe(3)
    expect(at('make this scene shorter')).toEqual({ scene: 'c5s1' })
    expect(at('simplify chapter 2 and 3')).toBeUndefined()
    expect(at('simplify chapter 99')).toBeUndefined()
  })

  it('knows a promise to change the page, and not talk about it', () => each(promisesPage, [
    'I will rewrite Chapter 3 with simpler, more direct words.', 'Sure. I’ll make the scene colder.', 'I am simplifying this chapter.',
  ], ['I can rewrite the chapter.', 'You could rewrite the chapter.', 'I will change the summary of chapter 3.', 'Mara says I will change.', 'I won’t rewrite the chapter.']))

  it('knows an answer that says something was saved', () => {
    each(claimsSaved, ['That is saved.', 'Yes. That’s saved now.', 'I have updated your story bible with that.', 'Saved to your notes.', 'I saved it.'],
      ['Eric saved Jamaica.', 'She is saved by the hen.', 'It was saved for later by Kevin.', 'That happened in Chapter 3.'])
    expect(unclaimed(['That is saved. Eric is in the cells.'])).toEqual(['Eric is in the cells.'])
  })

  it('knows a yes and a where', () => {
    each(agrees, ['yes', 'Yes please', 'ok, do it', 'sure!', 'go ahead'], ['yes, but colder', 'yes she did', 'no', ''])
    each(asksWhere, ['where', 'where?', 'where is it', 'Where did you save it?'], ['where is Mara?', 'where does he live'])
  })

  it('hears a request to save, also with the news in the same sentence', () => {
    each(asksToSave, ['updates the story bible\n\nEric came back.', 'update story bible', 'Mara is 34, so update the notes', 'Update the story bible: Mara is 34', 'add this to the story bible'],
      ['Should I update the story bible?', 'Don’t update the story bible', 'Don’t worry her, update the notes', 'He updates the map'])
    expect(tellsMore('Update the story bible: Mara is 34')).toBe(true)
    expect(tellsMore('update the story bible')).toBe(false)
  })

  it('follows a yes back to what it is about, and leaves the rest to the co-writer', () => {
    const q = you('make the english simpler in this chapter')
    const promise = ai('I will rewrite Chapter 3 with simpler words.')
    expect(agreedTo([q, promise])).toMatchObject({ do: 'page', asked: q })
    expect(agreedTo([q, promise, you('yes'), ai('Yes.')])).toMatchObject({ do: 'page', asked: q })
    expect(agreedTo([q, ai('Here it is.', { pages: [{ edit: 'e', scene: 's', ask: '' }] })])).toBeUndefined()
    expect(agreedTo([you('Any ideas for Mara?'), ai('She burned the ledger.')])).toBeUndefined()
    expect(agreedTo([])).toBeUndefined()
  })
})
