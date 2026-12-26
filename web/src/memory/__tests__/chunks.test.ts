import { describe, expect, it } from '@jest/globals'
import { seedProjects } from '@/data'
import { library } from '@/store/librarySlice'
import reducer from '@/store/librarySlice'
import { toHtml } from '@/utils/text'
import { remember, rememberTalk, splitProse } from '../chunks'
import { changes, chunksOf } from '../keeper'
import { novel } from '../__fixtures__/story'

const sentence = (topic: string, n: number) => Array.from({ length: n }, (_, i) => `${topic}${i % 7}`).join(' ')

describe('cutting prose', () => {
  it('keeps every paragraph once, in order, and never cuts one', () => {
    const paragraphs = Array.from({ length: 60 }, (_, i) => sentence(`w${i}x`, 20 + ((i * 37) % 90)))
    const pieces = splitProse(paragraphs)
    expect(pieces.flatMap(p => paragraphs.slice(p.first, p.last + 1))).toEqual(paragraphs)
    pieces.forEach(p =>
      expect(paragraphs.slice(p.first, p.last + 1).join(' ').split(' ').length).toBeLessThanOrEqual(320))
  })

  it('takes a paragraph longer than any piece as it is', () => {
    expect(splitProse([sentence('a', 900), sentence('b', 30)])).toEqual([{ first: 0, last: 0 }, { first: 1, last: 1 }])
  })

  it('breaks where the scene does', () => {
    expect(splitProse([sentence('a', 30), '* * *', sentence('b', 30)])).toEqual([{ first: 0, last: 0 }, { first: 2, last: 2 }])
  })

  it('prefers a change of subject to the middle of a conversation', () => {
    const talk = Array.from({ length: 4 }, () => `“${sentence('rope', 24)}”`)
    const pieces = splitProse([sentence('sea', 60), sentence('sea', 60), ...talk, sentence('bread', 60), sentence('bread', 90)])
    // The conversation is paragraphs 2 to 5.
    pieces.slice(0, -1).forEach(p => expect([2, 3, 4]).not.toContain(p.last))
  })
})

describe('remembering a story', () => {
  it('gives every piece a name of its own, and says where it came from', () => {
    for (const project of [novel(), ...Object.values(seedProjects())]) {
      const { chunks } = remember(project)
      expect(new Set(chunks.map(c => c.id)).size).toBe(chunks.length)
      chunks.forEach(c => {
        expect(c.body.length).toBeGreaterThan(0)
        expect(c.id.length).toBeLessThanOrEqual(200)
      })
      chunks.filter(c => c.kind === 'prose').forEach(c => expect(c).toMatchObject({ chapter: expect.any(Number), first: expect.any(Number) }))
    }
  })

  it('keeps a secret apart from what is known', () => {
    const { byId } = remember(novel())
    expect(byId.get('plan:culprit')).toMatchObject({ kind: 'secret', reveal: 35, chapter: 40, status: 'canon', who: ['mara', 'john'] })
    expect(byId.get('plan:death')).toMatchObject({ reveal: 40 })
    expect(byId.get('plan:maybe')).toMatchObject({ status: 'proposed' })
    expect(byId.get('entry:john')!.body).toContain('To be forgiven')
  })

  it('sends again only what an edit touched', () => {
    const before = novel()
    const known = new Map(remember(before).chunks.map(c => [c.id, { stamp: c.stamp, by: null }]))
    const state = reducer(
      { projects: { novel: before } },
      library.sceneWritten({ project: 'novel', scene: 'c5s1', html: toHtml(['The kitchen was warm.', 'John laughed.']) }),
    )
    const { put, drop } = changes(chunksOf(state.projects.novel), known)
    expect(put.map(c => [c.kind, c.source])).toEqual([['prose', 'c5s1']])
    expect(drop).toHaveLength(1)
    expect(changes(chunksOf(before), known)).toEqual({ put: [], drop: [] })
  })

  it('keeps the name of prose that only moved to another chapter', () => {
    const before = novel()
    const [first, ...rest] = before.parts[0].chapters
    const after = { ...before, parts: [{ ...before.parts[0], chapters: [...rest, first] }] }
    const names = (p: typeof before) => remember(p).chunks.filter(c => c.kind === 'prose').map(c => c.id).sort()
    expect(names(after)).toEqual(names(before))
  })

  it('remembers conversations as talk, never as true', () => {
    const at = { cites: [], id: '' }
    const talk = { id: 't', title: 'The end', at: 0, messages: [
      { ...at, id: '1', from: 'you' as const, text: ['Should John live?'] }, { ...at, id: '2', from: 'ai' as const, text: ['It would cost you the ending.'] },
      { ...at, id: '3', from: 'you' as const, text: ['Hm'] }, { ...at, id: '4', from: 'ai' as const, text: ['Offline'], failed: true },
    ] }
    expect(rememberTalk(talk, novel().entities)).toMatchObject([{ id: 'talk:t:1', status: 'talk', who: ['john'] }])
  })
})
