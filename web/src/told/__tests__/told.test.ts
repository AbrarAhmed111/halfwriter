import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { ais } from '@/store/aisSlice'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import { entry, novel } from '@/memory/__fixtures__/story'
import type { Choice } from '@/bible/types'
import type { Message, Project } from '@/utils/types'
import type { Job } from '@/utils/writer'
import type { Found } from '../types'

type Options = { onText: (t: string, ai?: object) => void; signal: AbortSignal }
const mockCompose = jest.fn<(job: Job | (() => Promise<Job>), o: Options) => Promise<unknown>>()
const mockUndo: { last?: () => void } = {}
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class WriterError extends Error {} }))
jest.mock('@/components/ui/toast', () => ({ notify: () => {}, notifyOops: () => {}, notifyDone: (_: string, undo?: () => void) => (mockUndo.last = undo) }))
jest.mock('@/edit/page', () => ({}))
jest.mock('@/edit/shelf', () => ({ shelfFor: async () => ({ put: async () => {} }) }))
Object.assign(global, { window: new EventTarget() })

const store = jest.requireActual<typeof import('@/store/store')>('@/store/store').default
const { WriterError } = jest.requireMock<typeof import('@/utils/writer')>('@/utils/writer')
const { ask, CHAT } = jest.requireActual<typeof import('@/memory/converse')>('@/memory/converse')
const { change, ignore, look, remind, reply, save } = jest.requireActual<typeof import('../run')>('../run')
const { wholeMind, endOfChapterNo } = jest.requireActual<typeof import('@/living/known')>('@/living/known')

const at = { project: 'novel', talk: CHAT }
const story = () => store.getState().library.projects.novel
const all = (talk = CHAT) => store.getState().memory.talks.novel?.find(t => t.id === talk)?.messages ?? []
const last = (talk?: string): Message => all(talk).slice(-1)[0]
const found = (id = last().id) => all().find(m => m.id === id)!.found as Found
const looking = () => Object.keys(store.getState().memory.looking).length
const until = async (test: () => unknown) => {
  for (let i = 0; i < 300 && !test(); i++) await new Promise(done => setTimeout(done, 5))
  expect(test()).toBeTruthy()
}
const quiet = async () => {
  await until(() => !Object.keys(store.getState().memory.live).length)
  // Looking begins right after the answer.
  await new Promise(done => setTimeout(done, 5))
  await until(() => !looking())
}

/** What the AI says to each kind of request, and what it was sent. */
const says: Record<string, (context: string) => string> = {}
const sent: { task: string; text: string; all: string }[] = []
const lines = (...objects: object[]) => objects.map(o => JSON.stringify(o)).join('\n')
/** Works every fact in as it stands. */
const agrees = (context: string) => [...context.matchAll(/<task id="(T\d+)"[\s\S]*?<\/task>/g)].map(([task, t]) => {
  const fields = Object.fromEntries([...task.matchAll(/^F\d+ \((past|wants|summary)\): (.+)$/gm)].map(([, f, text]) => [f, text]))
  return JSON.stringify({ t, verdict: 'detail', fields, c: 0.9 })
}).join('\n')

const HEN = 'Aeloria protects Hen because the bond was moved to her daughter Isla when Isla was born.'
const told = (points: string[], q: string) => `I see.\n@@ ${JSON.stringify({ do: 'told', points, q })}`
const tell = async (words: string, answer: string) => {
  says.chat = () => answer
  ask(at, words)
  await quiet()
}
const WANTS = { kind: 'person', name: 'Mara', field: 'past', text: 'Mara burned the harbour ledger.', s: 'S1', q: 'Mara burned the harbour ledger' }
const LEDGER = 'You should know that Mara burned the harbour ledger before all this.'
const hears = () => tell(LEDGER, told(['Mara burned the ledger'], 'Mara burned the harbour ledger'))

let turn = 0
beforeEach(() => {
  sent.length = 0
  for (const key of Object.keys(says)) delete says[key]
  says.told = () => lines(WANTS)
  says.compare = agrees
  mockUndo.last = undefined
  mockCompose.mockReset().mockImplementation(async (asked, o) => {
    const job = (typeof asked === 'function' ? await asked() : asked) as Job & { text?: string; context?: string }
    sent.push({ task: job.task, text: job.context ?? job.text ?? '', all: JSON.stringify(job) })
    const text = says[job.task]?.(job.context ?? '') ?? ''
    if (o.signal.aborted) return null
    o.onText(text)
    return { text, cut: false, ai: { provider: 'gemini', model: 'm' } }
  })
  store.dispatch(memory.turned(`writer-${turn++}`))
  store.dispatch(ais.restored({ openai: { keys: [{ id: 'k', secret: 'sk-test', rests: {} }] } } as never))
  store.dispatch(library.projectPut(novel()))
})
const withStory = (more: Partial<Project>) => store.dispatch(library.projectPut(novel(more)))
const mara = () => story().entities.find(e => e.id === 'mara')!

describe('what the author tells', () => {
  it('is noticed and worked out, and changes nothing in the story', async () => {
    const before = story()
    await hears()
    expect(story()).toBe(before)
    expect(last().text).toEqual(['I see.'])
    expect(found()).toMatchObject({ state: 'open', points: ['Mara burned the ledger'], of: [all()[0].id] })
    expect(found().proposals).toMatchObject([{ kind: 'entry', name: 'Mara Voss', record: 'mara', after: { past: expect.stringContaining('burned') } }])
    expect(sent.map(s => s.task)).toEqual(['chat', 'told', 'compare'])
    expect(sent[1].text).toContain(LEDGER)
  })

  it('knows who is meant by a first name, and asks when it could be two', async () => {
    await hears()
    expect(found().proposals![0].after.aliases).toBeUndefined()
    withStory({ entities: [...novel().entities, entry('character', 'John Reed', 'A clerk.', { id: 'reed' })] })
    says.told = () => lines(WANTS, { ...WANTS, name: 'John', text: 'John knew.' })
    await tell('Mara burned the harbour ledger, and John knew all along.', told(['John knew'], 'and John knew all along'))
    const { id } = last()
    expect(found(id).asks).toEqual([{ question: 'Which John do you mean, John Hale or John Reed?' }])
    expect(found(id).proposals!.map(p => p.record)).toEqual(['mara'])
    await reply(at, id, 'Which John do you mean, John Hale or John Reed?', 'reed')
    expect(found(id).proposals!.map(p => p.record).sort()).toEqual(['mara', 'reed'])
  })

  it('takes a bare yes to an idea of the co-writer’s', async () => {
    await tell('Any ideas for Mara?', 'She burned the harbour ledger.')
    says.told = () => lines({ ...WANTS, q: 'yes' })
    await tell('Yes!', told(['Mara burned the ledger'], 'Yes'))
    expect(found().proposals).toMatchObject([{ record: 'mara' }])
    expect(sent.find(s => s.task === 'told')!.text).toContain('Co-writer: She burned the harbour ledger.')
  })

  it('is one card, however much of it there is', async () => {
    says.told = () => lines(WANTS, { ...WANTS, field: 'trait', text: 'secretive' }, { kind: 'bond', name: 'Mara', to: 'Fenn', text: 'trusts', s: 'S1', q: 'Mara burned the harbour ledger' })
    await hears()
    expect(all().filter(m => m.found)).toHaveLength(1)
    expect(found().proposals!.length).toBeGreaterThan(1)
  })

  it('is dropped when the words aren’t the author’s', async () => {
    await tell(LEDGER, told(['Mara is a spy'], 'Mara was always a spy for the guild'))
    expect(last().found).toBeUndefined()
    says.told = () => lines(WANTS, { ...WANTS, text: 'Mara is a spy.', q: 'Mara was always a spy' })
    await hears()
    expect(JSON.stringify(found().proposals)).not.toContain('spy')
  })

  it('never comes from a plain question', async () => {
    await tell('Why did Mara burn the harbour ledger?', told(['Mara burned the ledger'], 'did Mara burn the harbour ledger'))
    expect(last().found).toBeUndefined()
    expect(sent).toHaveLength(1)
  })

  it('is only an idea when they are wondering', async () => {
    await tell('What if Mara burned the harbour ledger?', told(['Mara may have burned the ledger'], 'Mara burned the harbour ledger'))
    expect(found()).toMatchObject({ proposals: [{ kind: 'decision', standing: 'proposed' }] })
    await save(at, last().id)
    expect(mara().past).toBeUndefined()
    const [idea] = story().decisions.slice(-1)
    expect(idea).toMatchObject({ status: 'proposed', text: expect.stringContaining('burned') })
    expect(story().origins![idea.id]).toMatchObject([{ as: 'hypothesis' }])
  })

  it('is only an idea from where the wondering begins, and not before', async () => {
    says.told = () => lines(WANTS, { ...WANTS, name: 'Fenn', text: 'Fenn helped her.', q: 'Fenn helped her' })
    await tell('Mara burned the harbour ledger. She would never say that out loud. What if she had help? Fenn helped her, maybe.', told(['The ledger', 'Fenn’s help'], 'Mara burned the harbour ledger'))
    expect(found().proposals!.map(p => [p.kind, p.standing]).sort()).toEqual([['decision', 'proposed'], ['entry', 'confirmed']])
  })

  it('says so when the story holds all of it already', async () => {
    withStory({ entities: novel().entities.map(e => (e.id === 'mara' ? { ...e, past: 'Mara burned the harbour ledger.' } : e)) })
    says.compare = () => lines({ t: 'T1', verdict: 'same' })
    await hears()
    expect(found().state).toBe('nothing')
  })

  it('can be tried again when it couldn’t be worked out, with nothing saved half', async () => {
    says.compare = () => { throw new WriterError('The AI is away.') }
    const before = story()
    await hears()
    expect(found()).toMatchObject({ state: 'open', problem: 'The AI is away.' })
    expect(story()).toBe(before)
    says.compare = agrees
    await look(at, last().id)
    expect(found().problem).toBeUndefined()
    expect(found().proposals).toHaveLength(1)
    // What was understood the first time isn't asked for again.
    expect(sent.filter(s => s.task === 'told')).toHaveLength(1)
  })
})

describe('saving', () => {
  it('improves the record there is, with where it came from, and can be undone', async () => {
    await hears()
    const { id } = last()
    const before = story()
    await save(at, id)
    expect(story().entities).toHaveLength(before.entities.length)
    expect(mara()).toMatchObject({ id: 'mara', summary: 'Mends nets and keeps accounts.', past: 'Mara burned the harbour ledger.' })
    expect(story().origins!.mara).toMatchObject([{ talk: CHAT, message: all()[0].id, quote: 'Mara burned the harbour ledger', as: 'canon', at: expect.any(Number) }])
    expect(found(id)).toMatchObject({ state: 'saved', saved: [{ id: 'mara', title: 'Mara Voss', was: '', now: 'Mara burned the harbour ledger.' }] })
    // A settled card keeps only what it shows.
    expect(found(id).facts ?? found(id).proposals).toBeUndefined()
    mockUndo.last!()
    expect(mara().past).toBeUndefined()
    expect(found(id).state).toBe('open')
    await save(at, id)
    expect(mara().past).toContain('burned')
  })

  it('changes nothing the second time, on this device or another', async () => {
    await hears()
    const { id } = last()
    const open = all().find(m => m.id === id)!
    await Promise.all([save(at, id), save(at, id)])
    const once = story()
    store.dispatch(memory.told({ ...at, message: open }))
    await save(at, id)
    expect(story().entities).toEqual(once.entities)
    expect(story().origins).toEqual(once.origins)
    expect(found(id).state).toBe('saved')
  })

  it('finishes by itself when it was asked for before all was worked out', async () => {
    let go = () => {}
    const real = mockCompose.getMockImplementation()!
    mockCompose.mockImplementation(async (job, o) => {
      if (typeof job !== 'function' && job.task === 'told') await new Promise<void>(done => (go = done))
      return real(job, o)
    })
    says.chat = () => told(['Mara burned the ledger'], 'Mara burned the harbour ledger')
    ask(at, LEDGER)
    await until(() => looking())
    await save(at, last().id)
    expect(found().state).toBe('open')
    expect(mara().past).toBeUndefined()
    go()
    await until(() => found().state === 'saved')
    expect(mara().past).toContain('burned')
  })

  it('compares again when the story has changed meanwhile', async () => {
    await hears()
    store.dispatch(library.entityPut({ project: 'novel', entity: { ...mara(), past: 'Mara grew up inland.' } }))
    says.compare = () => lines({ t: 'T1', verdict: 'detail', fields: { past: 'Mara grew up inland. Mara burned the harbour ledger.' } })
    await save(at, last().id)
    expect(mara().past).toBe('Mara grew up inland. Mara burned the harbour ledger.')
  })

  it('leaves out what the author left out', async () => {
    says.told = () => lines(WANTS, { kind: 'bond', name: 'Mara', to: 'Fenn', text: 'trusts', s: 'S1', q: 'Mara burned the harbour ledger' })
    await hears()
    const bond = found().proposals!.find(p => p.kind === 'bond')!
    change(at, last().id, bond.id, { state: 'rejected' })
    await save(at, last().id)
    expect(mara().relationships).toBeUndefined()
    expect(mara().past).toContain('burned')
    expect(found().state).toBe('saved')
  })

  it('puts someone new in for a tie that needs them', async () => {
    says.told = () => lines({ kind: 'bond', name: 'Isla', to: 'Mara', text: 'is the daughter of', s: 'S1', q: 'Mara burned the harbour ledger' })
    await hears()
    await save(at, last().id)
    const isla = story().entities.find(e => e.name === 'Isla')!
    expect(isla).toMatchObject({ kind: 'character', summary: '', relationships: [{ to: 'mara', verb: 'is the daughter of' }] })
  })
})

describe('what goes against the story', () => {
  const clash = () => {
    withStory({ entities: novel().entities.map(e => (e.id === 'mara' ? { ...e, past: 'Mara guarded the harbour ledger.' } : e)) })
    says.told = () => lines(WANTS, { kind: 'bond', name: 'Mara', to: 'Fenn', text: 'trusts', s: 'S1', q: 'Mara burned the harbour ledger' })
    says.compare = () => lines({ t: 'T1', verdict: 'conflict', conflicts: [{
      field: 'past', existing: 'She guarded it', imported: 'She burned it', question: 'Did she guard or burn it?',
      use: 'Mara burned the harbour ledger.', keep: 'Mara guarded the harbour ledger.', both: 'Mara guarded the ledger, and burned it in the end.',
    }] })
  }

  it('waits for an answer, while the rest is saved', async () => {
    clash()
    await hears()
    await save(at, last().id)
    expect(mara().past).toBe('Mara guarded the harbour ledger.')
    expect(mara().relationships).toMatchObject([{ to: 'fenn', verb: 'trusts' }])
    expect(found()).toMatchObject({ state: 'open', proposals: [{ verdict: 'conflict' }], saved: [{ kind: 'bond' }] })
    expect(found().saving).toBeFalsy()
  })

  it.each<[Choice, string, string | undefined]>([
    ['use', 'Mara burned the harbour ledger.', 'Mara guarded the harbour ledger.'],
    ['keep', 'Mara guarded the harbour ledger.', undefined],
    ['both', 'Mara guarded the ledger, and burned it in the end.', 'Mara guarded the harbour ledger.'],
    ['own', 'She sank it.', 'Mara guarded the harbour ledger.'],
  ])('is saved the way the author chose: %s', async (choice, now, was) => {
    clash()
    await hears()
    const p = found().proposals!.find(p => p.conflicts.length)!
    change(at, last().id, p.id, { conflicts: [{ ...p.conflicts[0], choice, ...(choice === 'own' && { own: 'She sank it.' }) }] })
    await save(at, last().id)
    expect(mara().past).toBe(now)
    expect(found().state).toBe('saved')
    const origin = story().origins!.mara.find(o => o.quote)!
    expect(story().origins!.mara.flatMap(o => o.was?.past ?? [])[0]).toBe(was)
    expect(origin.message).toBe(all()[0].id)
  })
})

describe('ignoring', () => {
  it('leaves the story and the talk as they are, and isn’t asked about again', async () => {
    await hears()
    const [before, words] = [story(), all().map(m => m.text)]
    const { id } = last()
    ignore(at, id)
    expect(story()).toBe(before)
    expect(all().map(m => m.text)).toEqual(words)
    expect(found(id)).toMatchObject({ state: 'ignored' })
    await tell('As I said, Mara burned the harbour ledger.', told(['Mara burned the harbour ledger'], 'Mara burned the harbour ledger'))
    expect(last().found).toBeUndefined()
    // The co-writer hears of it, and no other part of the story does.
    expect(sent.filter(s => s.task === 'chat').slice(-1)[0].all).toContain('didn’t want this saved')
    await tell('Mara burned the harbour ledger to protect her brother Tomas from the Guild.', told(['Mara burned it to protect her brother Tomas'], 'to protect her brother Tomas from the Guild'))
    expect(last().found).toBeDefined()
  })

  it('is remembered when the question is asked again', async () => {
    await hears()
    ignore(at, last().id)
    ask(at, LEDGER, { again: all()[0].id })
    await quiet()
    expect(last().text).toEqual(['I see.'])
    expect(last().found).toBeUndefined()
  })

  it('can be thought better of', async () => {
    await hears()
    ignore(at, last().id)
    await save(at, last().id)
    expect(mara().past).toContain('burned')
  })
})

describe('asking for it to be saved', () => {
  it('needs no second yes', async () => {
    await tell(`${LEDGER} Save this to my Story Bible.`, told(['Mara burned the ledger'], 'Mara burned the harbour ledger'))
    expect(found().state).toBe('saved')
    expect(mara().past).toContain('burned')
  })

  it('is the answer to the card that is waiting', async () => {
    await hears()
    const { id } = last()
    await tell('Save this to my story bible', 'Will do.')
    expect(found(id).state).toBe('saved')
    expect(last().found).toBeUndefined()
  })

  it('works when the co-writer noticed nothing', async () => {
    await tell(LEDGER, 'Good to know.')
    expect(last().found).toBeUndefined()
    await tell('Please save this to my story bible', 'Sure.')
    expect(sent.find(s => s.task === 'told')!.text).toContain(LEDGER)
    expect(mara().past).toContain('burned')
    expect(story().origins!.mara[0].message).toBe(all()[0].id)
  })

  it('still asks when it goes against the story', async () => {
    withStory({ entities: novel().entities.map(e => (e.id === 'mara' ? { ...e, past: 'Mara guarded the ledger.' } : e)) })
    says.compare = () => lines({ t: 'T1', verdict: 'conflict', conflicts: [{ field: 'past', existing: 'a guard', imported: 'a burner', use: 'x', keep: 'y', both: '' }] })
    await tell(`${LEDGER} Save this.`, told(['Mara burned the ledger'], 'Mara burned the harbour ledger'))
    expect(mara().past).toBe('Mara guarded the ledger.')
    expect(found().state).toBe('open')
  })

  it('can be done for any message', async () => {
    await tell(LEDGER, 'Good to know.')
    const [{ id }] = all()
    remind(at, id)
    await quiet()
    expect(found(id)).toMatchObject({ state: 'open', of: [id], proposals: [{ name: 'Mara Voss' }] })
    expect(mara().past).toBeUndefined()
  })
})

describe('what isn’t clear', () => {
  it('is asked about, and only that waits', async () => {
    says.told = context => lines(WANTS, ...(context.includes('Fenn did') ? [{ kind: 'person', name: 'Fenn', field: 'past', text: 'Fenn saw it.', s: 'S2', q: 'Fenn did' }] : [{ ask: 'Who saw it?' }]))
    await hears()
    const { id } = last()
    expect(found(id).asks).toEqual([{ question: 'Who saw it?' }])
    await save(at, id)
    expect(mara().past).toContain('burned')
    expect(found(id).state).toBe('open')
    says.compare = context => lines(...[...context.matchAll(/<task id="(T\d+)"[^>]*name="([^"]+)"/g)].map(([, t, n]) => ({ t, ...(n.startsWith('Mara') ? { verdict: 'same' } : { verdict: 'detail', fields: { past: 'Fenn saw it.' } }) })))
    await reply(at, id, 'Who saw it?', 'Fenn did')
    expect(found(id).proposals!.filter(p => p.verdict !== 'same')).toMatchObject([{ name: 'Fenn' }])
    await save(at, id)
    expect(story().entities.find(e => e.id === 'fenn')!.past).toBe('Fenn saw it.')
    expect(found(id).state).toBe('saved')
  })

  it('doesn’t offer again what was saved before the answer, whatever the AI says', async () => {
    const secret = { kind: 'secret', text: 'Mara burned the harbour ledger.', who: ['Mara'], s: 'S1', q: 'Mara burned the harbour ledger' }
    says.told = context => lines(secret, ...(context.includes('Fenn did') ? [{ kind: 'person', name: 'Fenn', field: 'past', text: 'Fenn saw it.', s: 'S2', q: 'Fenn did' }] : [{ ask: 'Who saw it?' }]))
    says.compare = context => lines(...[...context.matchAll(/<task id="(T\d+)"[\s\S]*?<\/task>/g)].map(([task, t]) => ({ t, verdict: 'new', fields: task.includes('Fenn saw') ? { past: 'Fenn saw it.' } : { text: secret.text }, c: 0.9 })))
    await hears()
    const { id } = last()
    await save(at, id)
    const plans = story().plans?.length ?? 0
    expect(found(id).saved!.map(s => s.now)).toContain(secret.text)
    await reply(at, id, 'Who saw it?', 'Fenn did')
    expect(found(id).proposals!.filter(p => p.verdict !== 'same')).toMatchObject([{ name: 'Fenn' }])
    await save(at, id)
    expect(story().plans).toHaveLength(plans)
  })
})

describe('what a change can’t be read from', () => {
  it('waits for the author, who is asked in the words of a talk', async () => {
    says.compare = () => lines({ t: 'T1', verdict: 'unsure', ask: 'Which ledger?' })
    await hears()
    const { id } = last()
    await save(at, id)
    expect(mara().past).toBeUndefined()
    expect(found(id).state).toBe('open')
    says.compare = agrees
    await reply(at, id, 'Which ledger?', 'The one from the harbour')
    expect(sent.filter(s => s.task === 'told').slice(-1)[0].text).toContain('The one from the harbour')
    await save(at, id)
    expect(mara().past).toContain('burned')
  })

  it('never calls a talk a story bible', async () => {
    withStory({ entities: novel().entities.map(e => (e.id === 'mara' ? { ...e, past: 'Mara guarded it.' } : e)) })
    says.compare = () => lines({ t: 'T1', verdict: 'conflict', conflicts: [{ field: 'past', existing: 'a guard', imported: 'a burner', use: 'x', keep: 'y', both: '' }] })
    await hears()
    expect(found().proposals![0].conflicts[0].question).toBe('Your notes say: a guard. You said now: a burner. Which one is right?')
    expect(sent.find(s => s.task === 'compare')!.text).toContain('<source>talk</source>')
  })
})

describe('who knows it', () => {
  const secret = { kind: 'secret', text: 'Mara burned the harbour ledger for the Guild.', who: ['Mara'], s: 'S1', q: 'Mara burned the harbour ledger' }
  const knows = (chapter: number) => {
    const s = story()
    const fenn = s.entities.find(e => e.id === 'fenn')!
    return wholeMind(s, undefined, fenn, { who: 'fenn', at: endOfChapterNo(s, undefined, chapter) }).mind.known.some(k => k.text.includes('for the Guild'))
  }

  it('goes along with a secret, from the chapter they learn it', async () => {
    says.told = () => lines({ ...secret, knows: ['Mara', { who: 'Fenn', from: 5 }] })
    await tell(`${LEDGER} Fenn learns it in chapter 5.`, told(['Why'], 'Mara burned the harbour ledger'))
    expect(knows(5)).toBe(false)
    await save(at, last().id)
    expect(story().plans!.slice(-1)[0]).toMatchObject({ kind: 'secret', knows: [{ who: 'mara' }, { who: 'fenn', from: 5 }] })
    expect([knows(4), knows(5)]).toEqual([false, true])
  })

  it('can be nobody yet, and what readers know can be said', async () => {
    says.told = () => lines(secret)
    await hears()
    const [p] = found().proposals!
    change(at, last().id, p.id, { nobody: true, after: { ...p.after, reveal: 9 } })
    await save(at, last().id)
    expect(story().plans!.slice(-1)[0]).toMatchObject({ knows: [], reveal: 9 })
    expect(knows(5)).toBe(false)
  })

  it('keeps a belief and a rumour apart from what is true', async () => {
    says.told = () => lines(
      { kind: 'belief', name: 'Fenn', text: 'Mara burned the ledger by accident', wrong: true, s: 'S1', q: 'Mara burned the harbour ledger' },
      { kind: 'rumour', name: 'Mara', text: 'Mara drowned her brother', s: 'S1', q: 'Mara burned the harbour ledger' },
    )
    await hears()
    await save(at, last().id)
    expect(story().entities.find(e => e.id === 'fenn')!.learns).toEqual([{ text: 'Mara burned the ledger by accident', chapter: 1, wrong: true }])
    expect(story().facts.slice(-1)[0]).toMatchObject({ entity: 'mara', rumour: true, status: 'canon' })
    expect(mara().past).toBeUndefined()
  })
})

describe('before and after it is saved', () => {
  it('no other talk is sent it before, and every new one is after', async () => {
    withStory({ entities: [...novel().entities, entry('character', 'Aeloria', 'A knight.')] })
    says.told = () => lines({ kind: 'person', name: 'Aeloria', field: 'wants', text: HEN, s: 'S1', q: 'the bond was moved to her daughter' })
    await tell(HEN, told(['Why Aeloria protects Hen'], 'the bond was moved to her daughter'))
    const { id } = last()
    const asks = async (talk: string) => {
      says.plan = () => 'Because.'
      ask({ project: 'novel', talk }, 'Why is Aeloria so protective of Hen?')
      await quiet()
      const { pieces } = JSON.parse(sent.filter(s => s.task === 'plan').slice(-1)[0].all).read as { pieces: { id: string; text: string }[] }
      return pieces.filter(p => !p.id.startsWith('talk:')).map(p => p.text).join('\n')
    }
    expect(await asks('t1')).not.toContain('moved to her daughter')
    await save(at, id)
    expect(await asks('t2')).toContain('moved to her daughter')
  })
})

describe('a request to save in the author’s own words', () => {
  const TALE = `updates the story bible\n\n${LEDGER}`

  it('saves what follows it, though the co-writer forgot its line', async () => {
    await tell(TALE, 'That happens before the storm.')
    expect(found()).toMatchObject({ state: 'saved' })
    expect(mara().past).toContain('burned')
  })

  it('is never said to be done when it isn’t: a yes saves what was told before', async () => {
    store.dispatch(memory.talkPut({ project: 'novel', talk: { id: CHAT, title: 'Chat', at: 1, messages: [
      { id: 'q', from: 'you', text: [TALE], cites: [] },
      { id: 'a', from: 'ai', text: ['That happens before the storm.'], cites: [] },
    ] } }))
    ask(at, 'yes')
    await until(() => last().found?.state === 'saved')
    expect(sent.map(s => s.task)).toEqual(['told', 'compare'])
    expect(mara().past).toContain('burned')
    ask(at, 'where')
    expect(last().text[0]).toMatch(/Story Bible.*Mara Voss/)
  })

  it('doesn’t let the co-writer claim that it saved something', async () => {
    await tell(LEDGER, 'That is saved.')
    expect(last().text.join(' ')).not.toMatch(/is saved/)
    expect(found()).toMatchObject({ state: 'open' })
    expect(mara().past ?? '').not.toContain('burned')
    await tell('thanks', 'I have saved it to your notes.')
    expect(last().text.join(' ')).toMatch(/Nothing was saved/)
  })

  it('takes a yes for the card that is waiting', async () => {
    await hears()
    const { id } = last()
    ask(at, 'yes')
    await until(() => found(id).state === 'saved')
  })
})
