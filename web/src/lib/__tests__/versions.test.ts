import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { emptyProject } from '@/data'
import { createSync, type Shelf } from '@/store/sync'
import type { Project, Snapshot } from '@/utils/types'
import type { Stored } from '../versions'

type Row = Record<string, unknown> & { id: string }

/** A stand-in for the database, which keeps to the same keys and drops versions with their story. */
const db = {
  stories: [] as Row[],
  story_versions: [] as Row[],
  asked: [] as { table: string; what: string; rows: Row[] }[],
  fail: '' as string,
}
const mockFrom = (table: 'stories' | 'story_versions') => {
  const tests: ((r: Row) => boolean)[] = []
  let what = 'select'
  let columns = ''
  let given: Row[] = []
  let most = Infinity
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))
  const answer = () => {
    if (db.fail === `${table} ${what}`) {
      db.fail = ''
      return { data: null, error: { code: 'down' } }
    }
    const hit = db[table].filter(r => tests.every(t => t(r)))
    if (what === 'insert' || what === 'upsert') {
      for (const row of given) {
        if (table === 'story_versions' && !db.stories.some(s => s.id === row.story_id)) return { data: null, error: { code: '23503' } }
        const taken = db[table].some(r => r.id === row.id && r.story_id === row.story_id)
        if (taken && what === 'insert') return { data: null, error: { code: '23505' } }
        if (!taken) db[table].push(copy(row))
      }
      db.asked.push({ table, what, rows: given })
      return { data: null, error: null }
    }
    if (what === 'update') hit.forEach(r => Object.assign(r, copy(given[0])))
    if (what === 'delete') {
      db.stories = db.stories.filter(r => !hit.includes(r))
      db.story_versions = db.story_versions.filter(v => db.stories.some(s => s.id === v.story_id))
    }
    const rows = what === 'select' ? [...hit].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, most) : hit
    db.asked.push({ table, what: columns.includes('version') ? 'versions' : what, rows: what === 'update' ? given : rows })
    return { data: copy(rows), error: null }
  }
  const work = (name: string) => (rows: Row | Row[]) => ((what = name), (given = [rows].flat()), query)
  const query = {
    select: (c: string) => ((columns = c), query),
    insert: work('insert'), upsert: work('upsert'), update: work('update'),
    delete: () => ((what = 'delete'), query),
    eq: (k: string, v: unknown) => (tests.push(r => r[k] === v), query),
    match: (all: object) => (Object.entries(all).forEach(([k, v]) => tests.push(r => r[k] === v)), query),
    in: (k: string, list: unknown[]) => (tests.push(r => list.includes(r[k])), query),
    gt: (k: string, v: string) => (tests.push(r => (r[k] as string) > v), query),
    order: () => query,
    limit: (n: number) => ((most = n), query),
    abortSignal: async () => answer(),
  }
  return query
}
jest.mock('../supabaseClient', () => ({ supabase: { from: (t: 'stories') => mockFrom(t) } }))
const { cloudFor } = jest.requireActual<typeof import('../cloud')>('../cloud')

const version = (id: string, html = `<p>${id}</p>`): Snapshot => ({ id, scene: 's', at: 1, label: 'Before', by: 'you', html })
const story = (snapshots: Snapshot[] = [], more: object = {}): Project => ({ ...emptyProject('tide', 'Tide', 'Mystery'), snapshots, ...more })
const ids = (p?: Project) => p?.snapshots.map(s => s.id)
const row = () => db.stories[0].story as Stored
const sentUp = () => db.asked.filter(a => a.table === 'story_versions' && a.what === 'upsert').flatMap(a => a.rows.map(r => r.id))

function device(shelf?: Shelf) {
  let stories: Record<string, Project> = { ...shelf?.projects }
  const clashes: string[] = []
  const errors: unknown[] = []
  const sync = createSync({
    cloud: cloudFor('w', id => stories[id]?.snapshots),
    shelf,
    stories: () => stories,
    receive: ({ put, drop }) => {
      stories = { ...stories, ...Object.fromEntries(put.map(p => [p.id, p])) }
      drop.forEach(id => delete stories[id])
    },
    busy: () => false, keep: () => {},
    done: e => void (e && errors.push(e)),
    clashed: t => void clashes.push(...t),
  })
  return { sync, clashes, errors, get: (id = 'tide') => stories[id], all: () => Object.keys(stories), put: (p: Project) => void (stories = { ...stories, [p.id]: p }), drop: (id: string) => { stories = { ...stories }; delete stories[id] } }
}

beforeEach(() => {
  Object.assign(db, { stories: [], story_versions: [], asked: [], fail: '' })
})

describe('versions in a table of their own', () => {
  it('move out of a story from before the table at its next save, and come back the same', async () => {
    const old = story([version('c'), version('a'), version('b')])
    db.stories.push({ user_id: 'w', id: 'tide', rev: 'r1', story: JSON.parse(JSON.stringify(old)) })
    const one = device()
    await one.sync.now()
    expect(one.get()).toEqual(old)
    one.put({ ...one.get(), title: 'High tide' })
    await one.sync.now()
    expect(row()).toMatchObject({ title: 'High tide', snapshots: [], versions: ['c', 'a', 'b'] })
    expect(db.story_versions).toHaveLength(3)

    const two = device()
    await two.sync.now()
    expect(two.get()).toEqual({ ...old, title: 'High tide' })
    expect(two.get()).not.toHaveProperty('versions')
    expect([one.clashes, two.clashes]).toEqual([[], []])
    expect(two.sync.unsaved()).toBe(false)
  })

  it('are sent once, and asked for only where they are missing', async () => {
    const one = device()
    one.put(story([version('a')]))
    await one.sync.now()
    // A new story arrives whole, so nobody can see it without its versions.
    expect(ids(row())).toEqual(['a'])
    one.put({ ...one.get(), snapshots: [version('b'), ...one.get().snapshots] })
    await one.sync.now()
    const two = device()
    await two.sync.now()
    db.asked = []
    one.put({ ...one.get(), snapshots: [version('c'), ...one.get().snapshots] })
    await one.sync.now()
    expect(sentUp()).toEqual(['c'])
    await two.sync.now()
    expect(ids(two.get())).toEqual(['c', 'b', 'a'])
    expect(db.asked.filter(a => a.what === 'versions').flatMap(a => a.rows.map(r => r.id))).toEqual(['c'])
  })

  it('are never listed before they are stored, and nothing is lost when sending breaks off', async () => {
    const one = device()
    one.put(story())
    await one.sync.now()
    one.put({ ...one.get(), snapshots: Array.from({ length: 250 }, (_, i) => version(`v${i}`)) })
    db.fail = 'story_versions upsert'
    await one.sync.now()
    expect(one.errors).toHaveLength(1)
    expect(row().versions).toBeUndefined()
    expect(one.sync.unsaved()).toBe(true)
    db.fail = 'stories update'
    await one.sync.now()
    expect(row().versions).toBeUndefined()
    await one.sync.now()
    expect(row().versions).toHaveLength(250)
    expect(sentUp()).toHaveLength(250)
    const two = device()
    await two.sync.now()
    expect(two.get()).toEqual(one.get())
  })

  it('send big ones a few at a time', async () => {
    const one = device()
    one.put(story())
    await one.sync.now()
    one.put({ ...one.get(), snapshots: ['a', 'b', 'c'].map(id => version(id, 'x'.repeat(600_000))) })
    await one.sync.now()
    expect(db.asked.filter(a => a.what === 'upsert').map(a => a.rows.length)).toEqual([2, 1])
  })

  it('go again with a story that was deleted elsewhere and written here', async () => {
    const one = device()
    one.put(story([version('a')]))
    await one.sync.now()
    one.put({ ...one.get(), title: 'Two' })
    await one.sync.now()
    const two = device()
    await two.sync.now()
    two.drop('tide')
    await two.sync.now()
    expect([db.stories, db.story_versions]).toEqual([[], []])
    one.put({ ...one.get(), title: 'Three' })
    await one.sync.now()
    one.put({ ...one.get(), title: 'Four' })
    await one.sync.now()
    const three = device()
    await three.sync.now()
    expect(three.get()).toMatchObject({ title: 'Four', snapshots: [{ id: 'a' }] })
  })

  it('stay with both when a story was changed in two places', async () => {
    const one = device()
    one.put(story([version('a')]))
    await one.sync.now()
    const two = device()
    await two.sync.now()
    one.put({ ...one.get(), title: 'One', snapshots: [version('b'), version('a')] })
    await one.sync.now()
    two.put({ ...two.get(), title: 'Two', snapshots: [version('c'), version('a')] })
    await two.sync.now()
    expect(two.clashes).toEqual(['Two'])
    const three = device()
    await three.sync.now()
    expect(three.all().map(id => [three.get(id).title, ids(three.get(id))]).sort()).toEqual([
      ['One (from another device)', ['b', 'a']], ['Two', ['c', 'a']],
    ])
  })

  it('survive a tab that still runs the app from before', async () => {
    const one = device()
    one.put(story([version('a')]))
    await one.sync.now()
    one.put({ ...one.get(), title: 'Two' })
    await one.sync.now()
    // It takes the story as it is, writes a version into it, and saves it whole.
    const seen = { ...row(), snapshots: [version('b')] }
    Object.assign(db.stories[0], { rev: 'old', story: JSON.parse(JSON.stringify(seen)) })
    await one.sync.now()
    expect(ids(one.get())).toEqual(['b', 'a'])
    // The same tab, opened again with this app.
    const again = device({ projects: { tide: seen }, revs: { tide: 'old' }, sent: {}, dirty: [] })
    await again.sync.now()
    expect(ids(again.get())).toEqual(['b', 'a'])
    expect(again.clashes).toEqual([])
    // Or with changes that were not sent yet: they are, and the older version stays listed.
    const late = device({ projects: { tide: { ...seen, title: 'Late' } }, revs: { tide: 'old' }, sent: {}, dirty: ['tide'] })
    await late.sync.now()
    expect(row()).toMatchObject({ title: 'Late', snapshots: [], versions: ['b', 'a'] })
  })
})
