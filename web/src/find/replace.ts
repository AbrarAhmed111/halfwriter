import type { Node } from '@tiptap/pm/model'
import { Transform } from '@tiptap/pm/transform'
import { library } from '@/store/librarySlice'
import type created from '@/store/store'
import { clip } from '@/utils/cowriter'
import type { Project, Scene } from '@/utils/types'
import { docHtml, linesOf, putWords, readDoc, type Hit } from './doc'
import { finder, type Find } from './match'
import { pageOf } from './page'
import { renameBack, renames, type Rename } from './rename'
import { takeBack, type Swap } from './undo'

type Store = typeof created

/** Words that were replaced, with all it takes to put the old ones back. */
export interface Done {
  project: string
  find: string
  words: string
  count: number
  scenes: ({ id: string; was: string; now: string } & Swap)[]
  /** Entries that could take the new name. Nothing happens to them until the writer says so. */
  offers: Rename[]
  renamed: Rename[]
}

const scenesIn = (project?: Project): Scene[] =>
  project?.parts.flatMap(p => p.chapters).flatMap(c => c.scenes) ?? []

const byScene = (hits: Hit[]) => {
  const groups = new Map<string, Hit[]>()
  for (const hit of hits) {
    const group = groups.get(hit.scene)
    if (group) group.push(hit)
    else groups.set(hit.scene, [hit])
  }
  return groups
}

/**
 * Replaces exactly these matches, in as many scenes as they are in, all at once. A match whose
 * line was edited since it was found is left out. Null when nothing was left to replace.
 */
export function replaceHits(
  store: Store,
  project: string,
  find: Find,
  hits: Hit[],
  words: string,
  /** Opens a scene. The search has most of them open already, and reading them is the slow part. */
  docOf: (scene: Scene) => Node = scene => readDoc(scene.html),
): Done | null {
  const match = finder(find)
  if (!match) return null
  pageOf()?.flush()
  const story = store.getState().library.projects[project]
  const all = new Map(scenesIn(story).map(s => [s.id, s]))
  const scenes: Done['scenes'] = []

  for (const [id, group] of byScene(hits)) {
    const scene = all.get(id)
    if (!scene) continue
    const page = pageOf(id)
    const before = page?.editor.state.doc ?? docOf(scene)
    const wanted = new Map<string, Set<number>>()
    for (const { line, from } of group) wanted.set(line.key, (wanted.get(line.key) ?? new Set()).add(from))
    const found = linesOf(before).flatMap(line => {
      const places = wanted.get(line.key)
      if (!places) return []
      return match(line.text).filter(s => places.has(s.from)).map(s => ({ ...s, scene: id, line }))
    })
    if (!found.length) continue
    const after = putWords(new Transform(before), found, words).doc
    scenes.push({ id, was: scene.html, now: docHtml(after), before, after, hits: found, words })
  }
  if (!scenes.length) return null

  const label = words
    ? `Before “${clip(find.text, 30)}” became “${clip(words, 30)}”`
    : `Before taking out “${clip(find.text, 30)}”`
  for (const { id, was } of scenes)
    store.dispatch(library.snapshotTaken({ project, scene: id, by: 'you', label, html: was }))
  for (const { id, hits: found } of scenes) {
    const page = pageOf(id)
    if (page) page.editor.view.dispatch(putWords(page.editor.state.tr, found, words) as typeof page.editor.state.tr)
  }
  store.dispatch(library.scenesWritten({ project, scenes: scenes.map(s => ({ id: s.id, html: s.now })) }))
  // The store has it already. This tells the editor so.
  pageOf()?.flush()

  const replaced = scenes.flatMap(s => s.hits)
  return {
    project,
    find: find.text,
    words,
    count: replaced.length,
    scenes,
    offers: renames(story.entities, replaced, words),
    renamed: [],
  }
}

/** Puts back every word that was replaced and keeps what was typed since. Returns how many places had changed too much. */
export function undoReplace(store: Store, { project, scenes, renamed }: Done): number {
  pageOf()?.flush()
  const story = store.getState().library.projects[project]
  if (!story) return 0
  const all = new Map(scenesIn(story).map(s => [s.id, s]))
  let left = 0
  const written: { id: string; html: string }[] = []
  for (const swap of scenes) {
    const scene = all.get(swap.id)
    if (!scene) continue
    const page = pageOf(swap.id)
    if (page) {
      const { tr } = page.editor.state
      left += takeBack(tr, swap)
      if (tr.docChanged) page.editor.view.dispatch(tr)
      written.push({ id: swap.id, html: page.editor.getHTML() })
    } else if (scene.html === swap.now) written.push({ id: swap.id, html: swap.was })
    else {
      const tr = new Transform(readDoc(scene.html))
      left += takeBack(tr, swap)
      if (tr.docChanged) written.push({ id: swap.id, html: docHtml(tr.doc) })
    }
  }
  if (written.length) store.dispatch(library.scenesWritten({ project, scenes: written }))
  pageOf()?.flush()
  for (const rename of renamed) {
    const was = story.entities.find(e => e.id === rename.was.id)
    if (was) putEntry(store, project, was, renameBack(was, rename))
  }
  return left
}

type Entry = Rename['was']
// As records, because that also looks up again where the new name appears.
const putEntry = (store: Store, project: string, was: Entry, now: Entry) =>
  store.dispatch(library.recordsPut({ project, puts: [{ list: 'entities', id: was.id, was, now }] }))

/** Gives an entry its new name. Only when the writer asked for it. */
export function acceptRename(store: Store, done: Done, offer: Rename): Done {
  const was = store.getState().library.projects[done.project]?.entities.find(e => e.id === offer.was.id)
  const offers = done.offers.filter(o => o !== offer)
  if (!was) return { ...done, offers }
  const now = { ...was, name: offer.now.name, aliases: [...new Set([...offer.now.aliases, ...was.aliases])].filter(a => a !== offer.now.name) }
  putEntry(store, done.project, was, now)
  return { ...done, offers, renamed: [...done.renamed, { was, now }] }
}
