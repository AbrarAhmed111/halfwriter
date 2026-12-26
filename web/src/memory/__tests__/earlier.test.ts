import { describe, expect, it } from '@jest/globals'
import reducer, { library } from '@/store/librarySlice'
import { connectable, rehome, relatedBooks } from '@/store/series'
import { toHtml } from '@/utils/text'
import type { Entity, Project, Stand } from '@/utils/types'
import { emptyProject } from '@/data'
import { entry, novel } from '../__fixtures__/story'
import { remember } from '../chunks'
import { apartFrom, carry, guessBook } from '../earlier'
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
const after = (to: Project, way: Stand = 'after') => ({ follows: { book: to.id, title: to.title, way } })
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

  it('stands to each book as the writer says, and survives a circle', () => {
    const two = book('two', [], after(first))
    const three = book('three', [], after(two, 'before'))
    const ways = (book: Project) => relatedBooks(book, shelf(first, two, three)).map(r => r.way)
    expect(ways(three)).toEqual(['before', 'before'])
    expect(ways({ ...three, follows: { ...three.follows!, rest: { novel: 'after' } } })).toEqual(['before', 'after'])
    const loop = { ...first, ...after(three) }
    expect(relatedBooks(three, shelf(loop, two, three))).toHaveLength(2)
    expect(connectable(shelf(first, two, three), first)).toEqual([])
    expect(connectable(shelf(first, two, three)).map(b => b.id)).toEqual(['three'])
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
    // Even when the last book has fewer of them.
    expect(guessBook('Three', found, shelf(first, { ...two, entities: [] }))!.book.id).toBe('two')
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
  const tell = async (way: Stand, job: JobId, text: string, off: string[] = []) => {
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

describe('three books, the second before and after the first', () => {
  // Chapter 1 goes on after the first book. Chapter 2 is years before it. Chapter 3 goes on again.
  const page = (n: number, text: string) => ({
    ...emptyProject('x', 'x', '').parts[0].chapters[0], id: `t${n}`, title: `Part ${n}`, summary: `Sum of ${n}.`, ...(n === 2 && { past: true }),
    scenes: [{ ...emptyProject('x', 'x', '').parts[0].chapters[0].scenes[0], id: `t${n}s1`, html: toHtml([text]), words: 9 }],
  })
  const line = 'Then John opened the door, and there was Mara.'
  const blank = book('two', [], after(first, 'both'))
  const two = carried({
    ...blank,
    parts: [{ ...blank.parts[0], chapters: [page(1, 'Then John buried the harbour master, and Mara watched.'), page(2, line), page(3, line)] }],
  }, first)
  const ask = async (project: Project, scene: string, job: JobId, text: string, ...books: Project[]) => {
    const { pieces } = await gather(project, { job, scene, text, off: [] }, undefined, [], relatedBooks(project, shelf(...books)))
    return { pieces, text: pieces.map(p => `${p.name}\n${p.text}`).join('\n') }
  }

  it('hides the first book in a chapter set before it', async () => {
    const { pieces, text } = await ask(two, 't2s1', 'dialogue', line, first)
    expect(text).toContain('Set before it: chapter 2.')
    expect(text).toContain('Never answers a question directly.')
    expect(pieces.find(p => p.id === 'intents')!.text).toContain('John drowns')
    pieces.filter(p => p.id !== 'intents').forEach(p => expect(p.text).not.toMatch(/drowns|in love|buried the harbour/))
    expect(text).toContain('Chapter 1 (set later, nobody here knows it yet)')
  })

  it('knows it in the others, and remembers its own past', async () => {
    const { pieces, text } = await ask(two, 't3s1', 'dialogue', line, first)
    expect(text).toContain('John drowns off the harbour wall')
    expect(pieces.some(p => p.id === 'intents')).toBe(false)
    expect(text).toContain('Chapter 2 (set in the past): Sum of 2.')
  })

  it('checks a rewrite by its chapter', () => {
    const slip = (scene: string) => slips(two, scene, line, `${line} He would have drowned by the harbour wall.`).some(s => s.kind === 'secret')
    expect(slip('t2s1')).toBe(true)
    expect(slip('t3s1')).toBe(false)
  })

  it('knows everything in the last book', async () => {
    const three = carried(book('three', [line], after(two)), two, first)
    const john = named(three, 'John Hale')!
    expect(john.from!.map(l => [l.book, l.way])).toEqual([['two', 'after'], ['novel', 'after']])
    expect(carry(three, shelf(three, two, first))).toBeNull()
    const { pieces, text } = await ask(three, 'three-c1s1', 'dialogue', line, two, first)
    expect(text).toContain('John drowns off the harbour wall')
    expect(pieces.some(p => p.id === 'intents')).toBe(false)
    const chat = await ask(three, 'three-c1s1', 'chat', 'Did John bury the harbour master before he met Mara?', two, first)
    expect(chat.text).toContain('buried the harbour master')
    expect(chat.text).toContain('mending a net')
  })

  it('finds people in the first book that the second never took over', () => {
    const plain = { ...two, entities: two.entities.map(({ from: _, ...e }) => e) }
    const three = carried(book('three', [line], after(two)), plain, first)
    expect(named(three, 'John Hale')!.from!.map(l => l.book)).toEqual(['two', 'novel'])
    expect(carry(three, shelf(three, plain, first))).toBeNull()
  })

  it('marks chapters, and takes that back', () => {
    let state = { projects: shelf(two, first) }
    const act = (past: string[]) => {
      state = reducer(state, library.linked({ project: 'two', follows: two.follows, past }))
      return state.projects.two.parts[0].chapters.filter(c => c.past).map(c => c.id)
    }
    expect(act(['t1', 't3'])).toEqual(['t1', 't3'])
    expect(act(['t2'])).toEqual(['t2'])
  })
})
