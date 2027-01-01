import { describe, expect, it } from '@jest/globals'
import { novel } from '../__fixtures__/story'
import { aimOf, seeking } from '../ask'
import type { Chunk } from '../chunks'
import { findWords, tellingOf, termsOf } from '../search'

const pieces = (...bodies: string[]) =>
  bodies.map((body, i) => ({ id: `p${i}`, kind: 'prose', source: `s${i}`, title: '', body, who: [], knows: [], status: 'written' })) as unknown as Chunk[]
const best = (chunks: Chunk[], ask: string) => findWords(chunks, ask)[0]?.chunk.id

// None of these questions is taken from the books that the search was measured with.
describe('finding what was said in other words', () => {
  const book = pieces(
    'Oda snuffed the candle and the room went black.',
    'The priest counted the coins twice before he let them in.',
    'They buried the old man beside his wife, under the larch.',
    'Her brother had gone to the war in spring and sent nothing since.',
    'The bread was still warm when the bells began.',
  )
  it.each([
    ['Who attended the funeral?', 'p2'],
    ['Which sibling left for battle?', 'p3'],
    ['Who made it dark?', 'p0'],
    ['¿Quién fue a la guerra?', 'p3'],
    ['Qui est allé à l’église?', 'p1'],
    ['Wer ging in den Krieg?', 'p3'],
  ])('%s', (ask, id) => expect(best(book, ask)).toBe(id))

  it('puts the same words before words that are only alike', () => {
    expect(best(pieces('He drew his sword.', 'He drew a knife.'), 'Where is the knife?')).toBe('p1')
  })
  it('says nothing when nothing fits', () => expect(findWords(book, 'Where is the spaceship?')).toEqual([]))
})

describe('other writing systems', () => {
  it('cuts text without spaces into pairs', () => {
    expect(best(pieces('她把信藏在井里。', '他们在海边等船。'), '信在哪里？藏在井里吗')).toBe('p0')
  })
  it('keeps the marks of a word', () => expect(termsOf('मैंने ज़ारा को देखा')).toContain('ज़ारा'))
})

describe('what a question is about', () => {
  it.each(['resume el capítulo 3', 'résume le chapitre 3', 'fasse Kapitel 3 zusammen', '总结第3章', 'sum up chapter 3'])('%s', ask =>
    expect(aimOf(novel(), ask, 1)).toMatchObject({ chapters: [3], kinds: expect.arrayContaining(['summary']) }))
  it('takes “that” for what was said before', () => {
    const before = [{ id: 'a', from: 'you' as const, text: ['Who is Mara really?'] }]
    expect(seeking(novel(), 'Which clues point to that?', before as never)).toContain('Mara')
  })
})

it('looks a second time with the words that tell most', () => {
  const book = pieces('Ann ties the sailor’s knot.', 'The sailor’s knot came from the lost ship.', 'Rain all day.', 'Rain again.', ...Array.from({ length: 20 }, (_, i) => `Nothing much on day ${i}.`))
  const telling = tellingOf(book, [{ chunk: book[0], score: 1 }])
  expect([...telling.keys()]).toEqual(expect.arrayContaining(['sailor', 'knot']))
})
