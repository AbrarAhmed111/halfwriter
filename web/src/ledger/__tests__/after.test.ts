import { expect, it } from '@jest/globals'
import { scenesOf } from '@/utils/text'
import { aeloria, readsOf, told } from '../__fixtures__/aeloria'
import { restsOn } from '../after'

const story = aeloria()
const reads = readsOf(story, told)

it('says which later pages rest on a scene, with the words to find them by', () => {
  const all = scenesOf(story).flatMap(s => restsOn(story, reads, s.id).map(r => ({ from: s.id, ...r })))
  expect(all.length).toBeGreaterThan(0)
  const order = scenesOf(story).map(s => s.id)
  for (const r of all) {
    expect(order.indexOf(r.scene)).toBeGreaterThan(order.indexOf(r.from))
    expect(r.on && r.text).toBeTruthy()
  }
})

it('says nothing for a story that was never read', () => expect(restsOn(story, {}, scenesOf(story)[0].id)).toEqual([]))
