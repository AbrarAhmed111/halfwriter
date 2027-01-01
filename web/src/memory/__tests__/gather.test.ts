import { describe, expect, it, jest } from '@jest/globals'
import type { Project } from '@/utils/types'
import { gather, type JobId, type Need, type Search } from '../gather'
import { remember, rememberTalk } from '../chunks'
import { longer, novel } from '../__fixtures__/story'

const passage = 'John put the letter on the table. Mara read it twice and folded it small.'
const need = (job: JobId, more: Partial<Need> = {}): Need => ({ job, scene: 'c5s1', text: passage, off: [], ...more })
const read = async (project: Project, n: Need, search?: Search, talks = [] as ReturnType<typeof rememberTalk>) => {
  const got = await gather(project, n, search, talks)
  return { ...got, text: got.pieces.map(p => `## ${p.name}\n${p.text}`).join('\n\n'), ids: got.pieces.map(p => p.id) }
}

describe('rewriting a scene with John and Mara', () => {
  it('brings who they are, how they stand and where they met, and no unrelated world', async () => {
    const { text, pieces } = await read(novel(), need('dialogue'))
    expect(text).toContain('Never answers a question directly.')
    expect(text).toContain('John Hale is in love with Mara Voss')
    expect(text).toContain('John met Mara on the harbour steps')
    expect(text).not.toContain('Guild of Salt')
    expect(text).not.toContain('lighthouse lamp')
    expect(pieces.length).toBeLessThan(20)
  })

  it('warns about what is coming without letting it be told', async () => {
    const { pieces } = await read(novel(), need('rewrite'))
    const secret = pieces.find(p => p.id === 'intents')!
    expect(secret).toMatchObject({ must: true })
    expect(secret.text).toContain('Readers must not learn this before chapter 35.')
    expect(secret.text).toContain('Knows it by now: Mara.')
    expect(secret.text).toContain('Doesn’t know it yet: John.')
    expect(pieces.find(p => p.id === 'plan')!.text).toContain('Chapter 40 (still to come): John drowns')
    // Nothing hidden may turn up anywhere else, where it would read as known.
    pieces.filter(p => !['intents', 'plan'].includes(p.id)).forEach(p => expect(p.text).not.toMatch(/drowns|cut the rope/))
  })

  it('leaves ideas and ruled out things out of the prose', async () => {
    const { text } = await read(novel(), need('expand', { text: 'Fenn told John about a bakery in Lisbon and a twin.' }))
    expect(text).not.toContain('inherits')
    expect(text).not.toContain('has a twin')
  })

  it('stops hiding a thing once its chapter has come', async () => {
    const plans = [{ id: 'x', text: 'Mara cut the rope', kind: 'secret' as const, chapter: 3, reveal: 4, who: ['mara'] }]
    const { ids } = await read(novel({ plans }), need('rewrite'))
    expect(ids).not.toContain('intents')
  })

  it('fixes grammar without a word of plot', async () => {
    const { text, ids } = await read(novel(), need('polish'))
    expect(text).not.toMatch(/drowns|rope|forgiven/)
    expect(ids).toEqual(expect.arrayContaining(['style', 'names']))
  })

  it('sends the passage once', async () => {
    const { text } = await read(novel(), need('rewrite'))
    expect(text).not.toContain('folded it small')
    expect(text).toContain('The kitchen was cold.')
  })

  it('takes nothing from later pages', async () => {
    const { text } = await read(novel(), need('expand', { text: 'Fenn polished the lamp.' }))
    expect(text).not.toContain('talked to the gulls')
  })

  it('leaves out what the writer turned off', async () => {
    const { ids } = await read(novel(), need('dialogue', { off: ['who-mara', 'intents', 'passages'] }))
    expect(ids).not.toEqual(expect.arrayContaining(['who-mara']))
    expect(ids).not.toContain('intents')
    expect(ids.some(id => id.startsWith('c'))).toBe(false)
  })
})

describe('checking a passage', () => {
  it('doesn’t take its words for the name of a chapter', async () => {
    const project = novel()
    project.parts[0].chapters[7].title = 'The Letter Home'
    const { why } = await read(project, need('check', { text: 'John folded the letter home.' }))
    expect(Object.values(why)).not.toContain('You mentioned its chapter')
  })
})

describe('asking and planning', () => {
  it('goes to the chapter a question names', async () => {
    const { ids, why } = await read(longer(), need('chat', { text: 'What does Fenn do in chapter eight?' }))
    const found = ids.find(id => id.startsWith('c8s1'))
    expect(found).toBeDefined()
    expect(why[found!]).toBe('You mentioned its chapter')
  })

  it('puts what is asked about first when a short story is sent whole', async () => {
    const { pieces } = await read(novel(), need('chat', { text: 'Where does Fenn keep the lamp?' }))
    const scenes = pieces.filter(p => p.id.startsWith('scene:')).sort((a, b) => b.score - a.score)
    expect(scenes).toHaveLength(11)
    expect(scenes[0].id).toBe('scene:c8s1')
  })

  it('always brings the secrets of whoever a question is about', async () => {
    const plans = [
      ...novel().plans!,
      { id: 'debt', text: 'Fenn owes the Guild a life', kind: 'secret' as const, status: 'confirmed' as const, who: ['fenn'], knows: [] },
      { id: 'maybe', text: 'Fenn has wings', kind: 'secret' as const, status: 'proposed' as const, who: ['fenn'] },
    ]
    const asks = (text: string, off: string[] = []) => read(novel({ plans }), need('chat', { text, ask: text, off }))
    const { pieces } = await asks('Why is Fenn so quiet?')
    const [about, ...more] = pieces.filter(p => p.text.includes('owes the Guild'))
    expect(about).toMatchObject({ id: 'secrets-of', tier: 'found' })
    expect(more).toEqual([])
    expect(about.text).toContain('[debt]')
    expect(about.text).not.toContain('wings')
    expect((await asks('Why is Fenn so quiet?', ['intents'])).text).not.toContain('owes the Guild')
  })

  it('plans with the whole plan open, and says what was ruled out', async () => {
    const { text } = await read(novel(), need('plan', { text: 'What if John lives?' }))
    expect(text).toContain('Mara cut the rope')
    expect(text).toMatch(/Ruled out by the author\n- John has a twin/)
    expect(text).toContain('Summary of day 12.')
  })

  it('finds an earlier conversation for planning, and only there', async () => {
    const project = novel()
    const m = (id: string, from: 'you' | 'ai', text: string) => ({ id, from, text: [text], cites: [] })
    const talks = rememberTalk({ id: 't', title: 'Lisbon', at: 0, messages: [m('1', 'you', 'Would a pardon for John ruin the drowning?'), m('2', 'ai', 'A pardon makes it crueller.')] }, project.entities)
    const text = 'Remind me about the pardon for John'
    expect((await read(project, need('plan', { text }), undefined, talks)).text).toContain('crueller')
    expect((await read(project, need('chat', { text }), undefined, talks)).text).not.toContain('crueller')
  })

  it('uses what searching by meaning adds', async () => {
    const project = longer()
    const id = remember(project).chunks.find(c => c.source === 'c8s1')!.id
    const search: Search = async () => [{ id, by_words: null, by_meaning: 1, by_people: null, by_links: null, closeness: 0.7 }]
    const text = 'Whose duty is the tall tower?'
    // A second look may come across it, but doesn't know that it is what was asked for.
    const scoreOf = (found: { pieces: { id: string; score: number }[] }) => found.pieces.find(p => p.id === id)?.score ?? 0
    const [without, by] = [await read(project, need('chat', { text })), await read(project, need('chat', { text }), search)]
    expect(scoreOf(by)).toBeGreaterThan(scoreOf(without))
    expect(by.why[id]).toBe('It is about the same thing')
  })

  it('goes on without a search that fails or hangs', async () => {
    jest.useFakeTimers()
    const project = novel()
    const failing = await read(project, need('chat', { text: 'Fenn' }), async () => { throw new Error('offline') })
    expect(failing.ids).toContain('title')
    const hanging = read(project, need('chat', { text: 'Fenn again' }), () => new Promise(() => {}))
    await jest.advanceTimersByTimeAsync(1_600)
    expect((await hanging).ids).toContain('title')
    jest.useRealTimers()
  })

  it('looks a thing up once while the story stays the same', async () => {
    const search = jest.fn<Search>(async () => [])
    const project = novel()
    const n = need('chat', { text: 'Where is Fenn?' })
    await gather(project, n, search)
    await gather(project, n, search)
    expect(search).toHaveBeenCalledTimes(1)
    await gather({ ...project }, n, search)
    expect(search).toHaveBeenCalledTimes(2)
  })

  it('sends a small part of a long book, quickly', async () => {
    const book = novel()
    const [chapter] = book.parts[0].chapters
    const line = (n: number) => `<p>${Array.from({ length: 90 }, (_, i) => `word${(n * 31 + i * 7) % 4000}`).join(' ')}</p>`
    const more = Array.from({ length: 60 }, (_, c) => ({
      ...chapter, id: `x${c}`, scenes: [{ ...chapter.scenes[0], id: `x${c}s1`, html: Array.from({ length: 30 }, (_, p) => line(c * 30 + p)).join('') }],
    }))
    const long = { ...book, parts: [{ ...book.parts[0], chapters: [...book.parts[0].chapters, ...more] }] }
    // The page must stay free while a whole novel is read for the first time.
    let turns = 0
    const beat = setInterval(() => turns++, 0)
    const { pieces, whole } = await gather(long, need('dialogue'))
    clearInterval(beat)
    const again = performance.now()
    await gather(long, need('rewrite'))
    expect(whole).toBeGreaterThan(1_000_000)
    expect(pieces.reduce((n, p) => n + p.text.length, 0)).toBeLessThan(whole / 50)
    expect(turns).toBeGreaterThan(20)
    expect(performance.now() - again).toBeLessThan(500)
    // Making up the novel takes a while on a busy computer.
  }, 30_000)
})
