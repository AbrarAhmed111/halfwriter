import { describe, expect, it } from '@jest/globals'
import { emptyProject } from '@/data'
import { createSync, type Cloud, type Shelf } from '../sync'
import type { Project } from '@/utils/types'

/** An account that follows the same rule as the database: save only over what you last saw. */
function account() {
  const rows = new Map<string, { rev: string; story: string }>()
  const net = { down: false, loseReply: false, refuse: '' }
  const cloud = (): Cloud => {
    const reach = async () => {
      await null
      if (net.down) throw new Error('offline')
    }
    return {
      async list() {
        await reach()
        return [...rows].map(([id, { rev }]) => ({ id, rev }))
      },
      async read(ids) {
        await reach()
        return ids.flatMap(id => {
          const row = rows.get(id)
          return row ? [{ id, rev: row.rev, story: JSON.parse(row.story) as Project }] : []
        })
      },
      async write(story, rev, was) {
        await reach()
        if (net.refuse === story.id) throw new Error('refused')
        if (rows.get(story.id)?.rev !== was) return false
        rows.set(story.id, { rev, story: JSON.stringify(story) })
        if (net.loseReply) {
          net.loseReply = false
          throw new Error('reply lost')
        }
        return true
      },
      async remove(id, was) {
        await reach()
        if (rows.get(id)?.rev === was) rows.delete(id)
      },
    }
  }
  const titles = () => [...rows.values()].map(r => (JSON.parse(r.story) as Project).title).sort()
  return { rows, net, cloud, titles }
}

function device(home: ReturnType<typeof account>, shelf?: Shelf) {
  let stories: Record<string, Project> = { ...shelf?.projects }
  const seen = { errors: 0, clashes: [] as string[], busy: false }
  const sync = createSync({
    cloud: home.cloud(),
    shelf,
    stories: () => stories,
    receive: ({ put, drop }) => {
      stories = { ...stories, ...Object.fromEntries(put.map(p => [p.id, p])) }
      drop.forEach(id => delete stories[id])
    },
    busy: () => seen.busy,
    keep: () => {},
    done: error => {
      if (error) seen.errors++
      // Tests drive every round themselves.
      queueMicrotask(() => {})
    },
    clashed: t => seen.clashes.push(...t),
  })
  return {
    sync,
    seen,
    get stories() {
      return stories
    },
    titles: () => Object.values(stories).map(s => s.title).sort(),
    text: (id: string) => stories[id]?.parts[0].chapters[0].scenes[0].html,
    add: (id: string, title = id) => (stories = { ...stories, [id]: emptyProject(id, title, 'Fantasy', 1) }),
    write(id: string, html: string) {
      const story = structuredClone(stories[id])
      story.parts[0].chapters[0].scenes[0].html = html
      stories = { ...stories, [id]: story }
    },
    edit: (id: string, change: Partial<Project>) =>
      (stories = { ...stories, [id]: { ...stories[id], ...change } }),
    drop(id: string) {
      const { [id]: gone, ...rest } = stories
      stories = rest
      return gone
    },
    put: (story: Project) => (stories = { ...stories, [story.id]: story }),
    /** Closes the tab and opens it again from what the browser kept. */
    reopen() {
      const kept = JSON.parse(JSON.stringify(sync.shelf())) as Shelf
      sync.stop()
      return device(home, kept)
    },
  }
}

const pair = async () => {
  const home = account()
  const laptop = device(home)
  laptop.add('tale')
  laptop.write('tale', 'first')
  await laptop.sync.now()
  const phone = device(home)
  await phone.sync.now()
  return { home, laptop, phone }
}

describe('stories in an account', () => {
  it('reach another device and follow edits', async () => {
    const { laptop, phone } = await pair()
    expect(phone.text('tale')).toBe('first')
    phone.write('tale', 'second')
    await phone.sync.now()
    await laptop.sync.now()
    expect(laptop.text('tale')).toBe('second')
    expect(laptop.sync.unsaved()).toBe(false)
    expect(laptop.seen.clashes).toEqual([])
  })

  it('keeps both versions when two devices changed one story', async () => {
    const { home, laptop, phone } = await pair()
    laptop.write('tale', 'laptop')
    phone.write('tale', 'phone')
    await laptop.sync.now()
    await phone.sync.now()
    await laptop.sync.now()
    for (const d of [laptop, phone]) {
      expect(d.titles()).toEqual(['tale', 'tale (from another device)'])
      expect([d.text('tale'), d.text('tale-2')]).toEqual(['phone', 'laptop'])
    }
    expect(home.rows.size).toBe(2)
    expect(phone.seen.clashes).toEqual(['tale'])
    expect(laptop.seen.clashes).toEqual([])
  })

  it('never saves over the other version before its copy is safe', async () => {
    const { home, laptop, phone } = await pair()
    laptop.write('tale', 'laptop')
    await laptop.sync.now()
    phone.write('tale', 'phone')
    home.net.refuse = 'tale-2'
    await phone.sync.now()
    expect(home.rows.get('tale')!.story).toContain('laptop')
    home.net.refuse = ''
    await phone.sync.now()
    expect(home.titles()).toEqual(['tale', 'tale (from another device)'])
  })

  it('does not count opening another scene as a change worth a copy', async () => {
    const { laptop, phone } = await pair()
    phone.write('tale', 'second')
    await phone.sync.now()
    laptop.edit('tale', { current: 'elsewhere' })
    await laptop.sync.now()
    expect(laptop.titles()).toEqual(['tale'])
    expect(laptop.text('tale')).toBe('second')
  })

  it('waits for typing that is still on the page', async () => {
    const { laptop, phone } = await pair()
    phone.write('tale', 'phone')
    await phone.sync.now()
    laptop.seen.busy = true
    const going = laptop.sync.now()
    await new Promise(r => setTimeout(r, 30))
    expect(laptop.text('tale')).toBe('first')
    laptop.write('tale', 'laptop')
    laptop.seen.busy = false
    await going
    expect([laptop.text('tale'), laptop.text('tale-2')]).toEqual(['laptop', 'phone'])
  })
})

describe('deleting', () => {
  it('reaches other devices, and undo brings the story back', async () => {
    const { home, laptop, phone } = await pair()
    const gone = laptop.drop('tale')
    await laptop.sync.now()
    expect(home.rows.size).toBe(0)
    await phone.sync.now()
    expect(phone.titles()).toEqual([])
    laptop.put(gone)
    await laptop.sync.now()
    await phone.sync.now()
    expect(phone.text('tale')).toBe('first')
  })

  it('loses to writing the deleting device never saw', async () => {
    const { laptop, phone } = await pair()
    phone.write('tale', 'second')
    await phone.sync.now()
    laptop.drop('tale')
    await laptop.sync.now()
    expect(laptop.text('tale')).toBe('second')
  })

  it('loses to edits not yet sent from another device', async () => {
    const { home, laptop, phone } = await pair()
    phone.write('tale', 'second')
    laptop.drop('tale')
    await laptop.sync.now()
    await phone.sync.now()
    expect(phone.text('tale')).toBe('second')
    expect(home.titles()).toEqual(['tale'])
  })

  it('does not confuse a new story with a deleted one of the same name', async () => {
    const { laptop, phone } = await pair()
    laptop.drop('tale')
    await laptop.sync.now()
    laptop.add('tale')
    laptop.write('tale', 'brand new')
    await laptop.sync.now()
    await phone.sync.now()
    expect(phone.text('tale')).toBe('brand new')
  })
})

describe('a bad connection', () => {
  it('keeps offline writing through a closed tab', async () => {
    const { home, laptop } = await pair()
    home.net.down = true
    laptop.write('tale', 'on the train')
    laptop.add('new')
    await laptop.sync.now()
    expect(laptop.seen.errors).toBe(1)
    const later = laptop.reopen()
    expect(later.sync.unsaved()).toBe(true)
    home.net.down = false
    await later.sync.now()
    expect(home.titles()).toEqual(['new', 'tale'])
    expect(home.rows.get('tale')!.story).toContain('on the train')
  })

  it('recognises its own save when the reply is lost', async () => {
    const { home, laptop } = await pair()
    laptop.write('tale', 'second')
    home.net.loseReply = true
    await laptop.sync.now()
    laptop.write('tale', 'third')
    const later = laptop.reopen()
    await later.sync.now()
    expect(home.titles()).toEqual(['tale'])
    expect(home.rows.get('tale')!.story).toContain('third')
    expect(later.seen.clashes).toEqual([])
  })

  it('lets other stories through when one is refused', async () => {
    const { home, laptop } = await pair()
    laptop.add('other')
    await laptop.sync.now()
    laptop.write('tale', 'x')
    laptop.write('other', 'saved anyway')
    home.net.refuse = 'tale'
    await laptop.sync.now()
    expect(home.rows.get('other')!.story).toContain('saved anyway')
    expect(await laptop.sync.finish()).toBe(false)
    home.net.refuse = ''
    expect(await laptop.sync.finish()).toBe(true)
  })
})
