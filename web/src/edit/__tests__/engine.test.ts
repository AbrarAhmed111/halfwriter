import { describe, expect, it } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import { labelled, readAnswer, readVerdict } from '../answer'
import { isWhole, swapIn } from '../apply'
import { speech, warningsFor } from '../check'
import { hunksOf, withoutSome } from '../hunks'
import { schema } from '../page'
import { partsOf } from '../parts'
import type { Mode, Para } from '../types'

const paras = (...texts: string[]): Para[] => texts.map((text, i) => ({ id: `P${i + 1}`, scene: 's', n: i, text }))
const three = paras('She ran home.', 'Tom “waited”.', 'It rained.')
const say = (...lines: object[]) => lines.map(l => JSON.stringify(l)).join('\n')
const page = (...texts: string[]) => schema.node('doc', null, texts.map(t => schema.node('paragraph', null, t ? [schema.text(t)] : [])))

describe('what an AI answers', () => {
  it('names each paragraph and reads changes, questions and notes', () => {
    expect(labelled(three)).toBe('[P1] She ran home.\n[P2] Tom “waited”.\n[P3] It rained.')
    const answer = readAnswer(say(
      { p: 'P1', to: 'She walked home.', why: 'Calmer.', kind: 'taste' },
      { flag: 'Is Tom still here?', p: 'P2' },
      { note: 'It lands.', area: 'strength', kind: 'craft', p: 'P1', q: 'tom "WAITED"' },
      { done: true },
    ), three, 'line')
    expect(answer).toMatchObject({ done: true, clear: true, lost: 0, flags: [{ para: 'P2' }] })
    expect(answer.changes).toMatchObject([{ id: 'P1', to: ['She walked home.'], kind: 'taste', state: 'open' }])
    // Found under the right paragraph, and praise is always praise.
    expect(answer.notes).toMatchObject([{ kind: 'good', para: 'P2' }])
  })

  it('leaves out what it may not do or what isn’t there', () => {
    const wild = say(
      { p: 'P9', to: 'Someone else.' },
      { p: 'P1-P2', to: ['All in one.'] },
      { p: 'P3', to: 'It rained.\nThen it stopped.' },
      { note: 'He cried.', q: 'words nobody wrote' },
      { p: 'P1', to: 'She ran home.' },
    )
    expect(readAnswer(wild, three, 'line')).toMatchObject({ changes: [], notes: [], lost: 4 })
    expect(readAnswer(wild, three, 'develop').changes).toEqual([])
    expect(readAnswer(wild, three, 'deep').changes.map(c => c.id)).toEqual(['P1-P2', 'P3'])
    expect(readAnswer('Sure! Here you go.', three, 'line').clear).toBe(false)
  })

  it('never joins paragraphs of two scenes', () => {
    const two = [three[0], { ...three[1], scene: 'other' }]
    expect(readAnswer(say({ p: 'P1-P2', to: ['One.'] }), two, 'deep')).toMatchObject({ changes: [], lost: 1 })
  })

  it('takes a second reading only when it was finished', () => {
    expect(readVerdict(say({ pair: 2, what: 'Now she knows.' }, { done: true }))).toEqual(new Map([[2, 'Now she knows.']]))
    expect(readVerdict(say({ pair: 2, what: 'Now she knows.' }))).toBeNull()
  })
})

describe('single changes in a paragraph', () => {
  const [was, now] = ['The old man walked slowly to the big door and knocked.', 'The old man shuffled to the big door, and knocked twice.']
  const hunks = hunksOf(was, now)
  const changed = hunks.flatMap((h, i) => (h.was === h.now ? [] : [i]))

  it('add up to both versions', () => {
    expect(changed.length).toBeGreaterThan(1)
    expect(hunks.map(h => h.was).join('')).toBe(was)
    expect(hunks.map(h => h.now).join('')).toBe(now)
    expect(withoutSome(hunks)).toBe(now)
    expect(withoutSome(hunks, changed)).toBe(was)
  })

  it('can be turned down one at a time', () => {
    expect(withoutSome(hunks, changed.slice(1))).toBe('The old man shuffled to the big door and knocked.')
  })

  it('stays quick for a very long paragraph', () => {
    const long = (w: string) => Array.from({ length: 3000 }, (_, i) => `${w}${i}`).join(' ')
    const at = performance.now()
    expect(hunksOf(long('a'), long('b')).length).toBe(1)
    expect(performance.now() - at).toBeLessThan(300)
  })

  it('knows when half a tag would be left', () => {
    expect(isWhole('a <i>b</i>')).toBe(true)
    expect(isWhole('a <i>b')).toBe(false)
  })
})

describe('putting changes into the page', () => {
  const swap = (id: string, from: string[], to: string[], near = 0) => ({ id, from, to, near })

  it('puts in several at once, and skips what the author changed since', () => {
    const { page: next, missed } = swapIn(page('One.', '', 'Two.', 'Three.'), [
      swap('a', ['One.'], ['1.']), swap('b', ['Zwei.'], ['2.']), swap('c', ['Three.'], ['3.'], 2)])
    expect(missed).toEqual(['b'])
    expect(next.textBetween(0, next.content.size, '|')).toBe('1.||Two.|3.')
  })

  it('finds the right one of two paragraphs that read the same', () => {
    const { page: next } = swapIn(page('No.', 'Why?', 'No.'), [swap('a', ['No.'], ['Never.'], 2)])
    expect(next.textBetween(0, next.content.size, '|')).toBe('No.|Why?|Never.')
  })

  it('joins and splits paragraphs, and takes it back', () => {
    const start = page('One.', 'Two.', 'Three.')
    const { page: next } = swapIn(start, [swap('a', ['One.', 'Two.'], ['One two.'])])
    expect(next.childCount).toBe(2)
    expect(swapIn(next, [swap('a', ['One two.'], ['One.', 'Two.'])], true).page.eq(start)).toBe(true)
  })
})

describe('holding a change against the original', () => {
  const story = novel()
  const scene = story.parts[0].chapters[4].scenes[0].id
  const warn = (was: string, now: string, mode: Mode = 'line') => warningsFor(story, scene, mode, was, now).join(' ')

  it('has nothing to say about a careful edit', () => {
    expect(warn('John put the letter on the table, and Mara she read it twice.', 'John put the letter on the table, and Mara read it twice.')).toBe('')
    expect(warn('He dont recieve many leters from the harbour.', 'He don’t receive many letters from the harbour.', 'proofread')).toBe('')
    expect(warn('She did not look up from her net.', 'She didn’t look up from her net.')).toBe('')
    expect(warn('It took 5 days to cross.', 'It took five days to cross.')).toBe('')
  })

  it.each([
    ['He had not seen the letter.', 'He had seen the letter.', 'not'],
    ['She waited three days for him.', 'She waited four days for him.', 'number'],
    ['They met on Tuesday by the harbour.', 'They met on Friday by the harbour.', 'time'],
    ['John gave Mara the letter.', 'John gave her the letter.', 'It no longer names “Mara Voss”.'],
    ['He gave Mara the letter.', 'He gave Mara the letter from Roderick.', 'brings in “Roderick”'],
    ['“Go,” she said. “Now.”', '“Go,” she said.', 'lines of dialogue'],
    ['He was <i>never</i> there.', 'He was never there.', 'italics'],
  ])('notices when “%s” becomes “%s”', (was, now, said) => {
    expect(warn(was, now)).toContain(said)
  })

  it('is stricter the less an edit may do', () => {
    const [was, now] = ['“I would like to leave now,” he said.', '“Let me depart at once,” he said.']
    expect(warn(was, now, 'copy')).toContain('what someone says')
    expect(warn(was, now, 'line')).not.toContain('what someone says')
    expect(warn('He walked quickly to the door.', 'He hurried towards the door.', 'proofread')).toContain('further than proofreading')
  })

  it('hears dialogue in all its marks', () => {
    expect(speech('“Yes,” he said. "No." ‘Don’t,’ she said. It’s his.')).toEqual(['Yes,', 'No.', 'Don’t,'])
  })
})

describe('cutting a chapter into parts', () => {
  it('ends between paragraphs, scenes and conversations', () => {
    const plain = paras(...Array(10).fill('x'.repeat(100)))
    const parts = partsOf(plain, 350)
    expect(parts.map(p => p.to - p.from)).toEqual([3, 3, 3, 1])
    expect(partsOf(plain.map((p, i) => ({ ...p, scene: i < 2 ? 'a' : 'b' })), 5000).map(p => p.to)).toEqual([2, 10])
    expect(partsOf(plain.map((p, i) => ({ ...p, scene: i < 2 ? 'a' : 'b' })), 5000, true)).toHaveLength(1)
    const talk = paras('x'.repeat(200), '“Where?”', '“There.”', '“Oh.”')
    expect(partsOf(talk, 210)[0].to).toBe(4)
  })
})
