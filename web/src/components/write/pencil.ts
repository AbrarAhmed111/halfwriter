import { Extension } from '@tiptap/core'
import { Fragment, Slice, type Node } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { iconNode } from '@/utils/aiIcons'
import { bare, putBack } from '@/edit/format'
import type { Made } from '@/utils/ais'

/**
 * Everything the co-writer shows inside the manuscript is a decoration. The
 * document itself only changes when the author keeps a suggestion.
 */
export interface Ghost {
  pos: number
  text: string
  done: boolean
  ai?: Made
}

export interface Candidate {
  from: number
  to: number
  /** With the tags of edit/format.ts. */
  text: string
  done: boolean
  ai?: Made
}

interface Range {
  from: number
  to: number
}

export interface Known {
  /** Entity id and every name it goes by. */
  names: { id: string; names: string[] }[]
  /** Passages in this scene that don’t match another one. */
  marks: { id: string; text: string }[]
}

export interface PencilState {
  ghost: Ghost | null
  candidate: Candidate | null
  drying: Range | null
  held: Range | null
  known: Known
  facts: Decoration[]
}

export type PencilMeta = Partial<
  Pick<PencilState, 'ghost' | 'candidate' | 'drying' | 'held' | 'known'>
>

export const pencilKey = new PluginKey<PencilState>('pencil')

export const pencil = (state: EditorState) => pencilKey.getState(state)!

export const mark = (view: EditorView, meta: PencilMeta) =>
  view.dispatch(view.state.tr.setMeta(pencilKey, meta).setMeta('addToHistory', false))

/** Finds text inside any single paragraph and returns document positions. */
export function findText(doc: Node, text: string): Range | null {
  if (!text) return null
  let hit: Range | null = null
  doc.descendants((node, pos) => {
    if (hit) return false
    if (!node.isTextblock) return true
    const index = node.textContent.indexOf(text)
    if (index >= 0) hit = { from: pos + 1 + index, to: pos + 1 + index + text.length }
    return false
  })
  return hit
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function factDecorations(doc: Node, known: Known): Decoration[] {
  const out: Decoration[] = []
  const lookup = new Map<string, string>()
  known.names.forEach(({ id, names }) => names.forEach(n => lookup.set(n, id)))
  const all = [...lookup.keys()].sort((a, b) => b.length - a.length)
  if (all.length) {
    const re = new RegExp(`(?<![\\p{L}])(${all.map(escapeRe).join('|')})(?![\\p{L}])`, 'gu')
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true
      for (const m of node.textContent.matchAll(re)) {
        const from = pos + 1 + m.index
        out.push(
          Decoration.inline(from, from + m[0].length, {
            class: 'entity',
            'data-entity': lookup.get(m[0])!,
          }),
        )
      }
      return false
    })
  }
  known.marks.forEach(({ id, text }) => {
    const range = findText(doc, text)
    if (range)
      out.push(
        Decoration.inline(range.from, range.to, { class: 'conflict', 'data-issue': id }),
      )
  })
  return out
}

/** The last word starts drying this long after the first, however much was kept. */
const DRY_SPREAD = 900
/** One word takes this long to dry. Matches .drying in globals.css. */
const DRY_WORD = 700

/** Splits kept text into words that dry one after another, in reading order. */
export function dryingWords(doc: Node, { from, to }: Range) {
  const words: (Range & { delay: number })[] = []
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return
    for (const m of node.text!.matchAll(/\S+/g)) {
      const start = Math.max(from, pos + m.index)
      const end = Math.min(to, pos + m.index + m[0].length)
      if (end > start) words.push({ from: start, to: end, delay: 0 })
    }
  })
  const gap = Math.min(45, DRY_SPREAD / Math.max(1, words.length - 1))
  words.forEach((w, i) => (w.delay = Math.round(i * gap)))
  return words
}

/** Puts the words in, with the icon of the AI that wrote them in front. */
function fill(el: HTMLElement, text: string, ai?: Made) {
  const icon = ai && text.trim() && iconNode(ai)
  if (!icon) {
    el.textContent = text
    return
  }
  // After any line break, so the icon stands beside the first word.
  const start = text.length - text.trimStart().length
  el.append(text.slice(0, start), icon, text.slice(start))
}

const ghostNode = (ghost: Ghost) => () => {
  const wrap = document.createElement('span')
  wrap.className = `ghost${ghost.done ? '' : ' pencil-caret'}`
  wrap.contentEditable = 'false'
  // Set here because Tiptap’s own rule for uneditable parts beats the stylesheet.
  wrap.style.whiteSpace = 'pre-line'
  fill(wrap, ghost.text, ghost.ai)
  return wrap
}

const candidateNode = (candidate: Candidate) => () => {
  const el = document.createElement('span')
  el.className = `candidate${candidate.done ? '' : ' pencil-caret'}`
  el.contentEditable = 'false'
  el.dataset.candidate = ''
  el.style.whiteSpace = 'pre-line'
  fill(el, ` ${bare(candidate.text)}`, candidate.ai)
  return el
}

export interface PencilHandlers {
  request: () => void
  keep: () => void
  keepWord: () => void
  drop: () => void
}

export const Pencil = Extension.create<{ handlers: () => PencilHandlers }>({
  name: 'pencil',

  addOptions() {
    return { handlers: () => ({}) as PencilHandlers }
  },

  addProseMirrorPlugins() {
    const { handlers } = this.options
    const call: PencilHandlers = {
      request: () => handlers().request(),
      keep: () => handlers().keep(),
      keepWord: () => handlers().keepWord(),
      drop: () => handlers().drop(),
    }

    return [
      new Plugin<PencilState>({
        key: pencilKey,
        state: {
          init: () => ({
            ghost: null,
            candidate: null,
            drying: null,
            held: null,
            known: { names: [], marks: [] },
            facts: [],
          }),
          apply(tr, prev) {
            const meta = tr.getMeta(pencilKey) as PencilMeta | undefined
            if (!meta && !tr.docChanged) return prev
            const next: PencilState = { ...prev }
            if (tr.docChanged) {
              // The author typed, so whatever was on offer no longer applies.
              next.ghost = null
              next.candidate = null
              next.held = null
              if (prev.drying) {
                next.drying = {
                  from: tr.mapping.map(prev.drying.from),
                  to: tr.mapping.map(prev.drying.to),
                }
              }
            }
            if (meta) Object.assign(next, meta)
            if (tr.docChanged || meta?.known) next.facts = factDecorations(tr.doc, next.known)
            return next
          },
        },
        props: {
          decorations(state) {
            const s = pencil(state)
            const list: Decoration[] = [...s.facts]
            const { $head } = state.selection
            if ($head.depth > 0)
              list.push(
                Decoration.node($head.before(1), $head.after(1), { class: 'is-current' }),
              )
            if (s.held)
              list.push(Decoration.inline(s.held.from, s.held.to, { class: 'held' }))
            if (s.drying && s.drying.to > s.drying.from)
              dryingWords(state.doc, s.drying).forEach(w =>
                list.push(
                  Decoration.inline(w.from, w.to, {
                    class: 'drying',
                    style: `animation-delay:${w.delay}ms`,
                  }),
                ),
              )
            if (s.ghost)
              list.push(
                Decoration.widget(s.ghost.pos, ghostNode(s.ghost), {
                  side: 1,
                  key: `ghost-${s.ghost.text.length}-${s.ghost.done}`,
                  ignoreSelection: true,
                }),
              )
            if (s.candidate) {
              list.push(
                Decoration.inline(s.candidate.from, s.candidate.to, { class: 'struck' }),
                Decoration.widget(s.candidate.to, candidateNode(s.candidate), {
                  side: 1,
                  key: `candidate-${s.candidate.text.length}-${s.candidate.done}`,
                  ignoreSelection: true,
                }),
              )
            }
            return DecorationSet.create(state.doc, list)
          },
          handleKeyDown(view, event) {
            const { ghost, candidate } = pencil(view.state)
            if ((event.ctrlKey || event.metaKey) && event.code === 'Space') {
              event.preventDefault()
              call.request()
              return true
            }
            if (!ghost && !candidate) return false
            if (event.key === 'Tab') {
              event.preventDefault()
              call.keep()
              return true
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              call.drop()
              return true
            }
            if (ghost?.done && event.key === 'ArrowRight' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              call.keepWord()
              return true
            }
            return false
          },
        },
      }),
    ]
  },
})

/** Lets what was just written dry from pencil to ink. */
function dry(view: EditorView, tr: Transaction, from: number, to: number) {
  tr.setMeta(pencilKey, { ghost: null, candidate: null, held: null, drying: { from, to } } satisfies PencilMeta)
  view.dispatch(tr)
  setTimeout(() => {
    if (!view.isDestroyed) mark(view, { drying: null })
  }, DRY_SPREAD + DRY_WORD + 100)
}

/** Puts a new version of a passage in its place, formatting and all. Null when that can't be done safely. */
export function swap(view: EditorView, range: Range, text: string): Range | null {
  const { tr } = view.state
  if (!putBack(tr, range, text)) return null
  const to = tr.mapping.map(range.to)
  dry(view, tr, range.from, to)
  return { from: range.from, to }
}

/** Writes kept text into the manuscript as plain words, in the formatting of what it replaces. */
export function commit(view: EditorView, range: Range, text: string) {
  const { schema } = view.state
  // A leading line break means the text starts a paragraph of its own.
  const marks = range.to > range.from ? view.state.doc.resolve(range.from).nodeAfter?.marks : undefined
  const paragraphs = text.split('\n')
  const slice = new Slice(
    Fragment.from(
      paragraphs.map(p =>
        schema.nodes.paragraph.create(null, p ? schema.text(p, marks) : undefined),
      ),
    ),
    1,
    1,
  )
  const tr = view.state.tr
  const before = tr.doc.content.size
  tr.replace(range.from, range.to, slice)
  const to = range.to + (tr.doc.content.size - before)
  dry(view, tr, range.from, to)
  return { from: range.from, to }
}
