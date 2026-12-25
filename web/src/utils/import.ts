import { emptyProject } from '@/data'
import type { Chapter, Entity, Project } from './types'
import { countWords, toHtml, uid } from './text'

export interface Found {
  title: string
  chapters: Chapter[]
  words: number
  people: { name: string; count: number }[]
  places: { name: string; count: number }[]
}

const HEADING = /^(?:#{1,3}\s+(.+)|((?:chapter|part|prologue|epilogue)\b.{0,60}))$/i
const BREAK = /^(?:\*\s*\*\s*\*|\*{3,}|-{3,}|#|~{3,})$/
const SKIP = new Set(
  'The And But She Her His They Then There Their This That When What Where Which While With Without From For Into Its Was Were Had Has Have Did Does Yes Not Nobody Somebody Nothing Something Everything Chapter Part Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December'.split(
    ' ',
  ),
)

/** Splits Markdown or plain text into chapters and scenes, and lists its names. */
export function parseManuscript(file: string, text: string): Found {
  const lines = text.replace(/\r/g, '').split('\n')
  let title = file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
  const chapters: { title: string; scenes: string[][] }[] = []
  const chapter = (name: string) => chapters.push({ title: name, scenes: [[]] })

  lines.forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    const heading = line.match(HEADING)
    if (heading) {
      const name = (heading[1] ?? heading[2]).trim()
      const isTitle = /^#\s/.test(line) && !chapters.length && lines.slice(i + 1).some(l => /^##\s/.test(l))
      if (isTitle) title = name
      else chapter(name.replace(/^chapter\s+[\w-]+\s*[:.,]\s*/i, '') || name)
      return
    }
    if (!chapters.length) chapter('Chapter one')
    const { scenes } = chapters[chapters.length - 1]
    if (BREAK.test(line)) {
      if (scenes[scenes.length - 1].length) scenes.push([])
    } else scenes[scenes.length - 1].push(line)
  })

  const counts = new Map<string, { count: number; mid: number; place: number }>()
  for (const m of text.matchAll(/(\b\p{L}+\s+|[^\p{L}])(\p{Lu}\p{Ll}{2,})/gu)) {
    const name = m[2]
    if (SKIP.has(name)) continue
    const seen = counts.get(name) ?? { count: 0, mid: 0, place: 0 }
    seen.count++
    if (/\p{L}\s+$/u.test(m[1])) seen.mid++
    if (/^(in|at|to|from|near|toward|of|reached|left)\s+$/i.test(m[1])) seen.place++
    counts.set(name, seen)
  }
  const names = [...counts]
    .filter(([, c]) => c.count > 1 && c.mid > 0)
    .sort((a, b) => b[1].count - a[1].count)
  const isPlace = (c: { count: number; place: number }) => c.place / c.count >= 0.4
  const list = (place: boolean) =>
    names
      .filter(([, c]) => isPlace(c) === place)
      .slice(0, 24)
      .map(([name, c]) => ({ name, count: c.count }))

  return {
    title,
    words: countWords(chapters.flatMap(c => c.scenes.flat()).join(' ')),
    people: list(false),
    places: list(true),
    chapters: chapters.map(c => ({
      id: uid('chapter'),
      title: c.title,
      summary: '',
      goal: 2400,
      scenes: c.scenes
        .filter((s, i) => s.length || i === 0)
        .map((s, i) => ({
          id: uid('scene'),
          title: `Scene ${i + 1}`,
          html: toHtml(s),
          words: countWords(s.join(' ')),
          place: '',
          who: [],
          when: '',
          status: s.length ? ('done' as const) : ('outline' as const),
        })),
    })),
  }
}

export function toProject(found: Found, id: string, people: string[], places: string[]): Project {
  const base = emptyProject(id, found.title, 'Imported')
  const has = (chapter: Chapter, name: string) => chapter.scenes.some(s => s.html.includes(name))
  const entity = (name: string, kind: Entity['kind']): Entity => ({
    id: uid(name.toLowerCase()),
    kind,
    name,
    aliases: [],
    role: '',
    summary: '',
    traits: [],
    appears: found.chapters.flatMap((c, i) => (has(c, name) ? [i + 1] : [])),
  })
  const last = found.chapters[found.chapters.length - 1]
  return {
    ...base,
    target: Math.max(80_000, Math.ceil(found.words / 10_000) * 10_000),
    planned: Math.max(30, found.chapters.length),
    parts: [{ id: uid('part'), title: 'Part one', chapters: found.chapters }],
    current: last?.scenes[last.scenes.length - 1]?.id ?? base.current,
    entities: [
      ...people.map(n => entity(n, 'character')),
      ...places.map(n => entity(n, 'location')),
    ],
  }
}

export const sampleManuscript = `# The Salt Letters

## Low Water

The first letter came up with the tide, folded small and sealed with candle wax, and Wren Abbot thought it was a razor clam until she stepped on it.

She read it standing in the mud. It was addressed to her aunt. Her aunt had been dead since March, and the ink had not run.

* * *

At the net loft Halden was mending the same net he had been mending all week. Wren put the letter on the bench in front of him.

"That's Ines's hand," said Halden. He did not touch it. "Where did you get that?"

"Skerry Point," said Wren.

He got up and shut the door, and only then did he look at it again.

## The Postmaster

There had been no post from Skerry Point in nineteen years. Mr Tull said so twice, once to Wren and once to the wall behind her.

"Letters go in at Carrow," said Tull. "They come out at Carrow. That's all I know about letters."

Wren asked him who had the key before he did. Tull straightened his stamps. He had a great many stamps, and it took him some time.

## Ines

Ines had taught her to swim, to swear and to gut a mackerel, in that order. She had never once mentioned Skerry Point. Wren went through the house in Carrow drawer by drawer, looking for the place where not mentioning it had left a mark.

* * *

It was in the tea caddy. Nineteen stubs of candle wax, and a tide table for the coming year with one night circled.

Halden came to the back door without knocking. "Don't go," he said. He was looking at the tide table and not at Wren. "Whatever she's asking you for. She asked me first."

## The Causeway

At low water you could walk from Carrow to Skerry Point in forty minutes, if you left on time and did not stop to look at anything.

Wren left on time. Halfway across she turned round, and there was a light in the net loft, and Halden standing in front of it with his hand up. She could not tell whether he was waving or counting.
`
