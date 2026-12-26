import { describe, expect, it } from '@jest/globals'
import { takeCites } from '@/components/write/context'
import { library as actions } from '@/store/librarySlice'
import type { AppDispatch } from '@/store/store'
import store from '@/store/store'
import { aimOf } from '../ask'
import { slipNote, slips, warning } from '../guard'
import { keepNote, splitNotes } from '../notes'
import { findWords } from '../search'
import { remember } from '../chunks'
import { shortened, wantSummary } from '../summaries'
import { novel } from '../__fixtures__/story'

describe('watching what the co-writer adds', () => {
  const check = (after: string) => slips(novel(), 'c5s1', 'John put the letter on the table.', after)
  it('is quiet about a plain edit', () => {
    expect(slipNote(check('John laid the letter down on the table, slowly, and waited for Mara.'))).toBeNull()
  })
  it('notices somebody new', () => {
    expect(slipNote(check('John laid the letter down. Fenn watched from the door.'))).toContain('Fenn')
    expect(slipNote(check('John laid the letter down and thought of Isabella.'))).toContain('Isabella')
  })
  it('notices a secret slipping out', () => {
    expect(slipNote(check('John laid the letter down. One day she would cut the rope.'))).toContain('give away')
  })
})

describe('how a secret is worded for the co-writer', () => {
  it('ends every sentence, and lists only people as not knowing', () => {
    const plans = [{ id: 'p', text: 'Mara cut the rope', kind: 'secret' as const, chapter: 40, reveal: 35, who: ['mara'], knows: [{ who: 'mara' }], why: 'Guilt' }]
    const project = novel({ plans })
    expect(warning(project, remember(project).byId.get('plan:p')!, 5, ['mara', 'john', 'guild'])).toBe(
      'Chapter 40 (still to come): Mara cut the rope. Because: Guilt. Readers must not learn this before chapter 35. Knows it by now: Mara. Doesn’t know it yet: John.',
    )
  })
})

describe('what a question is about', () => {
  it.each([
    ['What happens in chapter 3?', [3]],
    ['Compare chapters two to four', [2, 3, 4]],
    ['Is this chapter too slow?', [5]],
    ['Chapter 300?', []],
  ])('%s', (text, chapters) => expect(aimOf(novel(), text, 5).chapters.sort()).toEqual(chapters))
  it('knows who and what kind of thing', () => {
    const aim = aimOf(novel(), 'Why does Mara lie to John?', 5)
    expect(aim.who.sort()).toEqual(['john', 'mara'])
    expect(aim.kinds).toContain('person')
  })
})

describe('searching by words', () => {
  it('finds other forms of a word and ranks rare ones first', () => {
    const { chunks } = remember(novel())
    expect(findWords(chunks, 'polishing lamps')[0].chunk.source).toBe('c8s1')
    expect(findWords(chunks, 'the and of')).toEqual([])
  })
})

describe('suggestions from a planning talk', () => {
  const reply = [
    'Let him drown [death]. It pays off [c2s1].',
    '@@ {"kind":"secret","status":"confirmed","text":"Mara kept the knife","who":["Mara"],"chapter":40,"reveal":35,"knows":["Mara","Nobody"],"why":"Guilt"}',
    '@@ {"kind":"spell","text":"Not a kind"}',
    '@@ {"kind":"event","text":"Cut off hal',
  ].join('\n')

  it('are taken out of the text, and only whole ones count', () => {
    const { text, notes } = splitNotes(reply)
    expect(text).toBe('Let him drown [death]. It pays off [c2s1].')
    expect(notes).toMatchObject([{ kind: 'secret', status: 'confirmed', chapter: 40, reveal: 35, knows: ['Mara', 'Nobody'] }])
    expect(takeCites(text, novel())).toEqual({ text: 'Let him drown. It pays off.', cites: ['c2s1'], refs: ['death'] })
  })

  it('never show a marker that is still arriving', () => {
    expect(splitNotes('Yes.\n@').text).toBe('Yes.')
    expect(splitNotes('Yes.\n@@ {"kind":"ev').text).toBe('Yes.')
  })

  it('change the story only when kept, and can be taken back', () => {
    const app = store.dispatch as AppDispatch
    app(actions.projectPut(novel()))
    const plans = () => store.getState().library.projects.novel.plans!
    const count = plans().length
    const [note] = splitNotes(reply).notes
    expect(plans()).toHaveLength(count)
    const undo = keepNote(app, store.getState().library.projects.novel, note, 'rejected')
    expect(plans()[count]).toMatchObject({ text: 'Mara kept the knife', status: 'rejected', who: ['mara'], knows: [{ who: 'mara' }], reveal: 35 })
    undo()
    expect(plans()).toHaveLength(count)
  })
})

describe('chapter summaries', () => {
  it('are wanted when missing or out of date, never over the author’s own', () => {
    const project = novel()
    const [a, b, c] = project.parts[0].chapters
    const long = `<p>${'word '.repeat(100)}</p>`
    for (const chapter of [a, b, c]) chapter.scenes[0].html = long
    a.summary = ''
    b.summaryOf = 'old'
    expect(wantSummary(project).map(x => x.id)).toEqual(['c1', 'c2'])
  })
  it('keep the ending of a very long chapter', () => {
    const cut = shortened(`Start ${'word '.repeat(30_000)}end`)
    expect(cut.length).toBeLessThan(60_000)
    expect(cut).toMatch(/^Start[^]*end$/)
  })
})
