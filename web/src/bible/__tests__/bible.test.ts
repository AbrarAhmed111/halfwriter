import { describe, expect, it } from '@jest/globals'
import library, { library as actions } from '@/store/librarySlice'
import { remember } from '@/memory/chunks'
import { changes } from '@/memory/keeper'
import { novel } from '@/memory/__fixtures__/story'
import type { Project } from '@/utils/types'
import { adopt, alreadyIn, blockedBy, decidedBefore, reversed } from '../adopt'
import { finalFields, isPlain, missing, movedOn, plainBond, proposalsIn } from '../compare'
import { factsIn, objectsIn, veiled } from '../facts'
import { CannotRead, sectionsOf, textOf } from '../source'
import { batchesOf, joinsIn, matchOf, siftsOf, targetsOf, veilIn, veilsOf } from '../targets'
import type { BibleFact, BibleImport, Choice, Proposal, Same } from '../types'

const BIBLE = `# Characters
## Mara Voss
Mara grew up on the outer islands. She counts under her breath when she lies.

## Tobias Reed
Tobias, whom everyone calls Toby, runs the ferry office. He might turn out to be Fenn's son.

# What really happened
Mara's brother was never lost at sea. Readers learn this in chapter 33.`

const sections = sectionsOf(BIBLE)
const say = (...lines: object[]) => lines.map(l => JSON.stringify(l)).join('\n')
const read = (...lines: object[]) => factsIn(say(...lines), sections)
const from = (facts: BibleFact[], proposals: Proposal[] = [], id = 'b1'): BibleImport => ({
  id, name: 'Notes.txt', at: 1, source: BIBLE, status: 'review', work: { facts, read: {}, done: {} }, proposals,
})
const byId = new Map(sections.map(s => [s.id, s]))
/** Lays facts beside the story with a made-up answer. T1, T2 and so on are in the order of the facts. */
const compared = (facts: BibleFact[], answer: string, story = novel(), pairs: Same[] = []) =>
  batchesOf(targetsOf(facts, story, pairs), story, 50_000).flatMap(b => proposalsIn(b, answer, story))
const put = (story: Project, proposals: Proposal[], doc = from([], proposals)) => {
  const { puts, kept } = adopt(story, proposals, doc, byId)
  const state = library({ projects: { [story.id]: story } }, actions.recordsPut({ project: story.id, puts }))
  return { story: state.projects[story.id], puts, kept }
}

const island = { kind: 'person', name: 'Mara Voss', field: 'past', text: 'Mara grew up on the outer islands.', s: 'S1', q: 'Mara grew up on the outer islands' }
const toby = { kind: 'person', name: 'Tobias Reed', field: 'role', text: 'Ferry clerk', s: 'S2', q: 'runs the ferry office' }
const alias = { kind: 'person', name: 'Tobias Reed', field: 'alias', text: 'Toby', s: 'S2', q: 'whom everyone calls Toby' }

describe('reading a document', () => {
  it('splits it at its headings and names each section after its words', () => {
    expect(sections.map(s => s.path.join('/'))).toEqual(['Characters/Mara Voss', 'Characters/Tobias Reed', 'What really happened'])
    const edited = sectionsOf(BIBLE.replace('runs the ferry office', 'owns the ferry'))
    expect(edited.map(s => s.id === byId.get(s.id)?.id)).toEqual([true, false, true])
  })
  it('loses nothing of a long text without headings', () => {
    const words = Array.from({ length: 6_000 }, (_, i) => `word${i}${i % 12 === 11 ? '.' : ''}`)
    const parts = sectionsOf(words.join(' '))
    expect(parts.length).toBeGreaterThan(10)
    expect(parts.every(p => p.text.length <= 2_400)).toBe(true)
    expect(parts.map(p => p.text).join(' ').split(/\s+/)).toEqual(words)
  })
  it('says what to do with a file it can’t read', async () => {
    await expect(textOf(new File(['x'], 'old.doc'))).rejects.toThrow('.docx')
    await expect(textOf(new File(['x'], 'photo.png'))).rejects.toBeInstanceOf(CannotRead)
    await expect(textOf(new File(['\uFEFFA\r\nB\0'], 'notes.txt'))).resolves.toBe('A\nB')
  })
})

describe('taking out facts', () => {
  it('reads what is whole in a broken reply', () => {
    expect(objectsIn('Sure!\n```json\n[{"a":1},\n{"a":"cut\n{"a":2}\n{"a":')).toEqual([{ a: 1 }, { a: 2 }])
  })
  it('keeps a quote only when the document has it', () => {
    const [good, bad] = read(island, { ...island, q: 'Mara was born in Paris in winter' })
    expect(good).toMatchObject({ section: sections[0].id, quote: island.q, kind: 'entry', field: 'past' })
    expect(bad.quote).toBeUndefined()
    expect(bad.sure).toBeLessThan(good.sure)
  })
  it('never makes a fact of a maybe, or puts a secret into a profile', () => {
    const [maybe, secret, open] = read(
      { kind: 'person', name: 'Tobias Reed', field: 'past', text: 'Toby may be Fenn’s son.', sure: 'proposed', s: 'S2' },
      { kind: 'person', name: 'Mara Voss', field: 'knows', text: 'Her brother is alive.', hidden: true, s: 'S3', reveal: 33 },
      { kind: 'event', text: 'Someone burns the ferry.', sure: 'open', s: 'S2' },
    )
    expect(maybe).toMatchObject({ kind: 'decision', standing: 'proposed' })
    expect(secret).toMatchObject({ kind: 'plan', sort: 'secret', reveal: 33, who: ['Mara Voss'] })
    expect(open).toMatchObject({ kind: 'decision', standing: 'proposed', open: true })
  })
})

describe('seeing all facts side by side', () => {
  it('doesn’t take the number of a heading for a chapter', () => {
    const parts = sectionsOf('# 23. The evidence\nJay hides a drive.\n# 24. The release\nIt comes out in chapter 31.')
    const event = (s: string, chapter: number) => ({ kind: 'event', text: 'Something comes out.', s, chapter })
    const found = factsIn(say(event('S1', 23), event('S2', 24), event('S2', 31)), parts)
    expect(found.map(f => f.chapter)).toEqual([undefined, undefined, 31])
  })
  const facts = read(
    { ...island, field: 'summary', text: 'Mara cut the rope.' },
    { kind: 'bond', name: 'Mara', to: 'Fenn', text: 'is the daughter of', s: 'S1' },
    { kind: 'decision', text: 'Never show the lighthouse at noon.', s: 'S1' },
    { kind: 'decision', text: 'Never show the lighthouse in snow.', s: 'S2' },
    { kind: 'decision', text: 'Perhaps the lighthouse burns.', sure: 'proposed', s: 'S2' },
    { kind: 'style', text: 'Short chapters.', s: 'S3' },
  )
  it('keeps what gives the story away out of open profiles', () => {
    const [summary, bond, decision] = veiled(facts, facts.map(f => f.id))
    expect(summary).toMatchObject({ kind: 'plan', sort: 'secret', text: 'Mara cut the rope.', who: ['Mara Voss'] })
    expect(bond).toMatchObject({ kind: 'plan', sort: 'secret', text: 'Mara is the daughter of Fenn.', who: ['Mara', 'Fenn'] })
    expect(decision).toBe(facts[2])
  })
  it('shows open facts next to the secrets', () => {
    expect(veilsOf(facts, 20_000)).toEqual([])
    const [secret] = read({ kind: 'secret', text: 'Mara cut the rope.', s: 'S1' })
    const [{ labels, known, context }] = veilsOf([...facts, { ...secret, id: 'secret' }], 20_000)
    expect(context).toMatch(/<secrets>\nS1 Mara cut the rope.\n<\/secrets>/)
    expect([...labels.values()]).toEqual([facts[0], facts[1]])
    // The bond only shares a name with the secret, so it gives nothing away.
    expect(veilIn([{ hide: { F1: 'S1', F2: 'S1', F9: 'S1' } }], labels, known)).toEqual([facts[0].id])
    expect(veilIn([{ hide: { F1: 'S7' } }], labels, known)).toEqual([])
  })
  it('makes one point of several only when nothing is lost and all are of a kind', () => {
    // Only the two decisions are of a kind. The idea and the single style note have nothing to join.
    expect(siftsOf(facts, 40_000).map(o => o.labels.size)).toEqual([2])
    const labels = new Map(facts.map((f, i) => [`F${i + 1}`, f]))
    const of = (n: number) => `F${n + 1}`
    const join = (text: string, ...ns: number[]) => joinsIn([{ join: ns.map(of), text }], labels)
    const both = join('Never show the lighthouse at noon or in snow.', 2, 3)
    expect(both[0].ids).toHaveLength(2)
    expect(join('Something else entirely.', 2, 3)).toEqual([])
    const merged = targetsOf(facts, novel(), [], both).filter(o => o.kind === 'decision')
    expect(merged.map(o => o.facts.length).sort()).toEqual([1, 2])
    const story = novel()
    const proposals = batchesOf(targetsOf(facts, story, [], both), story, 50_000).flatMap(b => proposalsIn(b, '', story))
    expect(proposals.map(p => p.after.text)).toContain('Never show the lighthouse at noon or in snow.')
    // An idea never becomes part of a decision.
    const mixed = [{ ids: [facts[2].id, facts[4].id], text: 'Never at noon, and it burns.' }]
    expect(targetsOf(facts, novel(), [], mixed).filter(o => o.kind === 'decision')).toHaveLength(3)
  })
})

describe('finding who is meant', () => {
  it('knows the story’s people by name, first name and matched name', () => {
    const facts = read({ ...island, name: 'Mara' }, { ...island, name: 'The Net Mender', text: 'She mends nets.' }, toby, alias, { ...toby, name: 'Toby', field: 'summary', text: 'Toby hums.' })
    const story = novel()
    const targets = targetsOf(facts, story, [{ a: 'The Net Mender', b: 'Mara Voss' }])
    expect(targets.map(t => [t.name, t.entity?.id])).toEqual([['Mara Voss', 'mara'], ['Tobias Reed', undefined]])
    expect(targets[1].facts).toHaveLength(3)
  })
  it('doesn’t join two people who share a title', () => {
    const lord = (name: string) => ({ kind: 'person', name, field: 'alias', text: 'His Lordship', s: 'S2' })
    expect(targetsOf(read(lord('Aron Pike'), lord('Ben Pike')), novel())).toHaveLength(2)
  })
  it('asks only about names the story doesn’t have', () => {
    expect(matchOf(read(island), novel())).toBeUndefined()
    const wanted = matchOf(read(toby), novel())!
    expect(wanted.labels.get('N1')).toBe('Tobias Reed')
    expect(wanted.context).toContain('Mara Voss')
  })
  it('counts a sentence said twice as one with two sources', () => {
    const says = (s: string) => ({ kind: 'decision', text: 'The ferry never sails on a Sunday in this book.', s })
    expect(targetsOf(read(says('S1'), says('S2')), novel()).map(t => t.facts.length)).toEqual([2])
  })
})

describe('comparing', () => {
  it('sends only what may matter, never the whole story', () => {
    const [batch] = batchesOf(targetsOf(read(island), novel()), novel(), 50_000)
    expect(batch.context).toContain('Mends nets')
    expect(batch.context).not.toContain('timetable')
    expect(batch.context.length).toBeLessThan(4_000)
  })
  it('adds to an entry without losing a list or touching other parts', () => {
    const story = novel()
    story.entities[1].traits = ['patient']
    const [p] = compared(read(island), say({ t: 'T1', verdict: 'new', fields: { past: 'Grew up on the outer islands.', traits: ['secretive'] }, changes: [{ how: 'added', text: 'Childhood' }], c: 0.9 }), story)
    expect(p).toMatchObject({ verdict: 'detail', record: 'mara', category: 'people', after: { past: 'Grew up on the outer islands.', traits: ['patient', 'secretive'] } })
    expect(p.after).not.toHaveProperty('summary')
    expect(p.changes).toEqual([{ how: 'added', text: 'Childhood' }])
  })
  it('says when nothing is new', () => {
    const [p] = compared(read({ ...island, field: 'summary', text: 'Mara mends nets.' }), say({ t: 'T1', verdict: 'updated', fields: { summary: 'Mends nets and keeps accounts.' } }))
    expect(p).toMatchObject({ verdict: 'same', after: {} })
  })
  it('loses nothing when the answer leaves something out', () => {
    const story = novel()
    const [batch] = batchesOf(targetsOf(read(island, toby), story), story, 50_000)
    expect(missing(batch, '{"t":"T1","verdict":"detail"}')).toHaveLength(1)
    const [mara, tobias] = proposalsIn(batch, '', story)
    expect(mara).toMatchObject({ verdict: 'unsure', name: 'Mara Voss' })
    expect(mara.ask).toBeTruthy()
    expect(tobias).toMatchObject({ verdict: 'new', after: { role: 'Ferry clerk' } })
  })
  it('compares the proof a bond needs only when something is saved', () => {
    const bond = (name: string, to: string, text: string) => targetsOf(read({ kind: 'bond', name, to, text, s: 'S1' }), novel())[0]
    expect(plainBond(bond('Mara', 'Fenn', 'is afraid of'), novel())).toMatchObject({ verdict: 'new', pair: ['Mara Voss', 'Fenn'] })
    expect(plainBond(bond('John', 'Mara', 'is in love with'), novel())).toMatchObject({ verdict: 'same' })
    expect(plainBond(bond('John', 'Mara', 'hates'), novel())).toBeUndefined()
  })
})

describe('contradictions', () => {
  const clash = () =>
    compared(read({ ...island, field: 'summary', text: 'Mara cannot count.' }), say({
      t: 'T1', verdict: 'conflict', fields: { past: 'Island childhood.' },
      conflicts: [{ field: 'summary', existing: 'keeps accounts', imported: 'cannot count', where: '[c2s1]', nature: 'outdated', question: 'Can Mara count?', use: 'Mends nets. Cannot count.', keep: '', both: 'Mends nets and pretends to keep accounts.' }],
    }))[0]

  it('wait for the author, and show both sides', () => {
    const story = novel()
    const p = clash()
    expect(p).toMatchObject({ verdict: 'conflict', before: { summary: 'Mends nets and keeps accounts.' }, after: { past: 'Island childhood.' } })
    expect(p.after).not.toHaveProperty('summary')
    expect(p.conflicts[0]).toMatchObject({ scene: 'c2s1', nature: 'outdated', keep: 'Mends nets and keeps accounts.' })
    expect(isPlain(story, p)).toBe(false)
    expect(blockedBy(story, p)).toBeTruthy()
    expect(put(story, [p])).toMatchObject({ kept: [], puts: [] })
  })
  it.each<[Choice, string]>([
    ['use', 'Mends nets. Cannot count.'],
    ['keep', 'Mends nets and keeps accounts.'],
    ['both', 'Mends nets and pretends to keep accounts.'],
    ['open', 'Mends nets and keeps accounts.'],
    ['own', 'Counts badly.'],
  ])('settled with “%s” is saved that way', (choice, summary) => {
    const p = clash()
    p.conflicts[0] = { ...p.conflicts[0], choice, own: 'Counts badly.' }
    const { story } = put(novel(), [p])
    expect(story.entities.find(e => e.id === 'mara')).toMatchObject({ summary, past: 'Island childhood.' })
    const open = story.decisions.filter(d => d.text.includes('Can Mara count?'))
    expect(open.map(d => d.status)).toEqual(choice === 'open' ? ['proposed'] : [])
  })
  it('are found in chapter numbers without asking anyone', () => {
    const facts = read({ kind: 'death', text: 'John drowns off the harbour wall', who: ['John'], chapter: 33, s: 'S3' })
    const story = novel()
    const [batch] = batchesOf(targetsOf(facts, story), story, 50_000)
    const label = [...batch.saved].find(([, c]) => c.source === 'death')![0]
    const [p] = proposalsIn(batch, say({ t: 'T1', verdict: 'same', as: label }), story)
    expect(p).toMatchObject({ verdict: 'conflict', record: 'death', conflicts: [{ field: 'chapter', existing: 'Chapter 40', imported: 'Chapter 33' }] })
    expect(p.after).toEqual({})
    p.conflicts[0].choice = 'use'
    expect(finalFields(p).chapter).toBe(33)
    expect(put(story, [p]).story.plans!.find(o => o.id === 'death')).toMatchObject({ chapter: 33, who: ['john'] })
  })
})

describe('approving', () => {
  const facts = read(
    toby, alias,
    { kind: 'bond', name: 'Toby', to: 'Mara', text: 'is afraid of', s: 'S2' },
    { kind: 'secret', text: 'Mara’s brother was never lost at sea.', who: ['Mara'], knows: ['Toby'], reveal: 33, s: 'S3', q: 'brother was never lost at sea' },
    { kind: 'question', name: 'The brother', text: 'What happened to Mara’s brother?', s: 'S3' },
    { kind: 'history', title: 'The great storm', text: 'A storm took nine boats.', year: 1920, who: [], s: 'S3' },
    { kind: 'style', text: 'No dreams.', s: 'S1' },
    { kind: 'premise', text: 'A pilot who cannot swim.', s: 'S1' },
  )
  const all = () => compared(facts, '')

  it('puts each thing where the story keeps it, with its source', () => {
    const doc = from(facts, all())
    const { story, kept } = put(novel(), doc.proposals, doc)
    expect(kept).toHaveLength(doc.proposals.length)
    const tobias = story.entities.find(e => e.name === 'Tobias Reed')!
    expect(tobias).toMatchObject({ kind: 'character', role: 'Ferry clerk', aliases: ['Toby'], relationships: [{ to: 'mara', verb: 'is afraid of' }] })
    expect(story.plans!.find(p => p.text.includes('never lost'))).toMatchObject({ kind: 'secret', status: 'confirmed', reveal: 33, who: ['mara'], knows: [{ who: tobias.id }] })
    expect(story.threads.at(-1)).toMatchObject({ name: 'The brother', beats: [] })
    expect(story.entities.find(e => e.name === 'The great storm')).toMatchObject({ kind: 'lore', summary: '1920: A storm took nine boats.' })
    expect(story.rules.at(-1)?.text).toBe('No dreams.')
    expect(story.overview?.premise).toBe('A pilot who cannot swim.')
    expect(story.origins![tobias.id][0]).toMatchObject({ import: 'b1', doc: 'Notes.txt', section: 'Characters, Tobias Reed', quote: 'runs the ferry office' })
    // Nothing that was there is gone.
    novel().entities.forEach(e => expect(story.entities.find(o => o.id === e.id)?.summary).toBe(e.summary))
  })
  it('waits with a tie until both people are in the story', () => {
    const bond = all().find(p => p.kind === 'bond')!
    expect(blockedBy(novel(), bond)).toContain('Tobias Reed')
    expect(put(novel(), [bond]).kept).toEqual([])
  })
  it('changes nothing the second time, and can be taken back whole', () => {
    const doc = from(facts, all())
    const before = novel()
    const once = put(before, doc.proposals, doc)
    const twice = put(once.story, doc.proposals, doc)
    for (const list of ['entities', 'plans', 'threads', 'decisions', 'rules'] as const) expect(twice.story[list]).toHaveLength(once.story[list]!.length)
    const back = library({ projects: { novel: once.story } }, actions.recordsPut({ project: 'novel', puts: reversed(once.puts) })).projects.novel
    expect({ ...back, overview: undefined, origins: undefined }).toEqual({ ...before, overview: undefined, origins: undefined })
    expect(Object.values(back.origins!)).toEqual([])
  })
  it('knows what the story has when an answer was not recorded', () => {
    const doc = from(facts, all())
    const { story } = put(novel(), doc.proposals, doc)
    expect(alreadyIn(story, doc).size).toBe(doc.proposals.length)
    expect(alreadyIn(novel(), doc).size).toBe(0)
  })
  it('notices when the story has changed since', () => {
    const story = novel()
    const [p] = compared(read({ ...island, field: 'summary' }), say({ t: 'T1', verdict: 'updated', fields: { summary: 'New.' } }), story)
    expect(movedOn(story, p)).toBe(false)
    const edited = { ...story, entities: story.entities.map(e => (e.id === 'mara' ? { ...e, summary: 'Rewritten.' } : e)) }
    expect(movedOn(edited, p)).toBe(true)
    expect(isPlain(edited, p)).toBe(false)
  })
  it('doesn’t ask again about what was decided, unless the story moved away from it', () => {
    const doc = from(facts, all())
    const { story } = put(novel(), doc.proposals, doc)
    const approved = { ...doc, proposals: doc.proposals.map(p => ({ ...p, state: 'approved' as const })) }
    expect(facts.filter(f => !decidedBefore(story, [approved]).has(f.id))).toEqual([])
    const edited = { ...story, entities: story.entities.map(e => (e.name === 'Tobias Reed' ? { ...e, role: 'Captain' } : e)) }
    expect(decidedBefore(edited, [approved]).size).toBeLessThan(facts.length)
    const rejected = { ...doc, proposals: doc.proposals.map(p => ({ ...p, state: 'rejected' as const })) }
    expect(decidedBefore(novel(), [rejected]).size).toBe(facts.length)
  })
})

it('only what changed is sent to Story Memory again', () => {
  const story = novel()
  const chunks = remember(story).chunks
  const known = new Map(chunks.map(c => [c.id, { stamp: c.stamp, by: 'm' }]))
  const [p] = compared(read(island), say({ t: 'T1', verdict: 'detail', fields: { past: 'Grew up on the outer islands.' } }), story)
  const { put: sent, drop } = changes(remember(put(story, [p]).story).chunks, known)
  expect(sent.length).toBeGreaterThan(0)
  expect(sent.every(c => c.source === 'mara')).toBe(true)
  expect(drop).toEqual([])
})

describe('tidy proposals', () => {
  it('says a friendship once, whoever it is told of', () => {
    const bond = (name: string, to: string, text: string) => ({ kind: 'bond', name, to, text, s: 'S1' })
    const bonds = targetsOf(read(bond('Orla', 'Pim', 'is a friend of'), bond('Pim', 'Orla', 'is a friend of'), bond('Pim', 'Orla', 'works for')), novel())
    expect(bonds.map(b => [b.name, b.facts.length])).toEqual([['Orla and Pim', 2], ['Pim and Orla', 1]])
  })
  it('doesn’t plan what a finished chapter tells', () => {
    const story = novel()
    const scene = story.parts[0].chapters[0].scenes[0].id
    const facts = read({ kind: 'event', text: 'The lamp goes out over breakfast.', s: 'S1' })
    expect(ask(facts, { verdict: 'same', as: scene }).verdict).toBe('same')
    expect(ask(facts, { verdict: 'same' }).verdict).toBe('new')
  })
  const ask = (facts: BibleFact[], answer: Record<string, unknown>) => {
    const story = novel()
    const [batch] = batchesOf(targetsOf(facts, story), story, 50_000)
    return proposalsIn(batch, JSON.stringify({ t: 'T1', c: 0.9, ...answer }), story)[0]
  }
  const orla = (field: string, text: string) => ({ kind: 'person', name: 'Orla', field, text, s: 'S1' })
  it('lists each trait once', () => {
    const facts = read(orla('trait', 'careful, logical'), orla('trait', 'stubborn'), orla('trait', 'careful and stubborn'))
    expect(ask(facts, { verdict: 'new', fields: { traits: ['careful'] } }).after.traits).toEqual(['careful', 'logical', 'stubborn'])
  })
  it('never lets a name be swapped or lost without asking', () => {
    const story = novel()
    const mara = story.entities.find(e => e.name === 'Mara Voss')!
    const at = story.entities.find(e => e !== mara)!
    mara.role = `Keeper of ${at.name}`
    const facts = read({ kind: 'person', name: 'Mara Voss', field: 'role', text: 'She is keeper of Kindred Hours', s: 'S1' })
    const [batch] = batchesOf(targetsOf(facts, story), story, 50_000)
    expect(batch.context).toContain('new names: Kindred Hours')
    const with_ = (answer: Record<string, unknown>) => proposalsIn(batch, JSON.stringify({ t: 'T1', c: 0.9, ...answer }), story)[0]
    const swapped = with_({ verdict: 'updated', fields: { role: 'Keeper of Kindred Hours' } })
    expect(swapped).toMatchObject({ verdict: 'conflict', conflicts: [{ field: 'role', keep: `Keeper of ${at.name}`, use: 'Keeper of Kindred Hours' }] })
    expect(swapped.after.role).toBeUndefined()
    const lost = with_({ verdict: 'same' })
    expect(lost.verdict).toBe('unsure')
    expect(lost.ask).toContain('Kindred Hours')
    expect(lost.after.role).toContain('Kindred Hours')
  })
  it('doesn’t ask who somebody is when the document introduces them', () => {
    const story = novel()
    const facts = read({ kind: 'person', name: 'Noori', field: 'summary', text: 'Noori is a village girl.', s: 'S1' }, { kind: 'decision', text: 'Give Noori her own voice in Kindred Hours.', s: 'S1' })
    const said = batchesOf(targetsOf(facts, story), story, 50_000).map(b => b.context).join()
    expect(said.match(/new names: .*/g)).toEqual(['new names: Kindred Hours'])
  })
  it('keeps labels out of the text', () => {
    const p = ask(read(orla('summary', 'A sailor.')), { verdict: 'new', fields: { summary: 'Orla is a sailor, as seen in [c1s2]. She sings (E4).' } })
    expect(p.after.summary).toBe('Orla is a sailor. She sings.')
  })
  it('shows what the document says when it can’t tell, and asks nothing on top of a contradiction', () => {
    const facts = read(orla('summary', 'Orla never sailed.'))
    expect(ask(facts, { verdict: 'unsure' })).toMatchObject({ verdict: 'unsure', after: { summary: 'Orla never sailed.' }, ask: expect.any(String) })
    const clash = ask(facts, { verdict: 'conflict', ask: 'Really?', conflicts: [{ field: 'summary', existing: 'She sails.', imported: 'She never sailed.' }] })
    expect(clash.conflicts).toHaveLength(1)
    expect(clash.ask).toBeUndefined()
  })
})
