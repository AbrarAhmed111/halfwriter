import { Fragment, Slice, type Mark, type Node, type Schema } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'

/**
 * The page as an AI gets to see it: one line for each paragraph, with small tags for italics, bold and line breaks.
 * What comes back is put into the same paragraphs, so headings, quotes, dividers and empty lines are never touched.
 */
export interface Block {
  from: number
  to: number
  /** With tags. Never holds a line break of its own. */
  text: string
}

interface Range {
  from: number
  to: number
}

const TAGS: Record<string, string> = { bold: 'b', italic: 'i', underline: 'u', strike: 's' }
const MARKS: Record<string, string> = { b: 'bold', strong: 'bold', i: 'italic', em: 'italic', u: 'underline', s: 'strike' }
const TAG = /<(\/?)(strong|em|br|b|i|u|s)\s*\/?>/gi

/** Only what could be taken for a tag has to be hidden. An author's “<3” stays as it is. */
const hide = (text: string) => text.replace(TAG, t => `&lt;${t.slice(1)}`)
const show = (text: string) => text.replace(/&lt;(?=\/?(?:strong|em|br|b|i|u|s)\s*\/?>)/gi, '<')

const tagged = (content: Fragment) => {
  let out = ''
  content.forEach(node => {
    if (node.type.name === 'hardBreak') out += '<br>'
    if (!node.isText) return
    const tags = node.marks.flatMap(m => TAGS[m.type.name] ?? [])
    out += tags.map(t => `<${t}>`).join('') + hide(node.text!) + [...tags].reverse().map(t => `</${t}>`).join('')
  })
  return out
}

/** The words without their tags, or the start of a tag still on its way in. */
export const bare = (text: string) =>
  show(text.replace(/<br\s*\/?>/gi, '\n').replace(TAG, '').replace(/<\/?[a-z]{0,6}$/i, ''))

/** The paragraphs a selection touches, and the part of each that is selected. */
export function blocksIn(doc: Node, { from, to }: Range): Block[] {
  const blocks: Block[] = []
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true
    const start = pos + 1
    const [a, b] = [Math.max(from, start), Math.min(to, start + node.content.size)]
    const text = b > a ? tagged(node.content.cut(a - start, b - start)) : ''
    if (bare(text).trim()) blocks.push({ from: a, to: b, text })
    return false
  })
  return blocks
}

/** Reads a line back. Null when its tags don't match up. */
export function readLine(line: string, schema: Schema): Fragment | null {
  const nodes: Node[] = []
  const open: string[] = []
  const put = (text: string) => {
    if (!text) return
    const marks = [...new Set(open)].flatMap((name): Mark[] => (schema.marks[name] ? [schema.marks[name].create()] : []))
    nodes.push(schema.text(show(text), marks.reduce<readonly Mark[]>((set, m) => m.addToSet(set), [])))
  }
  let at = 0
  for (const tag of line.matchAll(TAG)) {
    put(line.slice(at, tag.index))
    at = tag.index + tag[0].length
    const name = tag[2].toLowerCase()
    if (name === 'br') nodes.push(schema.nodes.hardBreak.create())
    else if (!tag[1]) open.push(MARKS[name])
    else if (open.pop() !== MARKS[name]) return null
  }
  put(line.slice(at))
  return open.length ? null : Fragment.from(nodes)
}

const linesOf = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean)

/** Ends of a selection often cut into a space, which an answer comes back without. */
const spaced = (line: string, was: string) => {
  const plain = bare(was)
  return `${/^\s/.test(plain) ? ' ' : ''}${line}${/\s$/.test(plain) ? ' ' : ''}`
}

/** Whether a range holds ordinary paragraphs only, so that there may be more or fewer of them afterwards. */
function isPlain(doc: Node, { from, to }: Range) {
  let plain = true
  doc.nodesBetween(from, to, (node, _, parent) => {
    if (parent === doc && node.type.name !== 'paragraph') plain = false
    return false
  })
  return plain
}

/**
 * Puts a new version of a passage in its place. False, with nothing done, when it can't be done without harming
 * the layout: its tags are broken, or its paragraphs no longer match up around a heading, a quote or a divider.
 */
export function putBack(tr: Transaction, range: Range, text: string): boolean {
  const { doc } = tr
  const { schema } = doc.type
  const blocks = blocksIn(doc, range)
  const lines = linesOf(text)
  if (!blocks.length || !lines.length) return false
  const same = lines.length === blocks.length
  const read = lines.map((l, i) =>
    readLine(same ? spaced(l, blocks[i].text) : i === 0 ? spaced(l, blocks[0].text).trimEnd() : l, schema))
  if (read.some(r => !r)) return false
  const parts = read as Fragment[]
  if (same) {
    // From the end, so that the places of the ones before stay right. What is the same isn't touched.
    for (let i = blocks.length - 1; i >= 0; i--)
      if (lines[i] !== blocks[i].text.trim()) tr.replaceWith(blocks[i].from, blocks[i].to, parts[i])
    return true
  }
  const [first, last] = [blocks[0], blocks[blocks.length - 1]]
  if (!isPlain(doc, { from: first.from, to: last.to })) return false
  tr.replace(first.from, last.to, new Slice(Fragment.from(parts.map(p => schema.nodes.paragraph.create(null, p))), 1, 1))
  return true
}

/** Whether a new version has less italics, bold or line breaks than the author gave it. */
export const losesMarks = (before: string, after: string) =>
  ['i', 'b', 'u', 's', 'br'].some(tag => {
    const count = (text: string) => text.match(new RegExp(`<${tag}\\s*/?>`, 'gi'))?.length ?? 0
    return count(after) < count(before)
  })
