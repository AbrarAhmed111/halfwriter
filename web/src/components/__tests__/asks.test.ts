import { describe, expect, it } from '@jest/globals'
import { asksToChange, asksToSave, asksWhatChanged, goesOnAbout, lastChanged, onlyAsks, wishesOf } from '@/components/write/asks'
import { historyOf } from '@/components/write/history'
import type { EditSession } from '@/edit/types'
import { novel } from '@/memory/__fixtures__/story'
import { toPlain } from '@/utils/text'
import type { Message } from '@/utils/types'

const you = (text: string, about?: string): Message => ({ id: text, from: 'you', text: [text], cites: [], ...(about && { about }) })
const ai = (more: Partial<Message>): Message => ({ id: 'a', from: 'ai', text: ['Done.'], cites: [], ...more })
const story = novel()
const [first, second] = story.parts[0].chapters.map(c => c.scenes[0])

describe('what the author wants from the chat', () => {
  it('knows when they ask what was changed', () => {
    for (const q of ['what did you change?', 'What did you change', 'so what have you changed exactly?', 'what did you change in the scene?', 'what changed?', 'Which words did you edit?'])
      expect([q, asksWhatChanged(q)]).toEqual([q, true])
    for (const q of ['what did John change?', 'change it', 'what did you change your mind about?', 'What changed John in the war?'])
      expect([q, asksWhatChanged(q)]).toEqual([q, false])
  })

  it('tells a question from a request', () => {
    for (const q of ['why did you do that?', 'Who is Mr Qureshi?', 'so what is his role?']) expect([q, onlyAsks(q)]).toEqual([q, true])
    for (const q of ['WRITE IT ON THE SCENE TOO', 'can you rename Jay to John?', 'why is he called Jay? he is John', 'how about you make him colder?', 'why don’t you call him John?', 'what if he was colder?'])
      expect([q, onlyAsks(q)]).toEqual([q, false])
  })

  it('knows when a few words go on about the last answer', () => {
    const list = [you('provide me all characters list'), ai({ text: ['Jay, John, Fahad.'] })]
    for (const q of ['with little descriptions', 'with descriptions too', 'and with their ages', 'a little more detail', 'shorter', 'make it shorter please', 'in a table', 'only the main ones', 'add a short description for each', 'the rest?'])
      expect([q, goesOnAbout(q, list)]).toEqual([q, 'provide me all characters list'])
    const longer = [...list, you('with little descriptions'), ai({ text: ['Jay: a pilot.'] })]
    expect(goesOnAbout('shorter', longer)).toBe('provide me all characters list')
  })

  it('leaves words that ask for a change, or start something new', () => {
    const list = [you('provide me all characters list'), ai({})]
    for (const q of ['add more description to this scene', 'make the scene shorter', 'Jay is his brother', 'only John survives', 'who is Jay?', 'make him colder', 'add a character called Lena', 'with a knife'])
      expect([q, goesOnAbout(q, list)]).toEqual([q, undefined])
    // After talk about the writing itself, “shorter” can be meant for the page.
    expect(goesOnAbout('shorter', [you('what do you think of this scene?'), ai({})])).toBeUndefined()
    expect(goesOnAbout('shorter', [you('make it colder'), ai({ pages: [{ edit: 'e', scene: first.id, ask: '' }] })])).toBeUndefined()
    expect(goesOnAbout('shorter', [])).toBeUndefined()
  })

  it('finds the last answer that changed something', () => {
    const changed = ai({ id: 'b', done: [{ ask: '', text: 'Updated Jay' }] })
    expect(lastChanged([changed, you('x'), ai({})])).toBe(changed)
    expect(lastChanged([ai({ done: [{ ask: '', text: 'no', failed: true }] })])).toBeUndefined()
  })
})

describe('a change to a scene', () => {
  const quote = toPlain(first.html).slice(0, 30)
  const page = (more = {}) => [{ do: 'page', wish: 'Colder.', ...more }]
  const wish = (asks: object[], more = {}) => wishesOf(story, asks as never, { q: 'make it colder', chat: [], open: second.id, ...more })

  it('goes to the scene that was named', () => {
    expect(wish(page({ scene: `[${first.id}]` }))[0].scene).toBe(first.id)
  })
  it('goes to the scene of the quote when the label is wrong, also a message later, and else to the open one', () => {
    expect(wish(page({ scene: 'nope' }), { quote })[0].scene).toBe(first.id)
    expect(wish(page(), { chat: [you('too casual', quote), ai({})] })[0].scene).toBe(first.id)
    expect(wish(page())[0].scene).toBe(second.id)
  })
  it('takes the author’s own words along, once a scene', () => {
    const wishes = wish([...page(), ...page({ wish: 'Shorter.' })])
    expect(wishes).toHaveLength(1)
    expect(wishes[0].wish).toContain('Shorter. Colder.')
    expect(wishes[0].wish).toContain('“make it colder”')
  })
})

it('remembers exactly what was changed, in the notes and on the page', () => {
  const doc = {
    paras: [{ id: 'P1', scene: first.id, n: 0, text: 'It was <i>cold</i>.' }],
    changes: [{ id: 'P1', paras: ['P1'], to: ['It was freezing.'], why: '', kind: 'craft', warnings: [], state: 'kept' }],
  } as unknown as EditSession
  const answer = ai({
    done: [{ ask: '{"do":"change"}', text: 'Updated Jay', what: [{ label: 'Role', was: 'Pilot', now: 'Spy' }] }],
    pages: [{ edit: 'e', scene: first.id, ask: '{"do":"page"}' }],
  })
  const said = historyOf([you('colder'), answer], { e: doc })[1].content
  expect(said).toContain('Role was “Pilot” and is now “Spy”')
  expect(said).toContain('now in the story: “It was cold.” becomes “It was freezing.”')
})

describe('what the author asks for, in their own words', () => {
  it('is a request only when it asks for a change', () => {
    for (const q of ['Add Lena and delete Fenn', 'Please rename Jay to John', 'Can you merge Jay and Jahanzaib?', 'Mara is 34 now. Update her age.', 'I want you to delete Jay', 'yes, do it', 'go ahead'])
      expect([q, asksToChange(q, [])]).toEqual([q, true])
    for (const q of ['Jay’s full name is John Hale, there are two of them now', 'Mara is his sister', 'Aeloria only cared for her daughter.', 'Don’t add that', 'Make no mistake, she hates him', 'Save Hen, that was all she wanted', 'Yes, she always knew that he was lying about it'])
      expect([q, asksToChange(q, [])]).toEqual([q, false])
  })

  it('covers only what was asked about', () => {
    const q = 'Aeloria was born in Araivel. Add Lena as a ferryman.'
    expect(asksToChange(q, ['Lena'])).toBe(true)
    expect(asksToChange(q, ['Aeloria'])).toBe(false)
    expect(asksToChange('Mara is 34 now. Update her age.', ['Mara Voss', 'Mara'])).toBe(true)
  })

  it('can be to save what was said', () => {
    for (const q of ['Save this to my Story Bible', 'save it', 'Please remember this', 'Update Aeloria’s character details with this information', 'Add that to my notes please', 'Can you save this information?'])
      expect([q, asksToSave(q)]).toEqual([q, true])
    for (const q of ['Do you remember this?', 'She wanted to save it', 'Save the cat scene is great', 'Don’t save this', 'What should I add to this scene?'])
      expect([q, asksToSave(q)]).toEqual([q, false])
  })
})
