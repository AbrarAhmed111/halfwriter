import { describe, expect, it } from '@jest/globals'
import { aeloria, did, learnt, readsOf, told } from '../__fixtures__/aeloria'
import { findOuts } from '@/living/findouts'
import { refusalOf } from '@/living/notice'
import { eventsIn, recordFor } from '../brief'
import { gapsIn, secretsIn } from '../checks'

const story = aeloria()
const reads = readsOf(story, told)

describe('what the record can tell the author', () => {
  it('keeps apart when it happened, when readers learn it and who knows it since when', () => {
    const text = recordFor(story, reads, 'Who knows that the king is the father of Nevare?')
    expect(text).toMatch(/- \[c\d+s\d+\] The king is Nevare’s father\. So since: before the story\. Readers learn it: chapter 8\. Known to: Nevare \(chapter 3, keeps it secret\)/)
  })

  it('answers for one person in one chapter', () => {
    const text = recordFor(story, reads, 'What does Nevare know about Araivel in chapter 4?')
    const [, knows, not] = text.split(/Nevare (?:knows or believes|doesn't know) at the end of chapter 4/)
    expect(knows).not.toContain('Araivel')
    expect(knows).toContain('born in the capital (heard it as a claim, which may be wrong)')
    expect(not).toContain('Aeloria is from Araivel')
  })

  it('says nothing when nobody has read the story', () => expect(recordFor(story, {}, 'Who knows about Araivel?')).toBe(''))

  it('finds no fault in a story that has none, apart from beliefs that stay wrong', () => {
    expect(gapsIn(story, reads).map(g => g.kind)).toEqual([])
  })

  it('finds the dead at work, and people who tell what they can’t know', () => {
    const odd = readsOf(story, {
      ...told,
      4: { ...told[4], learnt: [learnt('leak', 'aeloria', 'The king is the father of Nevare', { item: 'king', by: 'oren', quote: 'She trusted Nevare now.' })] },
      10: { ...told[10], here: did('nevare', 'aeloria') },
    })
    const gaps = gapsIn(story, odd)
    expect(gaps.map(g => g.kind).sort()).toEqual(['after death', 'not told how'])
    expect(gaps.find(g => g.kind === 'after death')).toMatchObject({ scene: 'c10s1' })
    const settled = { ...story, rulings: gaps.map(g => ({ id: g.id, item: g.id, text: g.title, says: 'right' as const })) }
    expect(gapsIn(settled, odd)).toEqual([])
  })

  it('lists secrets with who holds them and when readers are let in', () => {
    expect(secretsIn(story, reads).find(s => s.item.id === 'king')).toMatchObject({ since: 0, readers: 8, knowers: [{ who: 'nevare', since: 3, hides: true }] })
    expect(secretsIn(story, reads).map(s => s.item.id)).toEqual(['king', 'araivel'])
  })
})

describe('what the readings bring to the rest of the app', () => {
  it('puts what happens in story order, with the chapter that tells it', () => {
    const events = eventsIn(story, reads)
    const order = events.map(e => e.when)
    expect(order.lastIndexOf('Before the story')).toBeLessThan(order.indexOf('Chapter 1') === -1 ? order.length : order.indexOf('Chapter 1'))
    const chapters = order.flatMap(w => /Chapter (\d+)/.exec(w)?.[1] ?? []).map(Number)
    expect(chapters).toEqual([...chapters].sort((a, b) => a - b))
    expect(events.length).toBeGreaterThan(2)
  })

  it('offers what people find out for the notes, once, and never what was turned down', () => {
    const found = findOuts(story, reads)
    expect(found.length).toBeGreaterThan(0)
    expect(found.every(u => u.learns && u.excerpt)).toBe(true)
    const [first] = found
    expect(findOuts({ ...story, updates: found }, reads)).toEqual([])
    expect(findOuts({ ...story, unwanted: [refusalOf(first)] }, reads).map(refusalOf)).not.toContain(refusalOf(first))
    const taken = { ...story, entities: story.entities.map(e => (e.id === first.who ? { ...e, learns: [first.learns!] } : e)) }
    expect(findOuts(taken, reads).map(refusalOf)).not.toContain(refusalOf(first))
  })
})
