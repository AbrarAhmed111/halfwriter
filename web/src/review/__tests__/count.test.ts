import { describe, expect, it } from '@jest/globals'
import { entry } from '@/memory/__fixtures__/story'
import { toHtml } from '@/utils/text'
import { measure, paceOf, sentenceLength, spread, talkShare } from '../pace'
import { around, repeatsOf } from '../repeats'
import { scanOf } from '../scan'
import { bigBook, bookOf } from '../__fixtures__/book'

const filler = (n: number) => `The baker counted loaf ${n} and the clerk wrote it in a ledger beneath harbour lamp ${n}.`
const sceneOf = (...paragraphs: string[]) => bookOf([paragraphs]).parts[0].chapters[0].scenes[0]
const pace = (...paragraphs: string[]) => paceOf(sceneOf(...paragraphs))

describe('repetition', () => {
  const story = bookOf(
    [
      ['Mara sighed. The gull followed Mara home.', 'She sighed at the kettle, then sighing again, she shook her head slowly.', filler(1)],
      ['Then Mara shook her head slowly and sighs came from the stairs.', filler(2)],
      ['Old Tom shook his hat. She shook her head slowly at Mara.', 'A single sigh. The gull was with Mara.', filler(3)],
    ],
    [entry('character', 'Mara Voss', '')],
  )

  it('counts a word in all its forms, and leaves out names and plain words', async () => {
    const { found } = await repeatsOf(story)
    const word = found.word.find(w => w.key === 'word:sigh')!
    expect(word).toMatchObject({ count: 5, label: 'sighed' })
    expect(word.places.map(p => p.chapter)).toEqual([1, 1, 1, 2, 3])
    const labels = found.word.map(w => w.label)
    expect(labels).not.toContain('mara')
    expect(labels).not.toContain('the')
  })

  it('leaves out names the notes don’t know', async () => {
    const lines = Array.from({ length: 9 }, (_, i) => `Then Orlo went out and met Orlo ${i}.`)
    expect((await repeatsOf(bookOf([lines]))).found.word.map(w => w.label)).not.toContain('orlo')
  })

  it('finds the longest phrase that comes back, once', async () => {
    const { found } = await repeatsOf(story)
    expect(found.phrase.filter(p => p.label.includes('shook'))).toEqual([
      expect.objectContaining({ label: 'shook her head slowly', count: 3, key: 'phrase:shook her head slowly' }),
    ])
  })

  it('never joins two sentences into a phrase', async () => {
    const two = 'He saw the copper kettle. Brass lanterns hung there.'
    const labels = (await repeatsOf(bookOf([[two, two, two]]))).found.phrase.map(p => p.label)
    expect(labels.some(l => l.includes('kettle brass'))).toBe(false)
  })

  it('finds a word soon after itself, but not when it is doubled on purpose', async () => {
    const close = await repeatsOf(bookOf([
      ['The lantern swung, and beyond it another lantern burned.'],
      ['They climbed step by step until morning.'],
      ['A lantern. ' + filler(4) + ' ' + filler(5) + ' And one lantern.'],
    ]))
    expect(close.found.near.filter(n => n.label === 'lantern').map(n => [n.count, n.places[0].scene])).toEqual([[2, 's1']])
    expect(close.found.near.some(n => n.label === 'step')).toBe(false)
  })

  it('finds paragraphs and sentences that open alike, and lets dialogue end a row', async () => {
    const rows = (await repeatsOf(bookOf([
      ['He ran.', 'He fell down.', 'He got up again.'],
      ['He ran.', 'He fell.', '“He what?”', 'He got up.'],
      ['There was rain. There was wind. There was no light at all.'],
    ]))).found.opening
    expect(rows.map(r => [r.places[0].scene, r.of, r.label, r.count])).toEqual([
      ['s1', 'paragraphs', 'he', 3], ['s1', 'sentences', 'he', 3], ['s3', 'sentences', 'there', 3],
    ])
  })

  it('shows each place with the words around it, as the page has them', async () => {
    const { found } = await repeatsOf(story)
    const places = found.word.find(w => w.key === 'word:sigh')!.places
    expect(around(story, places[1])).toMatchObject({ scene: 's1', before: 'She ', mark: 'sighed' })
    const said = around(story, places[1])!
    expect(scanOf(story.parts[0].chapters[0].scenes[0]).paragraphs[places[1].para]).toContain(said.before + said.mark + said.after)
    expect(around({ ...story, parts: [] }, places[1])).toBeNull()
  })

  it('keeps a name for each that survives a new count', async () => {
    const more = bookOf([['Nothing here.'], ...[1, 2, 3].map(n => ['She shook her head slowly.', filler(n)])])
    expect((await repeatsOf(more)).found.phrase.map(p => p.key)).toContain('phrase:shook her head slowly')
  })

  it('has nothing to say about an empty book', async () => {
    expect((await repeatsOf(bookOf([[]]))).found).toEqual({ word: [], phrase: [], near: [], opening: [] })
  })
})

describe('pacing', () => {
  it('measures sentences and their spread', () => {
    const p = pace('One two. One two three four.', 'Mr. Hale left! Did he?')
    expect(p).toMatchObject({ words: 11, sentences: 4, longest: 4 })
    expect(sentenceLength(p)).toBeCloseTo(2.75)
    expect(spread(p)).toBeCloseTo(Math.sqrt((4 + 16 + 9 + 4) / 4 - 2.75 ** 2))
  })

  it('keeps a line of dialogue and who says it in one sentence', () => {
    expect(pace('“Stop!” she said. “Now.”').sentences).toBe(2)
  })

  it.each([
    ['“Come in,” he said.', 2 / 4], ['"Come in," he said.', 2 / 4], ['«Come in» he said.', 2 / 4], ['„Komm rein“, sagte er.', 2 / 4],
    ['‘Come in,’ he said.', 2 / 4], ['— Come in', 1], ['“This goes on', 1], ['It’s Tom’s boat, isn’t it.', 0], ['The dogs’ barking stopped.', 0],
  ])('tells who is talking in %s', (text, share) => {
    expect(talkShare(pace(text))).toBeCloseTo(share)
  })

  it('adds scenes up into chapters and the book', async () => {
    const story = bookOf([['One two three.', '“Four five.”'], ['Six.'], []])
    const book = await measure(story)
    expect(book.chapters.map(c => [c.no, c.pace.words])).toEqual([[1, 5], [2, 1]])
    expect(book.whole).toMatchObject({ words: 6, spoken: 2, sentences: 3, longest: 3 })
    expect(spread(book.whole)).toBeCloseTo(Math.sqrt((9 + 4 + 1) / 3 - 4))
  })

  it('has numbers for a scene without words', () => {
    const p = pace()
    expect([talkShare(p), sentenceLength(p), spread(p)]).toEqual([0, 0, 0])
  })
})

describe('a book of 120,000 words', () => {
  it('is counted without ever holding the page', async () => {
    const story = bigBook(120_000)
    // Something else wants a turn all the time, like typing does.
    let worst = 0
    let turns = 0
    let last = performance.now()
    let going = true
    const tick = () => {
      const now = performance.now()
      worst = Math.max(worst, now - last)
      turns++
      last = now
      if (going) setTimeout(tick, 0)
    }
    setTimeout(tick, 0)
    const began = performance.now()
    const [repeats, pace] = await Promise.all([repeatsOf(story), measure(story)])
    const took = performance.now() - began
    going = false
    console.info(`Took ${Math.round(took)} ms, held the page for ${Math.round(worst)} ms at most, ${turns} turns`)
    expect(repeats.words).toBeGreaterThan(115_000)
    expect(pace.whole.words).toBe(repeats.words)
    // It pauses by the clock, so a fast machine needs fewer turns.
    expect(turns).toBeGreaterThan(took / 50)
    expect(worst).toBeLessThan(200)
    // Nothing changed, so it is there at once.
    expect(repeatsOf({ ...story, days: { '2026-12-27': 5 } })).toBe(repeatsOf(story))
  }, 30_000)

  it('only takes the changed scene apart again', () => {
    const story = bigBook(3_000, 2)
    const [{ scenes: [scene] }] = story.parts[0].chapters
    expect(scanOf(scene)).toBe(scanOf(scene))
    expect(scanOf({ ...scene, html: toHtml(['New.']) }).words).toEqual(['new'])
  })
})
