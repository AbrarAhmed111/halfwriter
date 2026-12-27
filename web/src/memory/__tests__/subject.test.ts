import { describe, expect, it } from '@jest/globals'
import { toHtml } from '@/utils/text'
import type { Chapter, Project } from '@/utils/types'
import { aimOf, subjectOf } from '../ask'
import { gather, type JobId, type Need } from '../gather'
import { readingLine, readingOf, runsOf } from '../reading'
import { novel } from '../__fixtures__/story'

/** Paragraphs of sixty words that no other scene has. */
const prose = (name: string, words: number) =>
  Array.from({ length: words / 60 }, (_, p) => `${name}p${p}start ${Array.from({ length: 58 }, (_, w) => `${name}x${(p * 7 + w) % 400}`).join(' ')} ${name}p${p}end`)

/** Twelve long chapters. Chapter 5 is open, and chapter 8 has three scenes. */
function long(more: Partial<Project> = {}, summaries = true): Project {
  const base = novel(more)
  const [part] = base.parts
  const chapters = part.chapters.map((c, i): Chapter => {
    const scene = (n: number, words: number) => ({ ...c.scenes[0], id: `c${i + 1}s${n}`, title: `Scene ${n}`, html: toHtml(prose(`c${i + 1}s${n}`, words)), words })
    return { ...c, summary: summaries ? c.summary : '', scenes: i === 7 ? [scene(1, 900), scene(2, 900), scene(3, 900)] : i === 4 ? [scene(1, 3_000), scene(2, 600)] : [scene(1, 1_200)] }
  })
  return { ...base, parts: [{ ...part, chapters }] }
}

const read = async (project: Project, text: string, job: JobId = 'chat', more: Partial<Need> = {}) => {
  const got = await gather(project, { job, scene: 'c5s1', text, off: [], ...more })
  return { ...got, text: got.pieces.map(p => p.text).join('\n') }
}
/** Every paragraph of a scene, first word to last. */
const holds = (text: string, name: string, words: number) => prose(name, words).every(p => text.includes(p))
/** As if everything fitted, or as if some pieces only went short. */
const given = (pieces: { id: string }[], short: (id: string) => boolean = () => false) => ({ sent: pieces.map(p => ({ id: p.id, short: short(p.id) })), left: [] })

describe('what a question is about is read in full', () => {
  it.each(['chat', 'plan'] as const)('sends every word of an open scene of 3,000 words (%s)', async job => {
    const { text, pieces } = await read(long(), 'What do you think about this scene?', job)
    expect(holds(text, 'c5s1', 3_000)).toBe(true)
    // In parts, so that an AI with little room still gets some of it whole.
    expect(pieces.filter(p => p.id === 'now' || p.id.startsWith('now:'))).toHaveLength(2)
    expect(pieces.every(p => p.text.length <= 120_000 && (p.brief ?? '').length <= 4_000)).toBe(true)
  })

  it('sends the whole chapter, and not only its open scene', async () => {
    const { text } = await read(long(), 'What do you think about this chapter?')
    expect(holds(text, 'c5s1', 3_000) && holds(text, 'c5s2', 600)).toBe(true)
  })

  it.each(['chat', 'plan'] as const)('sends all of a chapter that is named (%s)', async job => {
    const { text } = await read(long(), 'Is chapter 8 any good?', job)
    for (const n of [1, 2, 3]) expect(holds(text, `c8s${n}`, 900)).toBe(true)
  })

  it.each(['chat', 'plan'] as const)('sends how the book ends, with the plan for it and what is still open (%s)', async job => {
    const threads = [{ id: 'rope', name: 'The rope', question: 'Who cut it?', status: 'active' as const, beats: [], note: '' }]
    const { text } = await read(long({ threads, overview: { ending: 'The harbour freezes over.' } }), 'What would make the ending hit harder?', job)
    expect(holds(text, 'c12s1', 1_200)).toBe(true)
    expect(text).toContain('The harbour freezes over.')
    expect(text).toContain('Who cut it?')
  })

  it('keeps off what the writer turned off', async () => {
    const { text } = await read(long(), 'Is chapter 8 as good as this scene?', 'chat', { off: ['now', 'passages', 'summaries'] })
    expect(text).not.toMatch(/c5s1x|c8s1x/)
  })
})

describe('broad questions', () => {
  it.each(['How is the story progressing?', 'Is the pacing right?'])('bring every chapter although they share no words with it: %s', async q => {
    const { text, pages } = await read(long(), q)
    for (let n = 1; n <= 12; n++) expect(text).toContain(`Summary of day ${n}.`)
    expect(holds(text, 'c5s1', 3_000)).toBe(true)
    expect(pages.filter(p => p.piece === 'summaries')).toHaveLength(12)
  })

  it('show how a chapter without a summary begins and ends', async () => {
    const { text } = await read(long({}, false), 'How is the story progressing?')
    expect(text).toContain('No summary yet')
    for (const n of [1, 3, 11]) {
      expect(text).toContain(`c${n}s1p0start`)
      expect(text).toContain(`c${n}s1p19end`)
    }
  })

  it('read the neighbours of a chapter to judge its pace', async () => {
    const { text } = await read(long(), 'Is the pacing right?')
    for (const n of [4, 6]) expect(holds(text, `c${n}s1`, 1_200)).toBe(true)
    expect(holds(text, 'c5s2', 600)).toBe(true)
  })

  it('are told apart from questions about one thing', () => {
    const about = (q: string) => subjectOf(q, aimOf(novel(), q, 5))
    expect(about('Who is Fenn?')).toEqual({ chapter: false, ending: false, book: false, flow: false })
    expect(about('Who ends up with the ring?').ending).toBe(false)
    expect(about('How does this chapter end?')).toMatchObject({ chapter: true, ending: false })
    expect(about('What do you think about the chapter where they meet?').chapter).toBe(false)
    expect(about('Does the ending work?').ending).toBe(true)
    expect(about('What do you honestly think of my book?').book).toBe(true)
  })
})

describe('saying what was read', () => {
  it('names the chapters read in full, in part and only as a summary', async () => {
    const project = long()
    const { pieces, pages } = await read(project, 'Is the pacing right?')
    const all = readingOf(project, pages, given(pieces))
    expect(all).toMatchObject({ full: [4, 5, 6], short: [] })
    expect(readingLine(all)).toBe('Read all of chapters 4 to 6 and a summary of chapters 1 to 3 and 7 to 12.')

    // The first half of the open scene didn't fit.
    const some = readingOf(project, pages, given(pieces, id => id === 'now'))
    expect(some).toMatchObject({ full: [4, 6], part: [5], short: [5] })
    expect(readingLine(some)).toContain('Chapter 5 didn’t fit in full')
  })

  it('counts nothing that was left out', async () => {
    const project = long()
    const { pieces, pages } = await read(project, 'What do you think about this chapter?')
    const reading = readingOf(project, pages, given(pieces.filter(p => !p.id.startsWith('now') && !p.id.startsWith('c5'))))
    expect(reading.full).not.toContain(5)
    expect(reading.sum).toContain(5)
    expect(reading.short).toEqual([5])
  })

  it('tells the AI too when it only got a summary', async () => {
    const { pieces } = await read(long(), 'Is chapter 8 any good?')
    expect(pieces.find(p => p.id === 'c8s1:part-1')!.brief).toMatch(/only a summary of the chapter.*Summary of day 8\./)
    expect(pieces.find(p => p.id === 'c8s2:part-1')!.brief).toContain('only how it begins and ends')
  })

  it('puts numbers the way people say them', () => {
    expect(runsOf([1, 2, 3, 5, 7, 8])).toBe('1 to 3, 5, 7 and 8')
  })
})

describe('what is meant to be unclear', () => {
  const threads = [{ id: 'bell', name: 'The bell', question: 'Did it ring, or did she dream it?', status: 'active' as const, beats: [{ chapter: 5, text: 'It rings.' }], note: '', unclear: true }]
  it.each(['chat', 'plan', 'check'] as const)('is always said (%s)', async job => {
    const { pieces } = await read(long({ threads }), 'Who is Fenn?', job)
    expect(pieces.find(p => p.id === 'unclear')!.text).toContain('Did it ring')
  })
  it('reaches a rewrite of its chapter, so that nothing answers it', async () => {
    const { pieces } = await read(long({ threads }), 'She heard it.', 'expand')
    expect(pieces.find(p => p.id === 'threads')!.text).toContain('left unclear on purpose')
  })
})
