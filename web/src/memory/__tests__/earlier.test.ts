import { describe, expect, it } from '@jest/globals'
import reducer, { library } from '@/store/librarySlice'
import { rehome } from '@/store/rehome'
import { toHtml } from '@/utils/text'
import type { Entity, Project, Way } from '@/utils/types'
import { emptyProject } from '@/data'
import { entry, novel } from '../__fixtures__/story'
import { remember } from '../chunks'
import { apartFrom, carry, connectable, guessBook, relatedBooks } from '../earlier'
import { gather, type JobId } from '../gather'
import { slips } from '../guard'

const first = novel()
const book = (id: string, text: string[], more: Partial<Project> = {}): Project => {
  const base = emptyProject(id, id, 'Mystery')
  const [part] = base.parts
  const [chapter] = part.chapters
  return {
    ...base,
    parts: [{ ...part, chapters: [{ ...chapter, scenes: [{ ...chapter.scenes[0], html: toHtml(text), words: 9 }] }] }],
    ...more,
  }
}
const after = (to: Project, way: Way = 'after') => ({ follows: { book: to.id, title: to.title, way } })
const shelf = (...books: Project[]) => Object.fromEntries(books.map(b => [b.id, b]))
const carried = (project: Project, ...books: Project[]) => {
  const got = carry(project, shelf(project, ...books))
  return got ? { ...project, entities: got.entities } : project
}
const named = (project: Project, name: string) => project.entities.find(e => e.name === name)

describe('bringing people along', () => {
  it('adds only who is mentioned, with what the other book says', () => {
    const two = book('two', ['The ferry was late again, and Mara was on it.'], after(first))
    const got = carry(two, shelf(first, two))!
    expect(got.entities.map(e => e.name)).toEqual(['Mara Voss'])
    expect(got.entities[0]).toMatchObject({ id: 'mara', role: '', appears: [1], from: [{ book: 'novel', way: 'after', summary: 'Mends nets and keeps accounts.' }] })
    expect(got.seen).toEqual({ 'two-c1s1': ['mara'] })
  })

  it('does nothing the second time, and leaves the other book alone', () => {
    const before = JSON.stringify(first)
    const two = carried(book('two', ['There was Mara.'], after(first)), first)
    expect(carry(two, shelf(first, two))).toBeNull()
    expect(JSON.stringify(first)).toBe(before)
  })

  it('joins someone already here and keeps what this book says', () => {
    const mine = entry('character', 'Mara', 'She lost an eye.', { id: 'm1' })
    const two = carried(book('two', ['There was Mara.'], { ...after(first), entities: [mine] }), first)
    expect(two.entities).toHaveLength(1)
    expect(two.entities[0]).toMatchObject({ id: 'm1', summary: 'She lost an eye.', from: [{ id: 'mara' }] })
  })

  it('tells two surnames apart', () => {
    const mine = entry('character', 'Mara Quill', 'A baker.', { id: 'm1' })
    const two = carried(book('two', ['There was Mara Quill.'], { ...after(first), entities: [mine] }), first)
    expect(two.entities).toEqual([mine])
  })

  it('does not take a word at the start of a sentence for a name', () => {
    const old = { ...first, entities: [entry('character', 'Will Hart', 'A smith.')] }
    expect(carry(book('two', ['Will you come? They asked twice.'], after(old)), shelf(old))).toBeNull()
    expect(carry(book('two', ['Then came Will, late.'], after(old)), shelf(old))?.entities).toHaveLength(1)
  })

  it('follows changes in the other book, and keeps the copy when it is deleted', () => {
    const two = carried(book('two', ['There was Mara.'], after(first)), first)
    const edited = { ...first, entities: first.entities.map(e => (e.id === 'mara' ? { ...e, role: 'Smuggler' } : e)) }
    expect(carried(two, edited).entities[0].from![0].role).toBe('Smuggler')
    expect(carry(two, shelf(two))).toBeNull()
  })

  it('reaches back through a series', () => {
    const two = carried(book('two', ['There was Mara.'], after(first)), first)
    const three = carried(book('three', ['There were Mara and Fenn.'], after(two)), two, first)
    expect(named(three, 'Mara Voss')!.from!.map(l => l.book)).toEqual(['two', 'novel'])
    expect(named(three, 'Fenn')!.from!.map(l => l.book)).toEqual(['novel'])
    expect(three.entities).toHaveLength(2)
  })

  it('treats an unknown order as still to come, and survives a circle', () => {
    const two = book('two', [], after(first))
    const three = book('three', [], after(two, 'before'))
    expect(relatedBooks(three, shelf(first, two, three)).map(r => r.way)).toEqual(['before', 'before'])
    const loop = { ...first, ...after(three) }
    expect(relatedBooks(three, shelf(loop, two, three))).toHaveLength(2)
    expect(connectable(shelf(first, two, three), first)).toEqual([])
  })
})

describe('in the store', () => {
  const run = (project: Project, ...books: Project[]) => {
    let state = { projects: shelf(project, ...books) }
    const act = (action: Parameters<typeof reducer>[1]) => ((state = reducer(state, action)), state.projects[project.id])
    const look = () => {
      const got = carry(state.projects[project.id], state.projects)
      if (got) act(library.carried({ project: project.id, ...got }))
      return state.projects[project.id]
    }
    return { act, look }
  }

  it('keeps a separated or deleted person away, until undone', () => {
    const { act, look } = run(book('two', ['There were Mara and Fenn.'], after(first)), first)
    const two = look()
    expect(two.parts[0].chapters[0].scenes[0].who).toEqual(['mara', 'fenn'])
    act(library.entityParted({ project: 'two', id: 'mara' }))
    act(library.entityRemoved({ project: 'two', id: 'fenn' }))
    expect(look().entities).toEqual([expect.not.objectContaining({ from: expect.anything() })])
    act(library.entityPut({ project: 'two', entity: named(two, 'Fenn') as Entity }))
    expect(look().follows!.apart).toEqual(['novel/mara'])
  })

  it('lets go of the other book when disconnected', () => {
    const { act, look } = run(book('two', ['There was Mara.'], after(first)), first)
    look()
    const alone = act(library.linked({ project: 'two' }))
    expect(alone.follows).toBeUndefined()
    expect(alone.entities[0].from).toBeUndefined()
  })
})

describe('asking', () => {
  it('guesses the book that shares its people', () => {
    const found = [entry('character', 'John', ''), entry('character', 'Mara', '')]
    expect(guessBook('Two', found, shelf(first))).toMatchObject({ book: { id: 'novel' }, names: ['John Hale', 'Mara Voss'] })
    expect(guessBook('The Long Tide', found, shelf(first))).toBeUndefined()
    expect(guessBook('Two', [entry('character', 'John', '')], shelf(first))).toBeUndefined()
    const two = { ...first, id: 'two', title: 'Two', ...after(first) }
    expect(guessBook('Three', found, shelf(first, two))!.book.id).toBe('two')
  })

  it('keeps out who the writer unticked', () => {
    const found = [entry('character', 'John', ''), entry('character', 'Mara', '')]
    expect(apartFrom(first, found, ['John'])).toEqual(['novel/john'])
  })

  it('finds books again under a new id', () => {
    const two = carried(book('two', ['There was Mara.'], { follows: { ...after(first).follows, apart: ['novel/x'] } }), first)
    const moved = rehome(two, new Map([['novel', 'novel-2']]))
    expect(moved.follows).toMatchObject({ book: 'novel-2', apart: ['novel-2/x'] })
    expect(moved.entities[0].from![0].book).toBe('novel-2')
  })
})

describe('what the co-writer is told', () => {
  const tell = async (way: Way, job: JobId, text: string, off: string[] = []) => {
    const two = carried(book('two', ['Then John opened the door, and there was Mara.'], after(first, way)), first)
    const { pieces } = await gather(two, { job, scene: 'two-c1s1', text, off }, undefined, [], relatedBooks(two, shelf(first)))
    return { two, pieces, text: pieces.map(p => `${p.name}\n${p.text}`).join('\n') }
  }
  const line = 'Then John opened the door, and there was Mara.'

  it('knows the past in a sequel, and reads old pages only when asked something', async () => {
    const edit = await tell('after', 'dialogue', line)
    expect(edit.text).toContain('It comes after “The Long Tide”')
    expect(edit.text).toContain('John drowns off the harbour wall')
    expect(edit.text).toContain('Never answers a question directly.')
    expect(edit.text).not.toContain('mending a net and did not look up')
    const chat = await tell('after', 'chat', 'Where did John first meet Mara?')
    expect(chat.text).toContain('mending a net and did not look up')
    expect(chat.text).not.toMatch(/\[c2s1\]|bakery|twin/)
    expect(new Set(chat.pieces.map(p => p.id)).size).toBe(chat.pieces.length)
  })

  it('leaves the other book out when that is turned off', async () => {
    const { pieces } = await tell('after', 'chat', 'Where did John first meet Mara?', ['books'])
    expect(pieces.some(p => p.id.includes('novel'))).toBe(false)
  })

  it('gives nothing away in a prequel', async () => {
    const { two, pieces, text } = await tell('before', 'dialogue', line)
    expect(text).toContain('Nothing that happens there has happened yet')
    expect(text).toContain('Never answers a question directly.')
    pieces.filter(p => p.id !== 'intents').forEach(p => expect(p.text).not.toMatch(/drowns|cut the rope|in love/))
    expect(pieces.find(p => p.id === 'intents')!.text).toContain('John drowns off the harbour wall')
    expect(slips(two, 'two-c1s1', line, `${line} He would have drowned by the harbour wall.`).map(s => s.kind)).toContain('secret')
    expect(remember(two).chunks.find(c => c.kind === 'person' && c.source === 'john')!.body).not.toContain('drowns')
  })
})
