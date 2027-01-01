import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import { remember, stampOf } from '@/memory/chunks'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { scenesOf } from '@/utils/text'
import type { Entity, Project } from '@/utils/types'
import { endOfChapterNo, letsSlip, prepare, wholeMind, without } from '../known'
import { batchesOf, changesOf, freshScenes, readUpdates, SIZES } from '../notice'

const mockCompose = jest.fn<(job: { task: string; context: string; history?: unknown[] }, o: { onText: (t: string, ai?: object) => void }) => Promise<unknown>>()
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class WriterError extends Error {} }))
jest.mock('@/components/ui/toast', () => ({ notify: () => {}, notifyDone: () => {}, notifyOops: () => {} }))
const { acceptUpdate, askThem, leaveMeet, meetKey, noticeStory, recallMeet, refuseUpdate, startFromHere } = jest.requireActual<typeof import('../run')>('../run')

const edited = (change: Partial<Entity>, story = novel()): Project => ({ ...story, entities: story.entities.map(e => (e.name.startsWith('Mara') ? { ...e, ...change } : e)) })
const mara = (story: Project) => story.entities.find(e => e.name.startsWith('Mara'))!
const now = () => store.getState().library.projects.novel
const line = (o: object) => JSON.stringify(o)
const standing = (story: Project, chapter: number, only?: number[]) => ({ who: mara(story).id, at: endOfChapterNo(story, undefined, chapter), ...(only && { only }) })
/** Everything someone is given at the end of a chapter. */
const mindOf = (story: Project, person: Entity, chapter: number, room: number, only?: number[]) => {
  const { context, read } = prepare(story, undefined, person, standing(story, chapter, only), '', room)
  return { text: [context, ...read.pieces.map(p => `${p.name}\n${p.text}`)].join('\n'), passages: read.pages.length }
}

describe('what a character can know', () => {
  it('leaves out whatever comes later or is kept from them', () => {
    const story = edited({
      summary: 'She mends nets. She is the lost daughter of the lighthouse keeper.',
      unaware: ['Her father is the lighthouse keeper, and she is his lost daughter'],
      learns: [{ text: 'The ferry was sunk for the insurance money', chapter: 4 }, { text: 'The bell tower is empty', chapter: 1 }],
    })
    const early = mindOf(story, mara(story), 2, 60_000).text
    expect(early).toContain('She mends nets.')
    expect(early).toContain('The bell tower is empty')
    expect(early).not.toMatch(/lost daughter|insurance/)
    expect(early).not.toContain('Chapter 5, where')
    const later = mindOf(story, mara(story), 5, 60_000).text
    expect(later).toContain('insurance')
    expect(later).toContain('Chapter 5, where')
    expect(later).not.toContain('lost daughter')
  })

  it('keeps within the room a small model has, with the latest pages first', () => {
    const story = novel()
    const mind = mindOf(story, mara(story), 12, 600)
    expect(mind.text.length).toBeLessThan(750)
    expect(mind.passages).toBeGreaterThan(0)
    expect(mind.passages).toBeLessThan(mindOf(story, mara(story), 12, 60_000).passages)
  })

  it('gives them what the notes on others say about them, except what is hidden', () => {
    const story = novel()
    story.entities = story.entities.map(e => e.name.startsWith('John')
      ? { ...e, past: 'Mara’s parents took John in when he was nine. John keeps a debt secret from Mara. He once stole a boat. He spent years looking for Mara after she vanished.', relationships: [...e.relationships!, { to: 'mara', verb: 'is mourning', since: 'Chapter 1' }, { to: 'mara', verb: 'is married to', since: 'Chapter 9' }] }
      : e).concat({ ...story.entities[3], id: 'theory', kind: 'lore', name: 'Theory', summary: 'Mara may never have existed since childhood.' })
    const { text } = mindOf(story, mara(story), 2, 60_000)
    expect(text).toContain('About John Hale: Mara’s parents took John in when he was nine.')
    expect(text).toContain('John Hale is in love with Mara Voss')
    expect(text).not.toMatch(/debt|stole a boat|vanished|mourning|married|existed/)
  })

  it('takes pages only from the chapters picked', () => {
    const story = novel()
    const { text } = mindOf(story, mara(story), 5, 60_000, [5])
    expect(text).toContain('Chapter 5, where')
    expect(text).not.toContain('Chapter 2, where')
    expect(meetKey('novel', standing(story, 5, [2, 5]))).not.toBe(meetKey('novel', standing(story, 5)))
  })

  it('keeps a note that shares only a few words with a long secret', () => {
    const secret = 'Believes they give something valuable to grieving people and deserve to earn a living, and does not know that the business practices sometimes involve deception'
    const past = 'His family took in grieving people.'
    expect(without(past, [secret], new Set())).toBe(past)
    expect(without('The business practices involve deception.', [secret], new Set())).toBe('')
  })

  it('takes out the sentence, not the whole note', () => {
    expect(without('He likes tea. He poisoned the well. He sings.', ['Poisoned the well'], new Set())).toBe('He likes tea. He sings.')
  })

  it('says when an answer touches what they can’t know, unless the author brought it up', () => {
    const story = edited({ learns: [{ text: 'The ferry was sunk for the insurance money', chapter: 9 }] })
    const slip = (chapter: number, asked: string) => letsSlip(story, wholeMind(story, undefined, mara(story), standing(story, chapter)).mind, '', asked, 'They sank the ferry for insurance.')
    expect(slip(3, 'What happened?')).toContain('insurance')
    expect(slip(9, 'What happened?')).toBeUndefined()
    expect(slip(3, 'Was the ferry sunk for the insurance money?')).toBeUndefined()
  })

  it('tells the co-writer when somebody finds something out, and hides what isn’t written yet', () => {
    const story = edited({ learns: [{ text: 'The bell tower is empty', chapter: 2 }, { text: 'The mayor lied', chapter: 90 }] })
    const { chunks } = remember(story)
    const entry = chunks.find(c => c.source === mara(story).id && c.kind === 'person')!
    expect(entry.body).toContain('Finds out in chapter 2, and doesn’t know it before: The bell tower is empty')
    expect(entry.body).not.toContain('mayor')
    expect(chunks.find(c => c.body === 'The mayor lied')).toMatchObject({ kind: 'plan', reveal: 90, knows: [{ from: 90 }] })
  })
})

describe('what a character is never without', () => {
  it.each([[4_200, 6_000], [22_000, 36_000], [60_000, 36_000]])('a past of %i letters leaves the moment, the mood and the author’s set-up in %i', (past, room) => {
    const story = edited({ mood: 'furious with everyone', past: 'She sold ropes on the quay and learnt to count money. '.repeat(past / 54) })
    const { context } = prepare(story, undefined, mara(story), { ...standing(story, 5), told: 'You meet on the ferry at dawn.' }, 'Why?', room)
    for (const part of ['furious with everyone', 'You meet on the ferry at dawn.', 'It is chapter 5', '</you>']) expect(context).toContain(part)
    expect(context).toContain('She sold ropes')
    expect(context.length).toBeLessThan(room)
  })

  it('tells what they are like, and what only the author knows about them stays with the author', () => {
    const story = edited({ fears: 'Deep water', hides: 'Jokes when she is hurt' })
    const { context } = prepare(story, undefined, mara(story), standing(story, 5), '', 60_000)
    expect(context).toContain('Deep water')
    expect(context).toContain('Jokes when she is hurt')
  })
})

describe('what is only believed or said', () => {
  const story = () => ({
    ...edited({ learns: [{ text: 'The bell calls the drowned', chapter: 2, belief: true }, { text: 'Fenn is her uncle', chapter: 2, wrong: true }] }),
    facts: [{ id: 'r', entity: 'fenn', text: 'Fenn sank the ferry', status: 'canon' as const, scene: '', quote: '', confidence: 1, rumour: true }],
  })

  it('is never told to the co-writer as true', () => {
    const { chunks } = remember(story())
    const entry = chunks.find(c => c.source === 'mara' && c.kind === 'person')!.body
    expect(entry).toContain('Believes from chapter 2 on, and the story leaves open whether it is so: The bell calls the drowned')
    expect(entry).toContain('Believes from chapter 2 on, but it isn’t true: Fenn is her uncle')
    expect(entry).not.toContain('Finds out')
    expect(chunks.find(c => c.id === 'fact:r')!.body).toBe('Only a rumour in the story, not known to be true: Fenn sank the ferry')
  })

  it('is a belief to the one who has it, and a rumour nobody is said to have heard stays away', () => {
    const { mind } = wholeMind(story(), undefined, mara(story()), standing(story(), 5))
    expect(mind.known.find(k => k.text.includes('drowned'))).toMatchObject({ stance: 'believes' })
    expect(mindOf(story(), mara(story()), 5, 60_000).text).not.toContain('sank the ferry')
  })

  it('asks nobody again about a secret that nobody in it knows yet', () => {
    const secret = (knows?: []) => ({ ...novel(), plans: [{ id: 's', text: 'Mara was born at sea', kind: 'secret' as const, who: ['mara'], ...(knows && { knows }) }] })
    const why = (s: Project) => wholeMind(s, undefined, mara(s), standing(s, 5)).mind.dark.find(d => d.text.includes('born at sea'))?.why
    expect(why(secret())).toBe('unclear')
    expect(why(secret([]))).toBe('others')
  })
})

describe('keeping the notes in step', () => {
  const story = novel()
  const [batch] = batchesOf(story, SIZES.online)
  const [scene, sceneId] = [...batch.scenes][1]
  const quote = scenesOf(story).find(s => s.id === sceneId)!.html.split('</p>')[0].replace(/<[^>]+>/g, '').split(' ').slice(0, 6).join(' ')
  const who = [...batch.entries].find(([, id]) => id === mara(story).id)![0]
  const change = (more: object = {}) => line({ do: 'change', who, set: { role: 'Harbour pilot' }, s: scene, q: quote, why: 'She has the job now.', ...more })

  beforeEach(() => {
    mockCompose.mockReset()
    store.dispatch(library.restored({ projects: { novel: novel() } }))
  })

  it('reads each changed scene once, however small the AI is', () => {
    const small = batchesOf(story, { pages: 200, notes: 500 })
    expect(small.length).toBeGreaterThan(3)
    expect(new Set(small.flatMap(b => Object.keys(b.stamps)))).toEqual(new Set(freshScenes(story).map(s => s.id)))
    small.forEach(b => expect(b.text.length).toBeLessThan(1_500))
    const read = { ...story, noticed: Object.fromEntries(scenesOf(story).map(s => [s.id, stampOf(s.html)])) }
    expect(freshScenes(read)).toEqual([])
    expect(batchesOf(read, SIZES.online)).toEqual([])
  })

  it('drops what isn’t on the page, what the notes say already and what was turned down', () => {
    const read = (text: string, of = story) => readUpdates(text, of, batch)
    expect(read(change()).updates).toHaveLength(1)
    expect(read(change({ q: 'never written anywhere' }))).toMatchObject({ updates: [], lost: 1 })
    expect(read(change({ set: { role: mara(story).role } })).updates).toEqual([])
    expect(read([change(), change()].join('\n')).updates).toHaveLength(1)
    expect(read(line({ do: 'remove', who, s: scene, q: quote })).updates).toEqual([])
    expect(read('not json at all').clear).toBe(false)
  })

  it('shows what would change, from the notes as they are', () => {
    const [update] = readUpdates(change(), story, batch).updates
    expect(changesOf(story, update)).toEqual([{ label: 'Role', was: mara(story).role, now: 'Harbour pilot' }])
    expect(changesOf(edited({ role: 'Harbour pilot' }), update)).toEqual([])
  })

  it('changes nothing until the author says so, and can take it back', async () => {
    const before = now().entities
    mockCompose.mockResolvedValue({ text: [change(), line({ do: 'learn', who, text: 'The harbour is closed.', s: scene, q: quote }), line({ done: true })].join('\n'), cut: false })
    await noticeStory('novel')
    expect(now().entities).toEqual(before)
    expect(now().updates).toHaveLength(2)
    expect(freshScenes(now())).toEqual([])
    const [role, learns] = now().updates!
    const undo = acceptUpdate('novel', role)!
    expect(mara(now()).role).toBe('Harbour pilot')
    undo()
    expect(mara(now()).role).toBe(mara(story).role)
    expect(now().updates).toHaveLength(2)
    acceptUpdate('novel', learns)
    expect(mara(now()).learns).toEqual([{ text: 'The harbour is closed.', chapter: learns.learns!.chapter }])
    refuseUpdate('novel', role)
    expect(now().updates).toEqual([])
    expect(readUpdates(change(), now(), batch).updates).toEqual([])
  })

  it('reads a scene again when the answer broke off', async () => {
    mockCompose.mockResolvedValue({ text: change(), cut: true })
    await noticeStory('novel')
    expect(now().updates).toHaveLength(1)
    expect(freshScenes(now()).length).toBeGreaterThan(0)
    startFromHere('novel')
    expect(freshScenes(now())).toEqual([])
  })

  /** The talk itself. After an answer, a second look checks it for what they can't know. */
  const talked = (n: number) => mockCompose.mock.calls.map(c => c[0]).filter(c => c.task === 'meet')[n]

  it('never saves a talk, puts it nowhere in the story, and forgets it when the author leaves', async () => {
    const [story, talks] = [now(), store.getState().memory.talks]
    mockCompose.mockResolvedValue({ text: 'I burned the harbour down.', cut: false })
    await askThem('novel', standing(story, 2), 'What did you do?')
    expect(now()).toBe(story)
    expect(store.getState().memory.talks).toBe(talks)
    leaveMeet()
    expect(store.getState().living.meet).toBeUndefined()
    await askThem('novel', standing(story, 2), 'And now?')
    expect(talked(1).history).toEqual([])
    leaveMeet()
  })

  it('remembers a talk only when the author asks for it, and only from that moment on', async () => {
    mockCompose.mockResolvedValue({ text: 'The tide took my ring.', cut: false })
    const five = standing(now(), 5)
    await askThem('novel', five, 'What did you lose?')
    expect(now().recalled ?? []).toEqual([])
    const scene = (five.at as { scene: string }).scene
    const kept = recallMeet('novel', five, scene)!
    const later = (chapter: number) => prepare(now(), undefined, mara(now()), standing(now(), chapter), '', 60_000).context
    expect(later(6)).toContain('You: The tide took my ring.')
    expect(later(2)).not.toContain('tide took my ring')
    // Nobody else was there, and it is no part of the story.
    const john = now().entities.find(e => e.name.startsWith('John'))!
    expect(prepare(now(), undefined, john, { ...standing(now(), 6), who: john.id }, '', 60_000).context).not.toContain('tide took my ring')
    expect(remember(now()).chunks.some(c => c.body.includes('tide took my ring'))).toBe(false)
    // Keeping it again after going on takes the place of the first time.
    recallMeet('novel', five, scene, kept.id)
    expect(now().recalled).toHaveLength(1)
    kept.undo()
    expect(now().recalled ?? []).toEqual([])
    leaveMeet()
  })

  it('has an answer looked at once more for what they can’t know, said in other words', async () => {
    store.dispatch(library.entityPut({ project: 'novel', entity: { ...mara(now()), unaware: ['Her father keeps the lighthouse'] } }))
    mockCompose.mockImplementation(async job => (job.task === 'leak' ? { text: '{"leak":1}', cut: false } : { text: 'Papa tends the big light on the rocks, doesn’t he?', cut: false }))
    await askThem('novel', standing(now(), 2), 'Who is your family?')
    expect(mockCompose.mock.calls.map(c => c[0].task)).toEqual(['meet', 'leak'])
    expect(store.getState().living.meet!.lines[1].slip).toContain('lighthouse')
    leaveMeet()
  })

  it('keeps talks apart by chapter, and sends what was said before', async () => {
    mockCompose.mockImplementation(async (_, { onText }) => {
      onText('Aye.')
      return { text: 'Aye.', cut: false }
    })
    const [two, three] = [standing(now(), 2), standing(now(), 3)]
    await askThem('novel', two, 'Are you well?')
    await askThem('novel', two, 'Truly?')
    expect(talked(1).history).toEqual([{ role: 'user', content: 'Are you well?' }, { role: 'assistant', content: 'Aye.' }])
    expect(talked(1).context).toContain('It is chapter 2')
    expect(store.getState().living.meet).toMatchObject({ key: meetKey('novel', two), lines: { length: 4 } })
    // Another moment is another talk, and nobody remembers the one before.
    await askThem('novel', three, 'Do you remember me?')
    expect(talked(2).history).toEqual([])
    expect(store.getState().living.meet!.lines).toHaveLength(2)
  })
})
