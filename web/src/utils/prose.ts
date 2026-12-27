/**
 * Reads the HTML a scene is kept as. It is strict about what it lets through, because a
 * full copy can come from anywhere, and it works without a page to put the HTML in.
 */

export interface Tag {
  name: string
  /** Only what a numbered list needs. Everything else a tag carries is left behind. */
  attrs: string
  kids: Node[]
}
/** Text is kept as it was written, with its entities. */
export type Node = string | Tag

const MARKS: Record<string, string> = {
  strong: 'strong', b: 'strong', em: 'em', i: 'em', u: 'u', s: 's', strike: 's', del: 's',
}
const BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'hr'])
/** What stands inside these was never meant to be read. */
const UNREAD = new Set(['script', 'style', 'title', 'template', 'textarea', 'iframe', 'noscript', 'object', 'svg', 'math', 'head'])
const holdsText = (name: string) => /^(?:p|h\d)$/.test(name)
const isMark = (name: string) => Object.hasOwn(MARKS, name)
/** Deeper than any writer goes, and shallow enough to walk through. */
const DEEPEST = 40

function listAttrs(source: string) {
  const start = source.match(/\sstart\s*=\s*["']?(\d{1,6})\b/i)
  const type = source.match(/\stype\s*=\s*["']?([1aAiI])(?=["'\s]|$)/)
  return `${start ? ` start="${start[1]}"` : ''}${type ? ` type="${type[1]}"` : ''}`
}

export function readHtml(html: string): Node[] {
  const root: Tag = { name: '', attrs: '', kids: [] }
  const open = [root]
  const top = () => open[open.length - 1]
  const text = (words: string) => {
    if (!words) return
    // Between the items of a list there is only space.
    if (/^[uo]l$/.test(top().name)) {
      if (!words.trim()) return
      start('li', '')
    }
    top().kids.push(words.replace(/</g, '&lt;'))
  }
  const start = (name: string, attrs: string) => {
    if (open.length > DEEPEST) return
    const tag = { name, attrs, kids: [] }
    top().kids.push(tag)
    if (name !== 'br' && name !== 'hr') open.push(tag)
  }
  /** A paragraph ends where the next one begins, whether or not it says so. */
  const endText = () => {
    while (open.length > 1 && (isMark(top().name) || holdsText(top().name))) open.pop()
  }

  let at = 0
  while (at < html.length) {
    const from = html.indexOf('<', at)
    if (from < 0) break
    if (!/[a-z/!?]/i.test(html[from + 1] ?? '')) {
      text(html.slice(at, from + 1))
      at = from + 1
      continue
    }
    text(html.slice(at, from))
    const comment = html.startsWith('<!--', from)
    const to = html.indexOf(comment ? '-->' : '>', from)
    if (to < 0) {
      if (!comment) text(html.slice(from))
      at = html.length
      break
    }
    at = to + (comment ? 3 : 1)
    const [, closing, word] = html.slice(from, Math.min(to, from + 30)).match(/^<(\/?)([a-z][a-z0-9]*)/i) ?? []
    if (!word) continue
    const name = word.toLowerCase()
    if (UNREAD.has(name)) {
      if (closing) continue
      const end = new RegExp(`</${name}`, 'gi')
      end.lastIndex = at
      at = end.exec(html)?.index ?? html.length
    } else if (name === 'br') {
      start('br', '')
    } else if (isMark(name)) {
      if (!closing) {
        start(MARKS[name], '')
        continue
      }
      let i = open.length - 1
      while (i > 0 && isMark(open[i].name) && open[i].name !== MARKS[name]) i--
      if (open[i].name === MARKS[name]) open.length = i
    } else if (BLOCKS.has(name)) {
      if (closing) {
        const i = open.findLastIndex(t => t.name === name)
        if (i > 0) open.length = i
        continue
      }
      endText()
      if (name === 'li') {
        while (open.length > 1 && !/^[uo]l$/.test(top().name)) open.pop()
        if (open.length < 2) continue
      } else if (/^[uo]l$/.test(top().name)) start('li', '')
      start(name, name === 'ol' ? listAttrs(html.slice(from, Math.min(to, from + 200))) : '')
    }
  }
  if (at < html.length) text(html.slice(at))
  return root.kids
}

export const writeHtml = (nodes: Node[]): string =>
  nodes
    .map(n =>
      typeof n === 'string'
        ? n
        : n.name === 'br' || n.name === 'hr'
          ? `<${n.name}>`
          : `<${n.name}${n.attrs}>${writeHtml(n.kids)}</${n.name}>`,
    )
    .join('')

/** The same scene with only what the editor could have made. A scene from the editor stays as it is. */
export const cleanHtml = (html: string) => writeHtml(readHtml(html))

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }

/** The letters themselves, without any that a file can't hold. */
export const letters = (text: string) =>
  text
    .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
      if (name) return NAMED[name] ?? all
      const code = hex ? parseInt(hex, 16) : Number(dec)
      return code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/[\t\r\n]+/g, ' ')

/** Files made of XML refuse to open over a stray control character or half an emoji. */
export const xml = (text: string) =>
  text
    .toWellFormed()
    // eslint-disable-next-line no-control-regex
    .replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** Words set alike. A line break inside a paragraph is a \n. */
export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  under?: boolean
  strike?: boolean
}

/** One paragraph, heading or divider of a scene, in the order they are read. */
export interface Line {
  kind: 'text' | 'heading' | 'divider'
  level: number
  runs: Run[]
  /** The quotes it stands in, outermost first. Lines of one quote share its number. */
  quotes: number[]
  item?: { list: number; ordered: boolean; from: number; no: number; depth: number; first: boolean }
}

/** Dividers that were typed, or came in with a file. */
const DIVIDER = /^(?:\*\s*\*\s*\*|-\s*-\s*-|~\s*~\s*~|#|⁂)$/

const KEYS = { strong: 'bold', em: 'italic', u: 'under', s: 'strike' } as const
const alike = (a: Run, b: Run) =>
  a.bold === b.bold && a.italic === b.italic && a.under === b.under && a.strike === b.strike

/** Joins runs set alike and takes the space off both ends. */
export function tidy(runs: Run[]) {
  const out: Run[] = []
  for (const run of runs) {
    const last = out[out.length - 1]
    if (last && alike(last, run)) last.text += run.text
    else out.push({ ...run })
  }
  while (out.length && !(out[0].text = out[0].text.trimStart())) out.shift()
  while (out.length && !(out[out.length - 1].text = out[out.length - 1].text.trimEnd())) out.pop()
  return out
}

export const plain = (line: Line) => line.runs.map(r => r.text).join('')

/** A scene as its lines. Empty ones are left out. */
export function linesOf(html: string): Line[] {
  const lines: Line[] = []
  let count = 0
  type Place = Pick<Line, 'quotes' | 'item' | 'kind' | 'level'>
  const put = (place: Place, runs: Run[]) => {
    const line: Line = { ...place, runs: tidy(runs) }
    if (!line.runs.length) return
    if (line.kind === 'text' && !line.item && DIVIDER.test(plain(line)))
      lines.push({ ...line, kind: 'divider', runs: [] })
    else {
      lines.push(line)
      if (place.item) place.item = { ...place.item, first: false }
    }
  }
  const words = (nodes: Node[], look: Omit<Run, 'text'>): Run[] =>
    nodes.flatMap(n =>
      typeof n === 'string'
        ? { ...look, text: letters(n) }
        : n.name === 'br'
          ? { ...look, text: '\n' }
          : words(n.kids, isMark(n.name) ? { ...look, [KEYS[n.name as keyof typeof KEYS]]: true } : look),
    )
  const walk = (nodes: Node[], place: Place) => {
    let loose: Node[] = []
    const settle = () => {
      if (loose.length) put(place, words(loose, {}))
      loose = []
    }
    for (const n of nodes) {
      if (typeof n === 'string' || n.name === 'br' || isMark(n.name)) {
        loose.push(n)
        continue
      }
      settle()
      if (n.name === 'hr') lines.push({ ...place, kind: 'divider', level: 0, runs: [] })
      else if (n.name === 'blockquote') walk(n.kids, { ...place, quotes: [...place.quotes, ++count] })
      else if (n.name === 'ul' || n.name === 'ol') {
        const list = ++count
        const from = Number(n.attrs.match(/start="(\d+)"/)?.[1] ?? 1)
        n.kids.forEach((li, i) =>
          walk(typeof li === 'string' ? [li] : li.kids, {
            ...place,
            item: {
              list, ordered: n.name === 'ol', from, no: from + i,
              depth: place.item ? place.item.depth + 1 : 0, first: true,
            },
          }),
        )
      } else if (holdsText(n.name)) {
        const level = n.name === 'p' ? 0 : Number(n.name[1])
        const here: Place = { ...place, kind: level ? 'heading' : 'text', level }
        put(here, words(n.kids, {}))
        place.item = here.item
      }
    }
    settle()
  }
  walk(readHtml(html), { kind: 'text', level: 0, quotes: [] })
  return lines
}
