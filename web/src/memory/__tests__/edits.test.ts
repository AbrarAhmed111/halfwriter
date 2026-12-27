import { beforeEach, describe, expect, it } from '@jest/globals'
import { historyOf } from '@/components/write/history'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { toHtml } from '@/utils/text'
import type { Project } from '@/utils/types'
import { isWondering, makeEdits, splitEdits } from '../edits'
import { gather } from '../gather'
import { entry, novel } from '../__fixtures__/story'

const story = () => store.getState().library.projects.novel
const named = (name: string) => story().entities.find(e => e.name === name)
const send = (asks: object[], agreed: boolean) => makeEdits('novel', splitEdits(asks.map(a => `@@ ${JSON.stringify(a)}`).join('\n')).asks, agreed)
/** As an answer asks for it. */
const ask = (...asks: object[]) => send(asks, false)
/** With the author's yes to all of it. */
const say = (...asks: object[]) => send(asks, true)

/** Jay and Jahanzaib are one man, noted down as two. */
function twice(): Project {
  const base = novel()
  base.parts[0].chapters[0].scenes[0].html = toHtml(['Jay waited by the gate.'])
  base.parts[0].chapters[2].scenes[0].html = toHtml(['Jahanzaib opened the gate.'])
  return {
    ...base,
    entities: [
      ...base.entities,
      entry('character', 'Jay', 'He owes everyone money.', { traits: ['charming'], relationships: [{ to: 'jahanzaib', verb: 'knows', since: '' }] }),
      entry('character', 'Jahanzaib', 'He grew up in Lahore.', { traits: ['Charming', 'late'], wants: 'To go home.', relationships: [{ to: 'mara', verb: 'is the cousin of', since: '' }] }),
      entry('character', 'Zed', '', { relationships: [{ to: 'jahanzaib', verb: 'fears', since: '' }] }),
      entry('location', 'Harbour', ''),
    ],
    facts: [{ id: 'f1', entity: 'jahanzaib', text: 'He is left-handed.', status: 'canon', scene: 'c3s1', quote: '', confidence: 1 }],
    plans: [...base.plans!, { id: 'p1', text: 'He leaves', who: ['jay', 'jahanzaib'], knows: [{ who: 'jahanzaib' }] }],
  }
}

beforeEach(() => {
  store.dispatch(library.projectPut(twice()))
  // Brings the scenes level with the names on the page, the way an open story is.
  store.dispatch(library.recordsPut({ project: 'novel', puts: story().entities.map(e => ({ list: 'entities' as const, id: e.id, now: e })) }))
})

describe('changing the notes from the chat', () => {
  it('makes one person of two, under the full name, and loses nothing', () => {
    const { done } = say({ do: 'merge', who: ['jay', 'Jahanzaib'], set: { name: 'Jahanzaib Khan' } })
    expect(done).toMatchObject([{ text: 'Merged Jay and Jahanzaib into Jahanzaib Khan' }])
    const he = named('Jahanzaib Khan')!
    expect(he).toMatchObject({ id: 'jay', summary: 'He owes everyone money. He grew up in Lahore.', wants: 'To go home.', traits: ['charming', 'late'], appears: [1, 3] })
    expect([...he.aliases].sort()).toEqual(['Jahanzaib', 'Jay'])
    expect(he.relationships).toEqual([{ to: 'mara', verb: 'is the cousin of', since: '' }])
    expect(named('Jahanzaib')).toBeUndefined()
    expect(named('Zed')!.relationships![0].to).toBe('jay')
    expect(story().facts[0].entity).toBe('jay')
    expect(story().plans!.find(p => p.id === 'p1')).toMatchObject({ who: ['jay'], knows: [{ who: 'jay' }] })
    expect(JSON.stringify(story())).not.toContain('"jahanzaib"')
  })

  it('takes all of it back', () => {
    const before = structuredClone(story())
    const { undo } = say({ do: 'merge', who: ['jay', 'jahanzaib'], set: { name: 'Jahanzaib Khan' } }, { do: 'remove', who: 'fenn' }, { do: 'add', kind: 'thing', name: 'The Key' })
    expect(story().entities).toHaveLength(before.entities.length - 1)
    undo!()
    const inOrder = (p: Project) => ({ ...p, entities: [...p.entities].sort((a, b) => (a.id < b.id ? -1 : 1)) })
    expect(inOrder(story())).toEqual(inOrder(before))
  })

  it('renames, and still knows the old name', () => {
    say({ do: 'change', who: '[mara]', set: { name: 'Mara Khan', role: 'Net mender' }, add: { traits: ['quiet'] } })
    expect(named('Mara Khan')).toMatchObject({ role: 'Net mender', aliases: ['Mara Voss'], traits: ['quiet'], summary: 'Mends nets and keeps accounts.' })
  })

  it('says exactly what is different', () => {
    const { done } = say({ do: 'change', who: 'mara', set: { role: 'Net mender' }, add: { traits: ['quiet'] } })
    expect(done[0].what).toEqual([
      { label: 'Role', was: expect.any(String), now: 'Net mender' },
      { label: 'Traits', was: '', now: 'quiet' },
    ])
  })

  it('takes a scene along when its place gets another name', () => {
    store.dispatch(library.sceneEdited({ project: 'novel', scene: 'c5s1', change: { place: 'Harbour' } }))
    say({ do: 'change', who: 'Harbour', set: { name: 'North Harbour' } })
    expect(story().parts[0].chapters[4].scenes[0].place).toBe('North Harbour')
  })

  it('ties two people, adds one and deletes one', () => {
    const { done } = say({ do: 'add', kind: 'person', name: 'Lena', set: { role: 'Doctor' } }, { do: 'bond', who: 'Lena', to: 'mara', text: 'is the sister of.' }, { do: 'remove', who: 'jahanzaib' })
    expect(done.map(d => d.text)).toEqual(['Added Lena', 'Lena is the sister of Mara Voss', 'Deleted Jahanzaib'])
    expect(named('Lena')).toMatchObject({ kind: 'character', role: 'Doctor', relationships: [{ to: 'mara', verb: 'is the sister of' }] })
    expect(named('Zed')!.relationships).toEqual([])
  })

  it('changes nothing it can’t be sure of, and says so', () => {
    const before = story()
    const { done, undo } = say({ do: 'merge', who: ['jay', 'Nobody'] }, { do: 'remove', who: 'Someone' }, { do: 'add', kind: 'person', name: 'Mara Voss' }, { do: 'explode' }, { do: 'change', who: 'mara', set: 'x' })
    expect(done.every(d => d.failed)).toBe(true)
    expect(done[0].text).toBe('Couldn’t change jay and Nobody')
    expect(undo).toBeUndefined()
    expect(story()).toBe(before)
  })

  it('never gives one name to two entries', () => {
    say({ do: 'change', who: 'jay', set: { name: 'Mara Voss' }, add: { aliases: ['Fenn', 'Jay Bird'] } })
    expect(named('Jay')!.aliases).toEqual(['Jay Bird'])
  })

  it('keeps the lines out of the answer, even one cut off halfway', () => {
    expect(splitEdits('Done.\n@@ {"do":"remove","who":"jay"}\n@@ {"do":"rem')).toEqual({ text: 'Done.', asks: [{ do: 'remove', who: 'jay' }] })
  })

  it('remembers in the conversation what was changed and what was taken back', () => {
    const { done } = say({ do: 'remove', who: 'jay' })
    const chat = (undone: boolean) => historyOf([
      { id: 'a', from: 'you', text: ['Delete Jay'], cites: [] },
      { id: 'b', from: 'ai', text: ['Jay is gone.'], cites: [], done, undone },
    ])[1].content
    expect(chat(false)).toBe('Jay is gone.\n@@ {"do":"remove","who":"jay"}')
    expect(chat(true)).toContain('took these changes back')
  })
})

describe('changes that could lose something', () => {
  const him = { do: 'change', who: 'jay' }
  it('are only suggested: deleting, merging and replacing what the author wrote', () => {
    const before = story()
    const { done, undo } = ask(
      { do: 'remove', who: 'fenn' },
      { do: 'merge', who: ['jay', 'jahanzaib'] },
      { do: 'change', who: 'mara', set: { summary: 'A surgeon from Lahore.' } },
      { do: 'change', who: 'mara', drop: { traits: ['quiet'] }, set: { role: '' } },
    )
    expect(done.slice(0, 3).map(d => d.asks)).toEqual([true, true, true])
    expect(done.map(d => d.text).slice(0, 2)).toEqual(['Delete Fenn', 'Merge Jay and Jahanzaib'])
    expect(done[2].why).toContain('Mends nets and keeps accounts.')
    expect(undo).toBeUndefined()
    expect(story()).toBe(before)
  })

  it('are only suggested when they go against the story', () => {
    const { done } = ask({ ...him, add: { traits: ['rich'] }, against: 'Chapter 1 says he owes everyone money.' })
    expect(done[0]).toMatchObject({ asks: true, why: 'It goes against this: Chapter 1 says he owes everyone money.' })
    expect(named('Jay')!.traits).toEqual(['charming'])
    say({ ...him, add: { knows: ['Mara burned the ledger'] } })
    expect(ask({ ...him, add: { unaware: ['Mara burned the ledger'] } }).done[0]).toMatchObject({ asks: true, why: expect.stringContaining('knows this') })
  })

  it('leave the simple ones to happen at once, with a way back', () => {
    const { done, undo } = ask({ ...him, set: { role: 'Gambler', summary: 'He owes everyone money, and he is proud.' }, add: { traits: ['proud'] } }, { do: 'add', kind: 'person', name: 'Lena' }, { do: 'remove', who: 'zed' })
    expect(done.map(d => Boolean(d.asks))).toEqual([false, false, true])
    expect(named('Jay')).toMatchObject({ role: 'Gambler', traits: ['charming', 'proud'] })
    expect(named('Zed')).toBeDefined()
    undo!()
    expect(named('Lena')).toBeUndefined()
    expect(named('Jay')!.role).not.toBe('Gambler')
  })

  it('wait together with what only makes sense after them', () => {
    const { done } = ask({ do: 'merge', who: ['jay', 'jahanzaib'], set: { name: 'Jahanzaib Khan' } }, { do: 'bond', who: 'Jahanzaib Khan', to: 'fenn', text: 'owes money to' })
    expect(done.map(d => d.asks)).toEqual([true, true])
    done.forEach(d => makeEdits('novel', [JSON.parse(d.ask)], true))
    expect(named('Jahanzaib Khan')!.relationships).toContainEqual(expect.objectContaining({ to: 'fenn', verb: 'owes money to' }))
  })

  it('never follow from wondering aloud', () => {
    for (const q of ['What if Mara dies in chapter 3?', 'suppose Jay is his brother', 'Imagine if they never met', 'Let’s say she leaves']) expect(isWondering(q)).toBe(true)
    for (const q of ['Delete Jay', 'Jay and Jahanzaib are the same man', 'Mara is 34 now']) expect(isWondering(q)).toBe(false)
  })
})

describe('what a request can point at', () => {
  const read = async (off: string[] = []) =>
    (await gather(twice(), { job: 'chat', scene: 'c5s1', text: 'jay is jahanzaib', off })).pieces
  it('lists every entry with its label, but not those the writer turned off', async () => {
    const list = (await read()).find(p => p.id === 'entries')!.text
    expect(list).toContain('[jay] Jay (person)')
    expect(list).toContain('[jahanzaib] Jahanzaib (person)')
    expect((await read(['who-jay'])).find(p => p.id === 'entries')!.text).not.toContain('[jay]')
  })
  it('knows who is meant without capitals', async () => {
    const pieces = await read()
    expect(pieces.find(p => p.id === 'who-jay')!.text).toContain('owes everyone')
    expect(pieces.find(p => p.id === 'who-jahanzaib')!.text).toContain('Lahore')
  })
})
