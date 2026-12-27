import { getHTMLFromFragment, getSchema } from '@tiptap/core'
import { DOMParser as Reader, type Node } from '@tiptap/pm/model'
import type { Transform } from '@tiptap/pm/transform'
import StarterKit from '@tiptap/starter-kit'
import type { Span } from './match'

/** A paragraph or heading, as plain text. Each letter takes up one position in the document. */
export interface Line {
  /** Where its first letter is in the document. */
  at: number
  text: string
  /** Names the line by its words, so it can be found again after others moved. */
  key: string
}

/** Something found, by its line and its place in that line. */
export interface Hit extends Span {
  scene: string
  line: Line
}

// The same as in scene-editor.tsx, so a scene comes out the way the editor would save it.
let schema: ReturnType<typeof getSchema> | undefined
const pageSchema = () =>
  (schema ??= getSchema([StarterKit.configure({ link: false, codeBlock: false, code: false })]))

/** Opens a scene that isn’t in the editor. */
export function readDoc(html: string): Node {
  const body = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body
  return Reader.fromSchema(pageSchema()).parse(body, { preserveWhitespace: true })
}

export const docHtml = (doc: Node) => getHTMLFromFragment(doc.content, doc.type.schema)

export function linesOf(doc: Node): Line[] {
  const lines: Line[] = []
  const times = new Map<string, number>()
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    const text = node.textBetween(0, node.content.size, undefined, '\n')
    times.set(text, (times.get(text) ?? 0) + 1)
    lines.push({ at: pos + 1, text, key: text })
    return false
  })
  // Lines that say the same are told apart by which of them it is.
  const seen = new Map<string, number>()
  for (const line of lines) {
    const all = times.get(line.text)!
    if (all < 2) continue
    const nth = (seen.get(line.text) ?? 0) + 1
    seen.set(line.text, nth)
    line.key = `${nth}/${all}\n${line.text}`
  }
  return lines
}

export const sameHit = (a: Hit, b: Hit) =>
  a.from === b.from && a.to === b.to && a.scene === b.scene && a.line.key === b.line.key

/** Puts the new words in, looking like the first letter of what they replace. Hits come in page order. */
export function putWords(tr: Transform, hits: Hit[], words: string) {
  // From the end, so the places before stay where they are.
  for (const { line, from, to } of [...hits].reverse()) {
    const start = line.at + from
    const marks = tr.doc.nodeAt(start)?.marks
    if (words) tr.replaceWith(start, line.at + to, tr.doc.type.schema.text(words, marks))
    else tr.delete(start, line.at + to)
  }
  return tr
}
