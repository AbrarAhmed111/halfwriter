import { describe, expect, it } from '@jest/globals'
import { endOfChapterNo, prepare } from '@/living/known'
import { freshScenes } from '@/living/notice'
import { aeloria } from '@/ledger/__fixtures__/aeloria'
import { unreadScenes } from '@/ledger/read'
import { scenesOf } from '@/utils/text'
import type { Project } from '@/utils/types'
import { isSame, stampOf, wordsStamp } from '../chunks'
import { gather, type JobId } from '../gather'
import { startOf } from '../window'
import { novel } from '../__fixtures__/story'

const lore = { id: 'tide', kind: 'lore' as const, name: 'The Black Tide', aliases: [], role: 'a curse', summary: 'It takes whoever lies at sea.', traits: [], appears: [] }
const story = () => {
  const base = novel()
  return { ...base, entities: [...base.entities, { ...base.entities[0], ...lore }] } as Project
}
/** What goes before the question, as an AI gets it. */
const start = async (text: string, job: JobId, older: string[] = []) => {
  const { pieces } = await gather(story(), { job, scene: 'c5s1', text, off: [], talk: { id: 'chat', recent: [], older } })
  const of = (tier: string) => pieces.filter(p => p.tier === tier).map(p => `${p.name}\n${p.text}`)
  return { story: of('story'), scene: of('scene'), found: of('found'), pieces }
}

describe('what an AI can reuse from one question to the next', () => {
  const questions = ['Why does Mara mend nets?', 'What does John Hale want?', 'What is The Black Tide?', 'Is chapter 8 any good?', 'How is the story progressing?', 'What would make the ending hit harder?']

  it.each(['chat', 'plan'] as const)('is the same whatever is asked (%s)', async job => {
    const [first, ...others] = await Promise.all(questions.map(q => start(q, job)))
    expect(first.story.join('\n')).toContain('Summary of day 3.')
    for (const other of others) {
      expect(other.story).toEqual(first.story)
      expect(other.scene).toEqual(first.scene)
    }
  })

  it('keeps the rules of the world when a broad question fills the room', async () => {
    const { pieces } = await start('How is the story progressing?', 'chat')
    const score = (id: string) => pieces.find(p => p.id === id)!.score
    const nearby = pieces.filter(p => p.tier === 'found' && p.id.includes(':part-')).map(p => p.score)
    expect(score('lore-tide')).toBeGreaterThan(Math.min(...nearby))
  })

  it('still holds whoever the question is about, next to it', async () => {
    const { found } = await start('What does John Hale want?', 'chat')
    expect(found.join('\n')).toContain('John Hale')
  })

  it('loses only the end of it when the conversation moves on', async () => {
    const [before, after] = await Promise.all([start('Why?', 'chat', ['One']), start('Why?', 'chat', ['One', 'Two'])])
    expect(after.story).toEqual(before.story)
    expect(after.scene.slice(0, -1)).toEqual(before.scene.slice(0, -1))
  })

  it('stays the same for several questions, and never holds less than it should', () => {
    for (let n = 0; n < 60; n++) expect(n - startOf(n, 10)).toBeGreaterThanOrEqual(Math.min(n, 10))
    expect([15, 16, 17, 18, 19].map(n => startOf(n, 10))).toEqual([5, 5, 5, 5, 5])
  })

  it('is one character at one moment, whoever is asked about', () => {
    const book = aeloria()
    const her = book.entities.find(e => e.id === 'aeloria')!
    const asked = (q: string, chapter: number) => prepare(book, {}, her, { who: her.id, at: endOfChapterNo(book, {}, chapter) }, q, 36_000).context
    const others = book.entities.filter(e => e.kind === 'character' && e !== her)
    expect(others.length).toBeGreaterThan(1)
    for (const e of others) expect(asked(`What do you make of ${e.name}?`, 4)).toBe(asked('How are you?', 4))
    expect(asked('How are you?', 2)).not.toBe(asked('How are you?', 4))
  })
})

describe('what makes an AI read a scene again', () => {
  const dressed = (project: Project) => {
    const copy = structuredClone(project)
    scenesOf(copy).forEach(s => (s.html = s.html.replace(/<p>(\w+)/g, '<p><em>$1</em>')))
    return copy
  }
  it('is its words, and not how they look', () => {
    const plain = story()
    const italic = dressed(plain)
    const [scene] = scenesOf(plain)
    expect(scenesOf(italic)[0].html).not.toBe(scene.html)
    expect(isSame(wordsStamp(scene), scenesOf(italic)[0])).toBe(true)
    expect(isSame(wordsStamp(scene), { html: scene.html.replace('</p>', ' again</p>') })).toBe(false)
    const noticed = Object.fromEntries(scenesOf(plain).map(s => [s.id, wordsStamp(s)]))
    expect(freshScenes({ ...italic, noticed })).toEqual([])
  })
  it('is not that it was read before this was so', () => {
    const plain = story()
    const reads = Object.fromEntries(scenesOf(plain).map(s => [s.id, { stamp: stampOf(s.html) }]))
    expect(unreadScenes(plain, reads as never)).toEqual([])
    expect(isSame(undefined, scenesOf(plain)[0])).toBe(false)
  })
})

describe('looking things up', () => {
  it('finds pages however many small facts match', async () => {
    const base = novel()
    const scene = scenesOf(base)[2]
    const facts = Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, text: `Mara lantern ledger ${i} ${'abcdefghij'[i % 10]}${i}`, entity: 'mara', scene: scene.id, status: 'canon' as const }))
    const pages = async (project: Project) => (await gather(project, { job: 'chat', scene: 'c5s1', text: 'Where is the lantern ledger of Mara?', off: [] })).pieces.filter(p => /^c\d+s\d/.test(p.id)).length
    expect(await pages({ ...base, facts: facts as never })).toBeGreaterThanOrEqual(await pages({ ...base, facts: [] }))
  })
})
