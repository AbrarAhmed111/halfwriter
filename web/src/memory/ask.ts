import { chaptersOf, writtenChapters } from '@/utils/text'
import type { Message, Project } from '@/utils/types'
import { namedIn, type ChunkKind } from './chunks'
import { termsOf } from './search'

/** What a question or a passage is about, as far as its words tell. */
export interface Aim {
  /** Entries it names. */
  who: string[]
  /** Chapters it points at: “chapter 12”, “the last chapter”. */
  chapters: number[]
  /** Kinds of memory that answer this sort of question. */
  kinds: ChunkKind[]
}

const NUMBERS = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')
const numberOf = (text: string) => Number(text) || NUMBERS.indexOf(text.toLowerCase()) + 1

const SORTS: [RegExp, ChunkKind[]][] = [
  [/\b(why|motiv\w*|wants?|reasons?|feels?|feelings?|believes?)\b/i, ['person', 'bond', 'plan', 'secret']],
  [/\b(relationship|between|each other|together|friends?|love|trust|hate|married|history with|first (?:meet|met))\b/i, ['bond', 'person', 'event']],
  [/\b(when|timeline|before|after|year|how long|order of)\b/i, ['event', 'summary']],
  [/\b(plan\w*|going to|will|future|later|ending|ends?|die[sd]?|dying|dead|death|kill\w*|twist|reveal\w*|what if|foreshadow\w*|mystery)\b/i, ['plan', 'secret', 'question', 'overview']],
  [/\b(decided?|decision|agreed?|canon|ruled out|rejected)\b/i, ['decision', 'plan']],
  [/\b(where|place|city|town|house|room)\b/i, ['place', 'prose']],
  [/\b(magic|rules?|law|world|works?|allowed)\b/i, ['rule', 'fact', 'group']],
  [/\b(knows?|aware|secret|secrets|find out|finds out|learns?)\b/i, ['secret', 'person', 'fact']],
  [/\b(happen(?:s|ed)?|summary|summari[sz]e|recap|so far)\b/i, ['summary', 'event']],
  [/\b(sound|voice|style|tone|dialogue)\b/i, ['style', 'person']],
]

/** Words that are names too. Typed without a capital, they are taken for the word. */
const PLAIN = new Set('will mark rose grace hope faith joy may june april august dawn summer autumn winter hunter art bill jack frank sky star old young man woman boy girl the king queen'.split(' '))
/** The same words with capitals, because nobody types “who is jay” with care. */
const spelled = (text: string) => text.replace(/\p{L}[\p{L}’']*/gu, w => (PLAIN.has(w) ? w : w[0].toUpperCase() + w.slice(1)))

export function aimOf(project: Project, text: string, chapter: number): Aim {
  const last = chaptersOf(project).length
  const chapters = new Set<number>()
  const word = `(\\d{1,3}|${NUMBERS.join('|')})`
  for (const [, from, to] of text.matchAll(new RegExp(`\\bchapters?\\s+${word}(?:\\s*(?:-|–|to|through|and)\\s*${word})?\\b`, 'gi'))) {
    const [a, b] = [numberOf(from), to ? numberOf(to) : numberOf(from)]
    for (let n = Math.min(a, b); n <= Math.max(a, b) && chapters.size < 12; n++) if (n <= last) chapters.add(n)
  }
  if (/\bthis (?:chapter|scene)\b/i.test(text)) chapters.add(chapter)
  if (/\b(?:last|previous) chapter\b/i.test(text) && chapter > 1) chapters.add(chapter - 1)
  if (/\bnext chapter\b/i.test(text) && chapter < last) chapters.add(chapter + 1)
  if (/\b(?:latest|newest) chapter\b/i.test(text)) chapters.add(Math.max(1, writtenChapters(project)))
  if (/\b(?:first chapter|the (?:very )?(?:start|beginning|opening))\b/i.test(text)) chapters.add(1)
  // Called by name.
  chaptersOf(project).forEach((c, i) => {
    if (c.title.length > 5 && !/^chapter\b/i.test(c.title) && text.toLowerCase().includes(c.title.toLowerCase())) chapters.add(i + 1)
  })
  return {
    who: [...new Set([...namedIn(project.entities, text), ...namedIn(project.entities, spelled(text))])],
    chapters: [...chapters],
    kinds: [...new Set(SORTS.flatMap(([test, kinds]) => (test.test(text) ? kinds : [])))],
  }
}

/** Words that point back at something said before. */
const BACK = /\b(?:he|she|it|they|him|her|his|hers|its|them|their|theirs|again|else|more)\b|^\W*(?:and|but|so|or|then|also|what about|how about)\b/i

/** Whether a question says by itself what it is about. “?”, “why?” and “what does he want?” don't. */
function standsAlone(project: Project, question: string) {
  if (BACK.test(question)) return false
  const { who, chapters } = aimOf(project, question, 1)
  return who.length > 0 || chapters.length > 0 || termsOf(question).length > 1
}

/** What to look a question up by: its own words, and what came before when it leans on that. */
export function seeking(project: Project, question: string, before: Message[]) {
  if (!before.length || standsAlone(project, question)) return question
  const said: string[] = []
  const last = before[before.length - 1]
  if (last.from === 'ai' && !last.failed) said.unshift(last.text.join(' ').slice(0, 300))
  for (const m of before.filter(b => b.from === 'you').slice(-4).reverse()) {
    const asked = m.text.join(' ')
    said.unshift([asked, m.about].filter(Boolean).join(' ').slice(0, 600))
    if (standsAlone(project, asked)) break
  }
  return [...said, question].filter(Boolean).join('\n')
}
