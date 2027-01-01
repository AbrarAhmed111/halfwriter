import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { longer, novel } from '@/memory/__fixtures__/story'
import { ais } from '@/store/aisSlice'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { scenesOf } from '@/utils/text'
import type { Project } from '@/utils/types'
import { contextOf, excerptOf, notesFor, readAnswer, sameIssue, SIZES, stands, turnsOf } from '../conflicts'

const mockCompose = jest.fn<(job: { context: string }, o: { onText: (t: string, ai?: object) => void; signal: AbortSignal }) => Promise<unknown>>()
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class WriterError extends Error {} }))
const mockSaid: string[] = []
jest.mock('@/components/ui/toast', () => {
  const say = (text: string) => void mockSaid.push(text)
  return { notify: say, notifyDone: say, notifyOops: say, notifyStuck: say }
})
const { canReadLess, checkStory, proseStamp, stopCheck, touched } = jest.requireActual<typeof import('../run')>('../run')

const conflict = (more: object = {}) =>
  JSON.stringify({
    title: 'The letter is folded twice', kind: 'Object', why: 'Both can’t be so.',
    a: { s: 'S2', q: '"You\'re late," said Mara.' }, b: { s: 'S5', q: 'folded it small' },
    canon: 'Mara folds the letter small.', fix: 'left it <open> & flat', ...more,
  })

describe('sending the story', () => {
  it('sends every paragraph once, in order, however it is cut', () => {
    const story = longer()
    const whole = turnsOf(story, SIZES.online)
    const cut = turnsOf(story, SIZES.own)
    expect(whole).toHaveLength(1)
    expect(cut.length).toBeGreaterThan(3)
    const prose = (turns: typeof cut) => turns.map(t => t.text.replace(/^(##.*|\[S\d+\])$/gm, '')).join(' ').split(/\s+/).filter(Boolean)
    expect(prose(cut)).toEqual(prose(whole))
    cut.forEach(t => expect(t.text).toMatch(/^## Chapter \d+/))
  })

  it('asks for facts only while more follows, and names what is settled', () => {
    const story = novel()
    const [turn] = turnsOf(story, SIZES.online)
    const { issues } = readAnswer(conflict(), story, turn, [])
    const settled = { ...story, issues: [{ ...issues[0], status: 'intentional' as const }] }
    expect(contextOf(settled, turn, [], true, SIZES.online)).toContain('<settled>\n- "“You’re late,” said Mara." and "folded it small"')
    expect(contextOf(story, turn, [], true, SIZES.online)).not.toMatch(/facts|settled|known|meant/)
    const unclear = { ...story, threads: [{ id: 't', name: 'The bell', question: 'Who rings it?', status: 'active' as const, beats: [], note: '', unclear: true }] }
    expect(contextOf(unclear, turn, [], true, SIZES.online)).toContain('<meant>\n- The bell: Who rings it? (left unclear on purpose)\n</meant>')
    const known = [{ text: 'Mara mends nets.', scene: 'c2s1', quote: 'She was mending a net' }]
    expect(contextOf(story, turn, known, false, SIZES.online)).toMatch(/K1\. Chapter 2: Mara mends nets[^]*facts/)
  })
})

describe('reading the answer', () => {
  const story = novel()
  const [turn] = turnsOf(story, SIZES.online)

  it('shows the words as the story has them, whatever quotes the AI used', () => {
    const { issues, clear } = readAnswer(conflict(), story, turn, [])
    expect(clear).toBe(true)
    expect(issues[0]).toMatchObject({
      kind: 'Object', status: 'open',
      earlier: { scene: 'c2s1', mark: '“You’re late,” said Mara.' },
      now: { scene: 'c5s1', before: 'John put the letter on the table. Mara read it twice and ', mark: 'folded it small', after: '.' },
    })
  })

  it('counts what it can’t place instead of dropping it unseen', () => {
    const made = [conflict({ b: { s: 'S5', q: 'never written' } }), conflict({ b: { s: 'S99', q: 'folded it small' } }), conflict({ fix: '' })]
    expect(readAnswer(made.join('\n'), story, turn, [])).toMatchObject({ issues: [], lost: 3, clear: true })
  })

  it('tells nothing found from no answer', () => {
    expect(readAnswer('{"none":true}', story, turn, []).clear).toBe(true)
    expect(readAnswer('I could not find any problems!', story, turn, []).clear).toBe(false)
  })

  it('takes a passage from an earlier part by its fact', () => {
    const known = [{ text: 'Mara mends nets.', scene: 'c2s1', quote: 'She was mending a net' }]
    const [issue] = readAnswer(conflict({ a: { s: 'K1', q: 'a net' } }), story, { ...turn, scenes: new Map([['S5', 'c5s1']]) }, known).issues
    expect(issue.earlier).toMatchObject({ scene: 'c2s1', mark: 'a net' })
  })

  it('knows when the words are gone', () => {
    const [issue] = readAnswer(conflict(), story, turn, []).issues
    expect(stands(story, issue)).toBe(true)
    expect(stands(novel({ parts: [] }), issue)).toBe(false)
    expect(excerptOf(story, 'c5s1', 'x')).toBeNull()
  })
})

describe('holding the pages against the notes', () => {
  const story = novel({ facts: [{ id: 'r', entity: 'mara', text: 'Mara eats seagulls', status: 'canon', scene: '', quote: '', confidence: 1, rumour: true }] })
  const [turn] = turnsOf(story, SIZES.online)
  const notes = notesFor(story, turn, SIZES.online)
  const label = (words: string) => [...notes].find(([, n]) => n.text.includes(words))![0]

  it('sends what the author settled, and no ideas, rumours or pages', () => {
    const context = contextOf(story, turn, [], true, SIZES.online, notes)
    const [, sent] = context.match(/<notes>([^]*)<\/notes>/)!
    expect(sent).toMatch(/N\d+\. .*Mara cut the rope/)
    expect(sent).toMatch(/N\d+\. .*Mara Voss.*Mends nets/)
    expect(sent).toContain('in love with Mara Voss')
    expect(sent).not.toMatch(/has a twin|seagulls|folded it small/)
  })

  it('keeps to the room of a small AI, with what is about this part', () => {
    const [small] = turnsOf(longer(), SIZES.own)
    const some = notesFor(longer(), small, SIZES.own)
    expect([...some.values()].reduce((n, x) => n + x.text.length, 0)).toBeLessThanOrEqual(SIZES.own.notes)
  })

  it('shows the note next to the passage, until either is changed', () => {
    const n = label('Mends nets')
    const { issues } = readAnswer(conflict({ a: { s: n, q: 'Mends nets and keeps accounts' } }), story, turn, [], notes)
    expect(issues).toMatchObject([{ note: { id: 'mara' }, earlier: { scene: '', mark: 'Mends nets and keeps accounts' }, now: { scene: 'c5s1' } }])
    expect(stands(story, issues[0])).toBe(true)
    const changed = { ...story, entities: story.entities.map(e => (e.id === 'mara' ? { ...e, summary: 'Sells eels.' } : e)) }
    expect(stands(changed, issues[0])).toBe(false)
    expect(sameIssue(issues[0], { ...issues[0], id: 'x' })).toBe(true)
  })

  it('takes no words that the note doesn’t have, and no two notes', () => {
    const n = label('Mends nets')
    expect(readAnswer(conflict({ a: { s: n, q: 'She was never born' } }), story, turn, [], notes)).toMatchObject({ issues: [], lost: 1 })
    expect(readAnswer(conflict({ a: { s: n, q: 'Mends nets' }, b: { s: n, q: 'keeps accounts' } }), story, turn, [], notes)).toMatchObject({ issues: [], lost: 1 })
  })
})

describe('checking a story', () => {
  const now = (): Project => store.getState().library.projects.novel
  const says = (text: string, more: object = {}) =>
    mockCompose.mockImplementation(async (_, { onText }) => {
      onText(text.slice(0, text.lastIndexOf('}') + 1) + '\n', { provider: 'gemini', model: 'm' })
      return { text, cut: false, ai: { provider: 'gemini', model: 'm' }, ...more }
    })

  beforeEach(() => {
    mockCompose.mockReset()
    mockSaid.length = 0
    store.dispatch(library.restored({ projects: { novel: novel() } }))
    store.dispatch(ais.restored({}))
    store.dispatch(ais.keyAdded('gemini', 'sk-1'))
  })
  afterEach(() => expect(store.getState().desk.checks.novel).toBeUndefined())

  it('keeps each conflict once, also when it is checked again', async () => {
    says([conflict(), conflict({ title: 'The same again' })].join('\n'))
    await checkStory('novel')
    expect(now().issues).toHaveLength(1)
    expect(now().issues[0].ai).toEqual({ provider: 'gemini', model: 'm' })
    expect(now().checked).toMatchObject({ stamp: proseStamp(now()) })
    store.dispatch(library.issueSet({ project: 'novel', id: now().issues[0].id, status: 'intentional' }))
    await checkStory('novel')
    expect(now().issues).toHaveLength(1)
    expect(mockSaid).toEqual(['Read your whole story. 1 thing doesn’t match', 'Read your whole story. Nothing stood out'])
  })

  it.each([
    ['no clear answer', 'All good!', {}],
    ['stopped before', conflict(), { cut: true }],
  ])('never calls a story checked after %s', async (said, text, more) => {
    says(text, more)
    await checkStory('novel')
    expect(now().checked).toBeUndefined()
    expect(mockSaid).toEqual([expect.stringContaining(said)])
  })

  it('reads only what changed, and holds it against the rest', async () => {
    const big = longer()
    store.dispatch(library.restored({ projects: { novel: big } }))
    says('{"none":true}')
    await checkStory('novel')
    const scenes = scenesOf(now())
    expect(Object.keys(now().checked!.read!)).toHaveLength(scenes.length)
    expect(canReadLess(now())).toBe(false)
    const [{ id }] = scenes.slice(-1)
    store.dispatch(library.sceneWritten({ project: 'novel', scene: id, html: '<p>Mara folded the letter once more and gave it to John.</p>' }))
    expect(touched(now())).toEqual([id])
    expect(canReadLess(now())).toBe(true)
    mockCompose.mockClear()
    await checkStory('novel', { changed: true })
    expect(mockCompose).toHaveBeenCalledTimes(1)
    const { context } = mockCompose.mock.calls[0][0]
    const story = context.slice(context.indexOf('<story>'))
    expect(story).toContain('once more and gave it')
    expect(story.length).toBeLessThan(300)
    expect(context).toContain('<known>\nK1. Chapter')
    expect(touched(now())).toEqual([])
    expect(now().checked!.stamp).toBe(proseStamp(now()))
  })

  it('still counts the rest as changed after only one scene was looked at', async () => {
    says('{"none":true}')
    await checkStory('novel')
    const [a, b] = scenesOf(now()).map(s => s.id)
    for (const scene of [a, b]) store.dispatch(library.sceneWritten({ project: 'novel', scene, html: `<p>New words in ${scene}.</p>` }))
    await checkStory('novel', { only: [a] })
    expect(touched(now())).toEqual([b])
    expect(now().checked!.stamp).not.toBe(proseStamp(now()))
  })

  it('closes a conflict once its words are gone', async () => {
    says(conflict())
    await checkStory('novel')
    store.dispatch(library.sceneWritten({ project: 'novel', scene: 'c5s1', html: '<p>Nothing.</p>' }))
    says('{"none":true}')
    await checkStory('novel')
    expect(now().issues[0].status).toBe('fixed')
  })

  it('carries facts from one part to the next', async () => {
    store.dispatch(library.restored({ projects: { novel: longer() } }))
    store.dispatch(ais.restored({ ollama: { ...store.getState().ais.gemini!, address: 'localhost:11434' } } as never))
    mockCompose.mockImplementation(async ({ context }) => ({
      text: context.includes('mending a net') ? '{"fact":"Mara mends nets.","s":"S2","q":"mending a net"}' : '{"none":true}', cut: false,
    }))
    await checkStory('novel')
    const sent = mockCompose.mock.calls.map(([job]) => job.context)
    expect(sent.length).toBeGreaterThan(2)
    expect(sent[sent.length - 1]).toContain('K1. Chapter 2: Mara mends nets. ("mending a net")')
  })

  it('stops quietly', async () => {
    mockCompose.mockImplementation((_, { signal }) => new Promise(done => signal.addEventListener('abort', () => done(null))))
    const checking = checkStory('novel')
    stopCheck('novel')
    await checking
    expect(now().checked).toBeUndefined()
    expect(mockSaid).toEqual([])
  })
})
