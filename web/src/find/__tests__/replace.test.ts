/** @jest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { renderHook } from '@testing-library/react'
import { Editor } from '@tiptap/core'
import type { Editor as PageEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { emptyProject } from '@/data'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import type { Entity, Scene } from '@/utils/types'
import { linesOf, type Hit } from '../doc'
import { finder, type Find } from '../match'
import { pageOf, useOpenPage } from '../page'
import { acceptRename, replaceHits, undoReplace } from '../replace'
import { createSearch } from '../search'
import { align, follow } from '../undo'

// jsdom has none.
globalThis.MessageChannel ??= class {
  port1 = { onmessage: () => {}, close() {} }
  port2 = { postMessage: () => void setTimeout(() => this.port1.onmessage()) }
} as unknown as typeof MessageChannel

const scene = (id: string, html: string): Scene => ({
  id, html, title: id, words: 0, place: '', who: [], when: '', status: 'drafting',
})
const mara: Entity = { id: 'mara', kind: 'character', name: 'Mara Voss', aliases: ['Mara'], role: '', summary: '', traits: [], appears: [1] }

const story = (...htmls: string[]) => {
  const project = emptyProject('book', 'Book', '')
  project.parts[0].chapters = htmls.map((html, i) => ({ id: `c${i}`, title: '', summary: '', goal: 0, scenes: [scene(`s${i}`, html)] }))
  project.entities = [mara]
  store.dispatch(library.projectPut(project))
}
const now = () => store.getState().library.projects.book
const scenes = () => now().parts.flatMap(p => p.chapters).flatMap(c => c.scenes)
const html = (i = 0) => scenes()[i].html

const find = (text: string, options: Partial<Find> = {}): Find => ({ text, caps: false, whole: false, ...options })
const search = (what: Find) => createSearch().search(scenes(), finder(what)!, new AbortController().signal) as Promise<Hit[]>
const swap = async (from: string, to: string, options: Partial<Find> = {}, keep = (_: Hit, i: number) => i >= 0) => {
  const what = find(from, options)
  return replaceHits(store, 'book', what, (await search(what)).filter(keep), to)!
}
/** Something else the writer does to a scene that isn’t open. */
const write = (html: string, i = 0) => store.dispatch(library.sceneWritten({ project: 'book', scene: `s${i}`, html }))

let close = () => {}
/** Opens a scene the way the page does, with typing that waits to be saved. */
const openScene = (i = 0) => {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit.configure({ link: false, codeBlock: false, code: false })],
    content: html(i),
  })
  let typed = false
  editor.on('update', () => (typed = true))
  const { unmount } = renderHook(() =>
    useOpenPage(editor as unknown as PageEditor, `s${i}`, () => {
      if (!typed) return
      typed = false
      write(editor.getHTML(), i)
    }),
  )
  close = () => {
    unmount()
    editor.destroy()
    close = () => {}
  }
  return editor
}

beforeEach(() => story('<p>Mara ran.</p>'))
afterEach(() => close())

describe('replacing', () => {
  it('keeps the formatting around and on the words', async () => {
    story('<h2>Mara</h2><p>One <em>Mara</em> &amp; <strong>two <em>Mara</em></strong><br>Mara</p><ul><li><p>Mara</p></li></ul>')
    const done = await swap('Mara', 'Nell <3')
    expect(done.count).toBe(5)
    expect(html()).toBe(
      '<h2>Nell &lt;3</h2><p>One <em>Nell &lt;3</em> &amp; <strong>two <em>Nell &lt;3</em></strong><br>Nell &lt;3</p><ul><li><p>Nell &lt;3</p></li></ul>',
    )
  })

  it('finds words across formatting and gives the new ones that of the first letter', async () => {
    story('<p>A <em>Ma</em>ra b, <strong>M</strong><em>ar</em>a, M<strong>ara</strong>.</p>')
    const was = html()
    const done = await swap('mara', 'Nell')
    expect(html()).toBe('<p>A <em>Nell</em> b, <strong>Nell</strong>, Nell.</p>')
    undoReplace(store, done)
    expect(html()).toBe(was)
  })

  it('never joins words from two paragraphs', async () => {
    story('<p>Mar</p><p>a</p>')
    expect(await search(find('mara'))).toEqual([])
  })

  it('leaves tags and entities alone', async () => {
    story('<p><strong>strong</strong> amp &amp; p</p>')
    await swap('strong', 'weak')
    await swap('amp', 'lamp')
    await swap('p', 'q', { whole: true })
    expect(html()).toBe('<p><strong>weak</strong> lamp &amp; q</p>')
  })

  it('replaces only what was left in', async () => {
    story('<p>No.</p><p>No.</p><p>No, no.</p>')
    await swap('no', 'Yes', {}, (_, i) => i !== 1 && i !== 2)
    expect(html()).toBe('<p>Yes.</p><p>No.</p><p>No, Yes.</p>')
  })

  it('can take words out', async () => {
    story('<p>She was very very tired.</p><p>very </p>')
    const was = html()
    const done = await swap('very ', '')
    expect(html()).toBe('<p>She was tired.</p><p></p>')
    undoReplace(store, done)
    expect(html()).toBe(was)
  })

  it('files a version of each scene that changes, and of no other', async () => {
    story('<p>Mara</p>', '<p>Nobody</p>', '<p>Mara</p>')
    await swap('Mara', 'Nell')
    expect(now().snapshots.map(s => [s.scene, s.html]).sort()).toEqual([['s0', '<p>Mara</p>'], ['s2', '<p>Mara</p>']])
    expect(scenes().map(s => s.html)).toEqual(['<p>Nell</p>', '<p>Nobody</p>', '<p>Nell</p>'])
  })

  it('changes all scenes in one step', async () => {
    story('<p>Mara</p>', '<p>Mara</p>')
    const seen = new Set<string>()
    const stop = store.subscribe(() => seen.add(scenes().map(s => s.html).join()))
    await swap('Mara', 'Nell')
    stop()
    expect([...seen]).toEqual(['<p>Mara</p>,<p>Mara</p>', '<p>Nell</p>,<p>Nell</p>'])
  })

  it('leaves a line alone that was edited since the search', async () => {
    story('<p>Mara one</p><p>Mara two</p>')
    const hits = await search(find('Mara'))
    write('<p>So Mara one</p><p>Mara two</p>')
    expect(replaceHits(store, 'book', find('Mara'), hits, 'Nell')!.count).toBe(1)
    expect(html()).toBe('<p>So Mara one</p><p>Nell two</p>')
  })
})

describe('undo', () => {
  it('keeps what was typed since', async () => {
    story('<p>Mara ran.</p><p>So did <em>Ma</em>ra.</p>', '<p>Mara slept.</p>')
    const done = await swap('Mara', 'Nell')
    write('<p>New.</p><p>Then Nell quickly ran.</p><p>So did <em>Nell</em>. Nell smiled.</p><p>End.</p>')
    expect(undoReplace(store, done)).toBe(0)
    expect(html()).toBe('<p>New.</p><p>Then Mara quickly ran.</p><p>So did <em>Ma</em>ra. Nell smiled.</p><p>End.</p>')
    expect(html(1)).toBe('<p>Mara slept.</p>')
  })

  it('leaves a place alone that was changed since, and says so', async () => {
    story('<p>Mara ran. Mara fell. Mara slept.</p>')
    const done = await swap('Mara', 'Nell')
    write('<p>Nelly ran. Nell fell. <strong>Nell</strong> slept.</p>')
    expect(undoReplace(store, done)).toBe(2)
    expect(html()).toBe('<p>Nelly ran. Mara fell. <strong>Nell</strong> slept.</p>')
  })

  it('does not mistake a newly typed name for a replaced one', async () => {
    const done = await swap('Mara', 'Nell')
    write('<p>Nell and Nell ran.</p>')
    expect(undoReplace(store, done)).toBe(1)
    expect(html()).toBe('<p>Nell and Nell ran.</p>')
  })

  it('puts back words that were taken out, after more typing', async () => {
    story('<p>A very big, very old house.</p>')
    const done = await swap('very ', '')
    write('<p>A big, old house. Really.</p>')
    expect(undoReplace(store, done)).toBe(0)
    expect(html()).toBe('<p>A very big, very old house. Really.</p>')
  })

  it('follows part of a word', async () => {
    story('<p>unhappy and unkind</p>')
    const done = await swap('un', 'in')
    write('<p>Both inhappy and inkind</p>')
    expect(undoReplace(store, done)).toBe(0)
    expect(html()).toBe('<p>Both unhappy and unkind</p>')
  })

  it('survives a scene or a story that is gone', async () => {
    const done = await swap('Mara', 'Nell')
    story()
    expect(undoReplace(store, done)).toBe(0)
    store.dispatch(library.projectRemoved('book'))
    expect(undoReplace(store, done)).toBe(0)
  })

  // Random edits, compared with the plainest thing that could be true: untouched text comes back.
  it('lines up any two texts without crossing over', () => {
    let seed = 7
    const roll = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let run = 0; run < 400; run++) {
      const a = Array.from({ length: roll(14) }, () => 'abcd'[roll(4)])
      const b = Array.from({ length: roll(14) }, () => 'abcd'[roll(4)])
      const to = [...align(a, b)]
      const kept = to.filter(i => i >= 0)
      expect(kept).toEqual([...new Set(kept)].sort((x, y) => x - y))
      to.forEach((j, i) => j >= 0 && expect(b[j]).toBe(a[i]))
      const best = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0))
      for (let i = a.length - 1; i >= 0; i--)
        for (let j = b.length - 1; j >= 0; j--)
          best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
      expect(kept).toHaveLength(best[0][0])
    }
  })

  it('follows a place to the end of its line', () => {
    const line = (text: string) => ({ at: 1, text, key: text })
    const was = [line('She left ')]
    const [spot] = follow([{ line: was[0], from: 9, to: 9 }], was, [line('Then She left ')])
    expect(spot).toMatchObject({ from: 14, to: 14 })
  })
})

describe('the scene in the editor', () => {
  it('never loses typing that was not saved yet', async () => {
    const editor = openScene()
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' Mara hid.')
    expect(html()).toBe('<p>Mara ran.</p>')
    const done = await swap('Mara', 'Nell')
    expect(done.count).toBe(2)
    expect(editor.getHTML()).toBe('<p>Nell ran. Nell hid.</p>')
    expect(html()).toBe(editor.getHTML())
    expect(now().snapshots[0].html).toBe('<p>Mara ran. Mara hid.</p>')
  })

  it('keeps typing that came between the search and the click', async () => {
    const editor = openScene()
    const hits = await search(find('Mara'))
    editor.commands.insertContentAt(editor.state.doc.content.size, '<p>Late.</p>')
    replaceHits(store, 'book', find('Mara'), hits, 'Nell')
    expect(html()).toBe('<p>Nell ran.</p><p>Late.</p>')
    expect(editor.getHTML()).toBe(html())
  })

  it('undoes around unsaved typing and keeps the caret where it was', async () => {
    const editor = openScene()
    const done = await swap('Mara', 'Nell')
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' Fast')
    editor.commands.setTextSelection(editor.state.doc.content.size - 3)
    const after = () => editor.state.doc.textBetween(editor.state.selection.from, editor.state.doc.content.size)
    const rest = after()
    expect(undoReplace(store, done)).toBe(0)
    expect(editor.getHTML()).toBe('<p>Mara ran. Fast</p>')
    expect(html()).toBe(editor.getHTML())
    expect(after()).toBe(rest)
  })

  it('undoes after the scene was closed, and after it was opened again', async () => {
    openScene()
    const done = await swap('Mara', 'Nell')
    close()
    expect(pageOf()).toBeNull()
    const editor = openScene()
    undoReplace(store, done)
    expect(editor.getHTML()).toBe('<p>Mara ran.</p>')
    expect(html()).toBe('<p>Mara ran.</p>')
  })
})

describe('names', () => {
  it('offers the entry the new name and does nothing without a yes', async () => {
    const done = await swap('Mara', 'Nell')
    expect(done.offers).toHaveLength(1)
    expect(done.offers[0].now).toMatchObject({ name: 'Nell Voss', aliases: ['Nell', 'Mara Voss', 'Mara'] })
    expect(now().entities).toEqual([mara])
  })

  it('renames on a yes, and undo takes that back too', async () => {
    let done = await swap('Mara', 'Nell')
    done = acceptRename(store, done, done.offers[0])
    expect(now().entities[0]).toMatchObject({ name: 'Nell Voss', aliases: ['Nell', 'Mara Voss', 'Mara'] })
    store.dispatch(library.entityPut({ project: 'book', entity: { ...now().entities[0], role: 'Thief' } }))
    undoReplace(store, done)
    expect(now().entities[0]).toMatchObject({ name: 'Mara Voss', aliases: ['Mara'], role: 'Thief' })
  })

  it('offers nothing for a word that only looks like a name, or a new word that is none', async () => {
    story('<p>I mara it.</p>')
    expect((await swap('mara', 'Nell')).offers).toEqual([])
    story('<p>Mara ran.</p>')
    expect((await swap('Mara', 'she')).offers).toEqual([])
    story('<p>Mara ran.</p>')
    expect((await swap('ran', 'Nell')).offers).toEqual([])
  })
})

describe('a long book', () => {
  it('is searched without holding up the page', async () => {
    const line = `<p>${'Mara walked <em>slowly</em> to the old harbour and said nothing. '.repeat(6)}</p>`
    // 100 chapters of 1,200 words.
    story(...Array(100).fill(line.repeat(20)))
    let beats = 0
    const beat = setInterval(() => beats++, 0)
    const hits = await search(find('mara', { whole: true }))
    clearInterval(beat)
    expect(hits).toHaveLength(12_000)
    // Something else got its turn again and again, not only at the end.
    expect(beats).toBeGreaterThan(20)
  }, 30_000)

  it('stops when something else is typed', async () => {
    story(...Array(60).fill('<p>Mara walked.</p>'.repeat(200)))
    const run = new AbortController()
    const searching = createSearch().search(scenes(), finder(find('mara'))!, run.signal)
    run.abort()
    expect(await searching).toBeNull()
  })

  it('reads lines the way the editor counts them', () => {
    const editor = openScene()
    const [line] = linesOf(editor.state.doc)
    expect(editor.state.doc.textBetween(line.at, line.at + line.text.length)).toBe('Mara ran.')
  })
})
