import type { Project } from './types'
import { linesOf, tidy, type Line, type Run } from './prose'
import { chaptersOf } from './text'

export type Format = 'md' | 'txt' | 'json' | 'docx' | 'epub'

export interface Choice {
  from: number
  to: number
  sceneTitles: boolean
}

/** The chapters the writer asked for, ready to be set in any kind of file. */
export interface Manuscript {
  title: string
  author: string
  sceneTitles: boolean
  chapters: { no: number; heading: string; scenes: { title: string; lines: Line[]; html: string }[] }[]
}

/** “Chapter one” and “12” already say where they stand. */
const COUNTED = /^(?:chapter\b|\d)/i

export function manuscriptOf(project: Project, { from, to, sceneTitles }: Choice): Manuscript {
  return {
    title: project.title.trim() || 'Untitled story',
    author: project.author?.trim() ?? '',
    sceneTitles,
    chapters: chaptersOf(project)
      .map((chapter, i) => ({
        no: i + 1,
        heading: COUNTED.test(chapter.title.trim()) ? chapter.title.trim() : `${i + 1}. ${chapter.title.trim()}`,
        scenes: chapter.scenes
          .map(s => ({ title: s.title, lines: linesOf(s.html), html: s.html }))
          .filter(s => sceneTitles || s.lines.length),
      }))
      .filter(({ no }) => no >= from && no <= to),
  }
}

/** Letters that would mean something else in Markdown. */
const safe = (text: string) =>
  text
    .replace(/[\\*_`[~]/g, '\\$&')
    .replace(/<(?=[a-z/!?])/gi, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&')
/** The same for what only counts at the start of a line. */
const safeStart = (line: string) =>
  line
    .replace(/^(?=#{1,6}(?:\s|$)|>|[+-](?:\s|$)|(?:=+|-+)\s*$)/, '\\')
    .replace(/^(\d+)(?=[.)](?:\s|$))/, '$1\\')

const LOOKS = [
  { key: 'bold', sign: '**', tag: 'strong' },
  { key: 'italic', sign: '*', tag: 'em' },
  { key: 'strike', sign: '~~', tag: 's' },
  { key: 'under', sign: '', tag: 'u' },
] as const
const SPACE = /^\s*$/u
const MARK = /[\p{P}\p{S}]/u

/** Runs as Markdown. A sign that wouldn't count where it stands is written as a tag instead. */
function inline(runs: Run[]): string {
  let out = ''
  for (let i = 0; i < runs.length; ) {
    const reach = LOOKS.map(({ key }) => {
      let to = i
      while (to < runs.length && runs[to][key]) to++
      return to
    })
    const end = Math.max(...reach)
    if (end === i) {
      out += safe(runs[i++].text)
      continue
    }
    const { key, sign, tag } = LOOKS[reach.indexOf(end)]
    const held = runs.slice(i, end).map(r => ({ ...r, [key]: false }))
    const all = held.map(r => r.text).join('')
    const prev = i ? runs[i - 1].text.slice(-1) : ''
    const next = end < runs.length ? runs[end].text[0] : ''
    i = end
    if (!all.trim()) {
      out += all
      continue
    }
    // Signs only count right against a word, so the space goes outside them.
    const lead = all.slice(0, all.length - all.trimStart().length)
    const tail = all.slice(all.trimEnd().length)
    const inside = inline(tidy(held))
    // What the sign would stand against. Another star only makes it longer.
    const words = inside.replace(/^\*+|\*+$/g, '') || inside
    const [left, right] = [lead.slice(-1) || prev, tail[0] || next || '']
    const open = !MARK.test(words[0]) || SPACE.test(left) || MARK.test(left)
    const close = !MARK.test(words[words.length - 1]) || SPACE.test(right) || MARK.test(right)
    const clear = !/[*~]$/.test(out + lead) || /\\.$/.test(out + lead)
    const [on, off] = sign && open && close && clear ? [sign, sign] : [`<${tag}>`, `</${tag}>`]
    out += lead + on + inside + off + tail
  }
  return out
}

const markdown = (line: Line) =>
  inline(line.runs)
    .replace(/\n{2,}/g, breaks => '<br>'.repeat(breaks.length))
    .split('\n')
    .map(l => safeStart(l.trim()))
    .join('  \n')

/** One line and what it takes to stand in its quote or list. */
function setLine(line: Line, base: number) {
  let text = line.kind === 'divider' ? '* * *' : markdown(line)
  if (line.kind === 'heading')
    text = `${'#'.repeat(Math.min(6, base + line.level))} ${text.replace(/ *\n/g, ' ')}`
  const { item } = line
  if (item) {
    const sign = item.first ? (item.ordered ? `${item.no}. ` : '- ') : '    '
    const deep = ' '.repeat(4 * item.depth)
    text = deep + sign + text.replace(/\n/g, `\n${deep}    `)
  }
  return text.replace(/^/gm, '> '.repeat(line.quotes.length))
}

/** Lines of one quote are held together by the sign between them. */
const joinLines = (lines: Line[], base: number) =>
  lines
    .map((line, i) => {
      const next = lines[i + 1]
      if (!next) return setLine(line, base)
      const shared = line.quotes.filter((q, n) => next.quotes[n] === q).length
      return `${setLine(line, base)}\n${'> '.repeat(shared).trimEnd()}\n`
    })
    .join('')

export function toMarkdown(project: Project, choice: Choice) {
  const { title, author, sceneTitles, chapters } = manuscriptOf(project, choice)
  const body = chapters.map(({ heading, scenes }) =>
    [
      `## ${safe(heading)}`,
      scenes
        .map(s =>
          sceneTitles
            ? `### ${safe(s.title)}\n\n${joinLines(s.lines, 3)}`.trimEnd()
            : joinLines(s.lines, 2),
        )
        .join(sceneTitles ? '\n\n' : '\n\n* * *\n\n'),
    ]
      .filter(Boolean)
      .join('\n\n'),
  )
  return `${[`# ${safe(title)}`, author && `by ${safe(author)}`, ...body].filter(Boolean).join('\n\n')}\n`
}

const textLine = (line: Line) => {
  const { item, quotes } = line
  if (line.kind === 'divider') return '#'
  const deep = '    '.repeat(quotes.length + (item?.depth ?? 0))
  const sign = !item ? '' : !item.first ? '   ' : item.ordered ? `${item.no}. ` : '- '
  const words = line.runs.map(r => r.text).join('')
  return deep + sign + words.replace(/\n/g, `\n${deep}${item ? '   ' : ''}`)
}

export function toText(project: Project, choice: Choice) {
  const { title, author, sceneTitles, chapters } = manuscriptOf(project, choice)
  const body = chapters.flatMap(({ heading, scenes }) => [
    heading,
    scenes
      .map(s => [...(sceneTitles ? [s.title] : []), ...s.lines.map(textLine)].join('\n\n'))
      .join(sceneTitles ? '\n\n' : '\n\n#\n\n'),
  ])
  return `${[title, author && `by ${author}`, ...body].filter(Boolean).join('\n\n')}\n`
}

/** Everything needed to rebuild the project elsewhere. See restore.ts for the way back. */
export const toBackup = (project: Project) => JSON.stringify(project, null, 2)

export const storyBible = (project: Project) =>
  JSON.stringify(
    {
      project: project.title,
      entries: project.entities.map(({ portrait: _, ...entity }) => entity),
      facts: project.facts,
      threads: project.threads,
      timeline: project.events,
      overview: project.overview,
      plans: project.plans,
      decisions: project.decisions,
      secrets: project.intents,
    },
    null,
    2,
  )

export function download(name: string, body: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
