import { describe, expect, it } from '@jest/globals'
import { isSameProse, touched } from '@/check/run'
import { gapsIn, secretsIn } from '@/ledger/checks'
import { unreadScenes } from '@/ledger/read'
import { ledgerOf } from '@/ledger/ledger'
import { locate, scenesOf, toPlain } from '@/utils/text'
import { sampleReads, sampleStory, sampleTalk } from '../story'

const story = sampleStory(1)
const reads = Object.fromEntries(sampleReads().map(r => [r.scene, r]))
const textOf = (id: string) => toPlain(locate(story, id)!.scene.html)

describe('the sample story', () => {
  it('was read and checked as it stands, so nothing asks for an AI', () => {
    expect(isSameProse(story.checked!.stamp, story)).toBe(true)
    expect(touched(story)).toEqual([])
    expect(unreadScenes(story, reads)).toEqual([])
  })

  it('quotes only what is on its pages', () => {
    for (const r of sampleReads())
      for (const { quote } of [...r.items, ...r.learnt]) expect(textOf(r.scene)).toContain(quote)
    for (const { earlier, now } of story.issues) {
      expect(textOf(earlier.scene)).toContain(earlier.mark)
      expect(textOf(now.scene)).toContain(now.mark)
    }
  })

  it('names only people it has', () => {
    const known = new Set(story.entities.map(e => e.id))
    const named = [
      ...scenesOf(story).flatMap(s => s.who),
      ...story.events.flatMap(e => e.who),
      ...story.entities.flatMap(e => (e.relationships ?? []).map(r => r.to)),
      ...sampleReads().flatMap(r => [...r.here.map(h => h.who), ...r.items.flatMap(i => i.about), ...r.learnt.map(l => l.who)]),
      sampleTalk.who,
    ]
    expect(named.filter(id => !known.has(id))).toEqual([])
  })

  it('has somebody who knows what nobody told them, and a secret', () => {
    expect(gapsIn(story, reads).map(g => g.title)).toEqual([expect.stringContaining('Tomas Reed tells Wren Calloway something in chapter 5')])
    const secret = secretsIn(story, reads).find(s => s.item.text.startsWith('Jory rowed ashore'))
    expect(secret?.knowers.find(k => k.who === 'hester')).toMatchObject({ since: 4, hides: true })
    expect(secret?.knowers.some(k => k.who === 'wren')).toBe(false)
    expect(ledgerOf(story, reads).deaths.size).toBe(0)
  })
})
