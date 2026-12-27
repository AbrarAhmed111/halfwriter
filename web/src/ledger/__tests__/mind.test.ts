import { describe, expect, it } from '@jest/globals'
import type { Meeting, Project } from '@/utils/types'
import { aeloria, at, did, event, fact, learnt, pages, readsOf, told } from '../__fixtures__/aeloria'
import { ledgerOf } from '../ledger'
import { latestMoment, mindAt } from '../mind'
import type { Reads } from '../types'

const story = aeloria()
const reads = readsOf(story, told)
const mind = (who: string, meeting: Partial<Meeting> = {}, project: Project = story, from: Reads = reads) =>
  mindAt(project, from, project.entities.find(e => e.id === who)!, meeting)
const knows = (...a: Parameters<typeof mind>) => mind(...a).known.map(k => k.id)

describe('what someone knows at a moment', () => {
  it('1. knows her own origin before readers do', () => {
    expect(knows('aeloria', { at: at(4) })).toContain('araivel')
    expect(knows('aeloria', { at: at(1, 'start') })).toContain('araivel')
  })

  it('2 and 3. never knows her death or anything after it, whichever moment is asked for', () => {
    for (const moment of [at(4), at(6), at(10), undefined]) {
      const { known, dark, dies } = mind('aeloria', { at: moment })
      expect(known.map(k => k.id)).not.toContain('death')
      expect(known.map(k => k.id)).not.toContain('bell')
      expect(dark.map(d => d.id)).toContain('death')
      expect(dies).toBe(true)
    }
    expect(latestMoment(ledgerOf(story, reads), 'aeloria')).toEqual({ event: 'death', edge: 'before' })
  })

  it('4 and 9. remembers her childhood and what came before page one, told later or not', () => {
    expect(knows('aeloria', { at: at(2) })).toEqual(expect.arrayContaining(['stairs', 'fled']))
  })

  it('5 and 17. doesn’t know what is private to somebody else', () => {
    const { known, dark } = mind('aeloria')
    expect(known.map(k => k.id)).not.toContain('king')
    expect(dark.find(d => d.id === 'king')?.why).toBe('others')
    expect(knows('oren')).not.toContain('araivel')
  })

  it('6. knows a secret from when they found it, though readers wait until chapter 8', () => {
    expect(knows('nevare', { at: at(2) })).not.toContain('king')
    expect(mind('nevare', { at: at(3) }).known.find(k => k.id === 'king')).toMatchObject({ how: 'read', hides: true })
  })

  it('7. learns during the story, not before', () => {
    expect(knows('nevare', { at: at(9) })).not.toContain('araivel')
    expect(mind('nevare', { at: at(10) }).known.find(k => k.id === 'araivel')).toMatchObject({ how: 'told', text: 'Aeloria is from Araivel, the drowned city' })
  })

  it('8. holds a false belief until it is corrected, and isn’t told that it is false', () => {
    const before = mind('aeloria', { at: at(4) })
    expect(before.known.find(k => k.id === 'horse-wrong')).toMatchObject({ text: 'Oren saved her horse', stance: 'believes' })
    expect(before.known.some(k => 'wrong' in k || /sold/.test(k.text))).toBe(false)
    expect(knows('aeloria', { at: at(5) })).toContain('sold')
    expect(knows('aeloria', { at: at(5) })).not.toContain('horse-wrong')
  })

  it('10. takes a flashback for the past and never for the future', () => {
    const { known } = mind('aeloria', { at: at(4) })
    const ids = known.map(k => k.id)
    expect(ids.indexOf('stairs')).toBeLessThan(ids.indexOf('wine'))
    // Stood inside the flashback, nothing of the story has happened to her.
    expect(knows('aeloria', { at: at(7) })).toContain('stairs')
    expect(knows('aeloria', { at: at(7) })).not.toContain('wine')
  })

  it('11. keeps what someone claims apart from what is so', () => {
    expect(ledgerOf(story, reads).byId.get('capital')?.truth).toBe('claimed')
    expect(mind('nevare', { at: at(2) }).known.find(k => k.id === 'capital')).toMatchObject({ how: 'told', by: 'aeloria' })
    expect(knows('nevare', { at: at(1) })).not.toContain('capital')
  })

  it('12. gives someone who knows a person by another name no more than that', () => {
    const more = readsOf(story, {
      ...told,
      4: { ...told[4], items: [fact('grey', 'Aeloria is the Grey Lady', { about: ['aeloria'], self: true, time: 'past', quote: 'She trusted Nevare now.' })], learnt: [learnt('some', 'nevare', 'Aeloria is the Grey Lady', { item: 'grey', part: 'Someone called the Grey Lady is in the city', quote: 'She trusted Nevare now.' })] },
    })
    expect(knows('aeloria', { at: at(4) }, story, more)).toContain('grey')
    expect(mind('nevare', { at: at(4) }, story, more).known.find(k => k.id === 'grey')?.text).toBe('Someone called the Grey Lady is in the city')
    expect(knows('oren', { at: at(4) }, story, more)).not.toContain('grey')
  })

  it('13 and 14. feels what they felt at that moment', () => {
    const [then, later] = [mind('aeloria', { at: at(4) }), mind('aeloria', { at: at(5) })]
    expect([then.mood?.text, later.mood?.text]).toEqual(['light-hearted', 'disgusted'])
    expect(then.towards.find(m => m.to === 'oren')?.text).toBe('grateful to him')
    expect(later.towards.find(m => m.to === 'oren')?.text).toBe('despises him')
    expect(later.towards.find(m => m.to === 'nevare')?.text).toBe('trusts her')
  })

  it('15. knows nothing of what happens where they are not', () => {
    expect(mind('aeloria', { at: at(5) }).dark.find(d => d.id === 'warrant')?.why).toBe('unclear')
    expect(knows('oren', { at: at(5) })).not.toContain('warrant')
    expect(knows('oren', { at: at(5) })).not.toContain('wine')
  })

  it('18. is no more all-knowing at the latest moment than at any other', () => {
    const { known, dark } = mind('oren')
    expect(known.map(k => k.id).sort()).toEqual(['capital', 'sold', 'sul'])
    expect(dark.map(d => d.id)).toEqual(expect.arrayContaining(['king', 'araivel', 'stairs', 'burned']))
  })

  it('19. follows the order things happen in, not the order of the chapters', () => {
    const moved = { ...story, parts: [{ ...story.parts[0], chapters: story.parts[0].chapters.map(c => (c.id === 'c10' ? { ...c, scenes: [{ ...c.scenes[0], time: { is: 'before' as const, of: 'c2s1' } }] } : c)) }] }
    const from = readsOf(moved, told)
    expect(knows('nevare', { at: at(2) }, moved, from)).toEqual(expect.arrayContaining(['bell', 'araivel']))
    expect(knows('nevare', { at: at(1) }, moved, from)).not.toContain('bell')
  })

  it('20. forgets what a rewrite took off the page, until it is read again', () => {
    const rewritten = aeloria({ ...pages, 8: ['The letter was a bill for candles.'] })
    expect(knows('nevare', {}, rewritten, reads)).not.toContain('king')
    // What still stands in a scene that was changed still counts.
    const touched = aeloria({ ...pages, 8: [...pages[8], 'It rained.'] })
    expect(knows('nevare', {}, touched, reads)).toContain('king')
  })

  it('lets only what is known change with the moment, never with where it is told', () => {
    // The same fact, told to readers in chapter 2 instead of 9.
    const early = aeloria({ ...pages, 2: [...pages[2], pages[9][0]] })
    const there = readsOf(early, { ...told, 2: { ...told[2], items: [...told[2].items!, told[9].items![0]] }, 9: { ...told[9], items: told[9].items!.slice(1) } })
    for (const chapter of [1, 2, 4, 5]) for (const who of ['aeloria', 'nevare', 'oren'])
      expect(knows(who, { at: at(chapter) }, early, there).sort()).toEqual(knows(who, { at: at(chapter) }).sort())
  })

  it('takes the author’s word over what was read', () => {
    const ruled = (r: object): Project => ({ ...story, rulings: [{ id: 'r', item: 'araivel', text: 'Aeloria is from Araivel, the drowned city', says: 'right', ...r }] })
    expect(knows('oren', { at: at(4) }, ruled({ says: 'knows', who: 'oren', from: 'c3s1' }))).toContain('araivel')
    expect(knows('oren', { at: at(2) }, ruled({ says: 'knows', who: 'oren', from: 'c3s1' }))).not.toContain('araivel')
    expect(knows('aeloria', {}, ruled({ says: 'unaware', who: 'aeloria' }))).not.toContain('araivel')
    expect(knows('aeloria', {}, ruled({ says: 'wrong' }))).not.toContain('araivel')
    // The record may have another name after the scene was read again.
    expect(knows('aeloria', {}, ruled({ item: 'other', says: 'wrong' }))).not.toContain('araivel')
  })

  it('can allow or hide something for one conversation, and changes nothing else', () => {
    expect(knows('oren', { allow: ['king'] })).toContain('king')
    expect(knows('aeloria', { hide: ['araivel'] })).not.toContain('araivel')
    expect(knows('oren')).not.toContain('king')
  })

  it('says so when scenes stand in a circle, and falls back to the order of the book', () => {
    const time = (id: string, of: string) => ({ ...story.parts[0].chapters.find(c => c.id === id)!.scenes[0], time: { is: 'after' as const, of } })
    const round = { ...story, parts: [{ ...story.parts[0], chapters: story.parts[0].chapters.map(c => (c.id === 'c2' ? { ...c, scenes: [time('c2', 'c3s1')] } : c.id === 'c3' ? { ...c, scenes: [time('c3', 'c2s1')] } : c)) }] }
    const { clock } = ledgerOf(round, {})
    expect(clock.odd.length).toBeGreaterThan(0)
    expect([...clock.scenes.values()].every(s => Number.isFinite(s.lo))).toBe(true)
  })

  it('counts something told twice once, from when it happened', () => {
    const twice = readsOf(story, { ...told, 10: { ...told[10], items: [event('again', 'Aeloria is killed on the bridge', { about: ['aeloria'], present: did('nevare'), ends: ['aeloria'], time: 'earlier', quote: 'A bell rang for the dead' })] } })
    const ledger = ledgerOf(story, twice)
    expect(ledger.byId.has('again')).toBe(false)
    expect(ledger.byId.get('death')?.told).toEqual(['c6s1', 'c10s1'])
    expect(ledger.byId.get('death')!.span.hi).toBeLessThan(7)
  })
})
