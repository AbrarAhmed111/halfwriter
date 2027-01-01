import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { turnsOf } from '@/check/conflicts'
import { entry, novel } from '@/memory/__fixtures__/story'
import { ais } from '@/store/aisSlice'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import type { Project } from '@/utils/types'
import { isMeant, readAnswer } from '../answer'
import { contextOf, linesOf, SIZES, type Refs } from '../gather'
import { blankReview, type Finding } from '../types'
import { bookOf } from '../__fixtures__/book'

type Job = { task: string; context: string }
type Options = { signal: AbortSignal; onText: (t: string, ai?: object) => void }
const mockCompose = jest.fn<(job: Job, o: Options) => Promise<unknown>>()
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class WriterError extends Error {} }))
const mockSaid: string[] = []
jest.mock('@/components/ui/toast', () => {
  const say = (text: string) => void mockSaid.push(text)
  return { notify: say, notifyDone: say, notifyOops: say, notifyStuck: say }
})
const { reviewBook, setFinished, stands, stopReview, unreadIn } = jest.requireActual<typeof import('../run')>('../run')

const json = (...lines: object[]) => lines.map(l => JSON.stringify(l)).join('\n')
const find = (more: object = {}) => ({ find: 'Why would she fold it?', area: 'plot', kind: 'craft', s: 'S5', q: 'folded it small', ...more })
const done = { done: true }

describe('reading an answer', () => {
  const story = novel()
  const [turn] = turnsOf(story, SIZES.online)
  const refs: Refs = new Map([
    ['V1', { scene: 'c2s1', quote: 'You’re late,' }],
    ['K1', { scene: 'c2s1', quote: 'She was mending a net' }],
  ])
  const read = (...lines: object[]) => readAnswer(json(...lines), story, turn, refs)

  it('keeps a finding with the words as the story has them', () => {
    const { findings } = read(find({ q: '"You\'re late," said Mara.', s: 'S2', area: 'voice', who: 'Mara', kind: 'good', idea: 'Keep it.' }), done)
    expect(findings).toEqual([expect.objectContaining({
      area: 'voice', kind: 'good', who: 'mara', idea: 'Keep it.', status: 'open',
      at: expect.objectContaining({ scene: 'c2s1', mark: '“You’re late,” said Mara.' }),
    })])
  })

  it.each([
    ['words that aren’t there', { q: 'burned the letter' }],
    ['no words at all', { q: '' }],
    ['a comparison with words that aren’t there', { against: { s: 'S2', q: 'mending a sail' } }],
    ['an area no one asked for', { area: 'spelling' }],
  ])('drops a finding with %s, and counts it', (_, more) => {
    expect(read(find(more), done)).toMatchObject({ findings: [], lost: 1, done: true })
  })

  it('finds the words when only the label is wrong', () => {
    expect(read(find({ s: 'S1' })).findings[0].at.scene).toBe('c5s1')
  })

  it('takes earlier lines and facts by their names', () => {
    const [voice, loose] = read(
      find({ against: { s: 'V1', q: 'You’re late,' } }), find({ s: 'K1', q: 'mending a net', loose: true }),
    ).findings
    expect(voice.against).toMatchObject({ scene: 'c2s1', mark: 'You’re late,' })
    expect(loose).toMatchObject({ loose: true, at: { scene: 'c2s1', mark: 'mending a net' } })
  })

  it('keeps facts that rest on words, and notices what is answered', () => {
    const { facts, closed } = read(
      { fact: 'Mara keeps the letter.', s: 'S5', q: 'folded it small', open: true }, { fact: 'It rained.', s: 'S5', q: 'it rained' },
      { answers: 'K1', s: 'S5' }, { answers: 'K9', s: 'S5' },
    )
    expect(facts).toEqual([expect.objectContaining({ text: 'Mara keeps the letter.', scene: 'c5s1', open: true })])
    expect(closed).toEqual([{ ref: 'K1', scene: 'c5s1' }])
  })

  it('tells an answer without findings from no answer', () => {
    expect(read(done)).toMatchObject({ clear: true, done: true, findings: [] })
    expect(readAnswer('It all looks great!', story, turn, refs).clear).toBe(false)
  })
})

describe('what the author means', () => {
  const at = { scene: 'c5s1', before: '', mark: 'folded it small', after: '.' }
  const finding = (more: Partial<Finding> = {}): Finding => ({ id: 'f', area: 'plot', kind: 'craft', text: 'Why?', at, status: 'open', ...more })
  const thread = { id: 't', name: 'The letter', question: 'What is in it?', status: 'active' as const, beats: [], note: '', planted: { scene: 'c5s1', quote: 'Mara read it twice and folded it small' } }
  const finished = { ...blankReview, finished: true }

  it('raises what nobody has settled', () => expect(isMeant(novel(), finding())).toBe(false))

  it.each(['meant', 'ignored'] as const)('never brings back what was marked as %s', status => {
    const story = novel({ review: { ...blankReview, findings: [finding({ status })] } })
    expect(isMeant(story, finding({ text: 'In other words' }))).toBe(true)
    expect(isMeant(story, finding({ area: 'telling' }))).toBe(false)
  })

  it('leaves alone a contradiction that is on purpose', () => {
    const issue = { id: 'i', kind: 'Object' as const, title: '', why: '', earlier: at, now: { ...at, scene: 'c2s1' }, canon: '', fix: '', status: 'intentional' as const }
    expect(isMeant(novel({ issues: [issue] }), finding())).toBe(true)
  })

  it('calls nothing left open until the author says the book is finished', () => {
    expect(isMeant(novel(), finding({ loose: true }))).toBe(true)
    expect(isMeant(novel({ review: finished }), finding({ loose: true }))).toBe(false)
  })

  it('leaves alone a clue the author follows, or will pay off later', () => {
    expect(isMeant(novel({ review: finished, threads: [thread] }), finding({ loose: true }))).toBe(true)
    expect(isMeant(novel({ threads: [{ ...thread, payoff: 30 }] }), finding())).toBe(true)
    expect(isMeant(novel({ threads: [{ ...thread, payoff: 6 }] }), finding())).toBe(false)
  })
})

describe('what is sent', () => {
  const story = bookOf([
    ['“I reckon the boat is gone,” said Mara. “Truly.”', '“Nobody asked you anything,” Tom told Mara.'],
    ['“I reckon it will rain,” said Mara.'],
    ['“One must consider the weather,” said Mara.'],
  ], [entry('character', 'Mara Voss', '', { speech: 'Plain words.' }), entry('character', 'Tom Reed', '')])

  it('knows who is talking only when it is plain', async () => {
    const lines = await linesOf(story)
    expect(lines.get('mara')!.map(l => [l.chapter, l.text])).toEqual([
      [1, 'I reckon the boat is gone,'], [2, 'I reckon it will rain,'], [3, 'One must consider the weather,'],
    ])
    expect(lines.get('tom')).toBeUndefined()
  })

  it('gives each person’s profile with their own earlier lines, which can be quoted back', async () => {
    const [turn] = turnsOf(story, SIZES.online, new Set(['s3']))
    const { context, refs } = contextOf(story, blankReview, turn, [], await linesOf(story), false, SIZES.online)
    expect(context).toContain('## Mara Voss\nTalks like this: Plain words.\nV1. Chapter 1: "I reckon the boat is gone,"\nV2. Chapter 2:')
    expect(context).toContain('## Chapter 3')
    expect(context).not.toContain('## Chapter 1')
    const { findings } = readAnswer(
      json(find({ area: 'voice', s: 'S3', q: 'One must consider the weather', against: { s: 'V1', q: 'I reckon the boat is gone' }, who: 'Mara' })), story, turn, refs)
    expect(findings[0]).toMatchObject({ who: 'mara', against: { scene: 's1' } })
  })

  it('tells what is planned, and what was settled', () => {
    const at = { scene: 'c5s1', before: '', mark: 'folded it small', after: '' }
    const review = { ...blankReview, findings: [{ id: 'f', area: 'plot' as const, kind: 'craft' as const, text: 'Why?', at, status: 'meant' as const }] }
    const planned = novel({ review })
    const [turn] = turnsOf(planned, SIZES.online)
    const { context } = contextOf(planned, review, turn, [], new Map(), true, SIZES.online)
    expect(context).toMatch(/<meant>[^]*John drowns off the harbour wall[^]*<\/meant>/)
    expect(context).not.toContain('John has a twin')
    expect(context).toContain('<settled>\n- "folded it small": Why?')
    expect(context).toContain('12 chapters are written, and more will follow')
  })

  it('tells the rules of the world and how people are tied', () => {
    const story = novel({ entities: [...novel().entities, entry('lore', 'Salt debt', 'A debt in salt passes to the child.')] })
    const [turn] = turnsOf(story, SIZES.online)
    const { context } = contextOf(story, blankReview, turn, [], new Map(), true, SIZES.online)
    const [, notes] = context.match(/<notes>([^]*)<\/notes>/)!
    expect(notes).toContain('Salt debt: A debt in salt passes to the child.')
    expect(notes).toContain('in love with Mara Voss')
  })

  it('stays small enough for an AI on the author’s own computer', async () => {
    const [turn] = turnsOf(novel(), SIZES.own)
    const facts = Array.from({ length: 200 }, (_, i) => ({ id: `${i}`, text: `Fact number ${i} about the sea.`, scene: 'c1s1', quote: 'The tide came in' }))
    expect(contextOf(novel(), blankReview, turn, facts, new Map(), false, SIZES.own).context.length).toBeLessThan(8_000)
  })
})

describe('reading the book', () => {
  const now = (): Project => store.getState().library.projects.novel
  const review = () => now().review!
  const contexts = () => mockCompose.mock.calls.map(([job]) => job.context)
  const says = (answer: (context: string) => string, more: object = {}) =>
    mockCompose.mockImplementation(async ({ context }, { onText }) => {
      const text = answer(context)
      onText(`${text}\n`, { provider: 'gemini', model: 'm' })
      return { text, cut: false, ai: { provider: 'gemini', model: 'm' }, ...more }
    })
  const write = (scene: string, html: string) => store.dispatch(library.sceneWritten({ project: 'novel', scene, html }))

  beforeEach(() => {
    mockCompose.mockReset()
    mockSaid.length = 0
    store.dispatch(library.restored({ projects: { novel: novel() } }))
    store.dispatch(ais.restored({}))
    store.dispatch(ais.keyAdded('gemini', 'sk-1'))
  })

  it('keeps what it finds once, with a stamp for every scene', async () => {
    says(() => json(find(), find({ q: 'never written' }), done))
    await reviewBook('novel')
    expect(mockCompose.mock.calls[0][0].task).toBe('review')
    expect(review().findings).toHaveLength(1)
    expect(review()).toMatchObject({ lost: 1, ai: { provider: 'gemini', model: 'm' } })
    expect(Object.keys(review().read)).toHaveLength(12)
    expect(unreadIn(now())).toEqual([])
    expect(store.getState().desk.checks['review:novel']).toBeUndefined()
    expect(mockSaid).toEqual(['Read your book. 1 new thought to look at'])
  })

  it('reads only what changed, with what it knows from the rest', async () => {
    says(() => json({ fact: 'Mara mends nets.', s: 'S2', q: 'mending a net' }, { fact: 'The letter is small.', s: 'S5', q: 'folded it small' }, done))
    await reviewBook('novel')
    await reviewBook('novel')
    expect(mockCompose).toHaveBeenCalledTimes(1)
    write('c5s1', '<p>John burned the letter.</p>')
    expect(unreadIn(now()).map(s => s.id)).toEqual(['c5s1'])
    await reviewBook('novel')
    expect(mockCompose).toHaveBeenCalledTimes(2)
    const sent = contexts()[1]
    expect(sent).toContain('## Chapter 5: Day 5\n\n[S5]\nJohn burned the letter.')
    expect(sent).toContain('Mara mends nets.')
    // What rested on the old text is forgotten.
    expect(sent).not.toMatch(/The letter is small|\[S2\]/)
  })

  it('takes back what was said about old text, and keeps what still holds or was settled', async () => {
    says(() => json(find(), find({ q: 'The kitchen was cold', area: 'telling' }), find({ s: 'S2', q: 'mending a net' }), done))
    await reviewBook('novel')
    const [first] = review().findings
    store.dispatch(library.reviewSet({ project: 'novel', change: { findings: review().findings.map(f => (f.area === 'telling' ? { ...f, status: 'meant' as const } : f)) } }))
    write('c5s1', `${now().parts[0].chapters[4].scenes[0].html}<p>Rain.</p>`)
    says(() => json(find({ find: 'The same again' }), find({ q: 'The kitchen was cold', area: 'telling' }), done))
    await reviewBook('novel')
    expect(review().findings.map(f => [f.at.mark, f.status])).toEqual([['folded it small', 'open'], ['The kitchen was cold', 'meant'], ['mending a net', 'open']])
    expect(review().findings[0].id).toBe(first.id)
    write('c5s1', '<p>Nothing.</p>')
    expect(stands(now(), first)).toBe(false)
    says(() => json(done))
    await reviewBook('novel')
    expect(review().findings.map(f => f.at.mark)).toEqual(['The kitchen was cold', 'mending a net'])
  })

  it('says what was left open only once the book is finished, by reading its end again', async () => {
    says(context => json({ fact: 'The letter matters.', s: 'S5', q: 'folded it small', open: true }, ...(context.includes('K1.') ? [find({ s: 'K1', loose: true })] : [find({ loose: true })]), done))
    await reviewBook('novel')
    expect(review().findings).toEqual([])
    setFinished(now(), true)
    expect(unreadIn(now()).map(s => s.id)).toEqual(['c12s1'])
    await reviewBook('novel')
    expect(contexts()[1]).toContain('K1. Chapter 5: [still open] The letter matters.')
    expect(contexts()[1]).toContain('the book is finished')
    expect(review().findings).toEqual([expect.objectContaining({ loose: true, at: expect.objectContaining({ scene: 'c5s1' }) })])
  })

  it('knows when an open question is answered, until that answer is changed', async () => {
    says(context => json(...(context.includes('[S5]') ? [{ fact: 'The letter matters.', s: 'S5', q: 'folded it small', open: true }] : [{ answers: 'K1', s: 'S8' }]), done))
    await reviewBook('novel')
    write('c8s1', '<p>The letter was a bill.</p>')
    await reviewBook('novel')
    expect(review().facts).toEqual([expect.objectContaining({ closed: 'c8s1' })])
    write('c8s1', '<p>Nothing about it.</p>')
    says(() => json(done))
    await reviewBook('novel')
    expect(contexts()[2]).toContain('[still open] The letter matters.')
    expect(review().facts[0].closed).toBeUndefined()
  })

  it('goes on where it stopped', async () => {
    store.dispatch(ais.restored({ ollama: { ...store.getState().ais.gemini!, address: 'localhost:11434' } } as never))
    write('c3s1', `<p>${'gravel '.repeat(500)}</p>`)
    write('c9s1', `<p>${'shingle '.repeat(450)}</p>`)
    let asked = 0
    mockCompose.mockImplementation(async () => ({ text: json(done), cut: ++asked === 2 }))
    await reviewBook('novel')
    expect(mockSaid).toEqual([expect.stringContaining('stopped before')])
    const read = Object.keys(review().read)
    expect(read.length).toBeGreaterThan(0)
    expect(unreadIn(now()).length).toBe(12 - read.length)
    mockCompose.mockImplementation(async () => ({ text: json(done), cut: false }))
    await reviewBook('novel')
    expect(contexts()[2]).not.toContain('John met Mara')
    expect(unreadIn(now())).toEqual([])
  })

  it.each([
    ['no clear answer', 'All good!', {}],
    ['stopped before', json(find()), {}],
    ['stopped before', json(find(), done), { cut: true }],
  ])('never calls a scene read after %s', async (said, text, more) => {
    says(() => text, more)
    await reviewBook('novel')
    expect(now().review?.read ?? {}).toEqual({})
    expect(mockSaid).toEqual([expect.stringContaining(said)])
  })

  it('stops quietly', async () => {
    mockCompose.mockImplementation((_, { signal }) => new Promise(end => signal.addEventListener('abort', () => end(null))))
    const reading = reviewBook('novel')
    setTimeout(() => stopReview('novel'), 20)
    await reading
    expect(now().review).toBeUndefined()
    expect(mockSaid).toEqual([])
  })
})
