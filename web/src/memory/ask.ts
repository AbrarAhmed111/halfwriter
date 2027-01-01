import { chaptersOf, writtenChapters } from '@/utils/text'
import type { Entity, Message, Project } from '@/utils/types'
import { namedIn, namesFor, type ChunkKind } from './chunks'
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

/** What a question is about, so that all of it can be read. */
export interface Subject {
  /** The whole chapter that is open, not only its open scene. */
  chapter: boolean
  /** How the book ends. */
  ending: boolean
  /** The book as a whole. */
  book: boolean
  /** Pacing, tension and the like, which only show beside the chapters around it. */
  flow: boolean
}

const NUMBERS = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')
/** “Chapter” in the languages asked about most. */
const CHAPTER = '(?:chapters?|cap[ií]tulos?|chapitres?|kapiteln?|capitol[oi])'
const numberOf = (text: string) => Number(text) || NUMBERS.indexOf(text.toLowerCase()) + 1

/** The first chapter a text calls by its number, whether the book has that many or not. */
export function numberIn(text: string) {
  const found = text.match(new RegExp(`\\b${CHAPTER}\\s+(\\d{1,3}|${[...NUMBERS].reverse().join('|')})\\b`, 'i'))
  return found ? numberOf(found[1]) : undefined
}

const SORTS: [RegExp, ChunkKind[]][] = [
  [/\b(why|motiv\w*|wants?|reasons?|feels?|feelings?|believes?)\b/i, ['person', 'bond', 'plan', 'secret']],
  [/\b(relationship|between|each other|together|friends?|love|trust|hate|married|history with|first (?:meet|met))\b/i, ['bond', 'person', 'event']],
  [/\b(when|timeline|before|after|year|how long|order of)\b/i, ['event', 'summary']],
  [/\b(plan\w*|going to|will|future|later|ending|ends?|die[sd]?|dying|dead|death|kill\w*|twist|reveal\w*|what if|foreshadow\w*|mystery)\b/i, ['plan', 'secret', 'question', 'overview']],
  [/\b(decided?|decision|agreed?|canon|ruled out|rejected)\b/i, ['decision', 'plan']],
  [/\b(where|place|city|town|house|room)\b/i, ['place', 'prose']],
  [/\b(magic|rules?|law|world|works?|allowed)\b/i, ['rule', 'fact', 'group']],
  [/\b(knows?|aware|secret|secrets|find out|finds out|learns?)\b/i, ['secret', 'person', 'fact']],
  [/\b(happen(?:s|ed)?|summary|summari[sz]e|sum(?:s|med)? up|recap|so far)\b/i, ['summary', 'event']],
  [/(?<!\p{L})(?:por qué|pourquoi|warum|wieso|perché|porquê|为什么|なぜ)(?!\p{L})/iu, ['person', 'bond', 'plan', 'secret']],
  [/(?<!\p{L})(?:resum\p{L}*|résum\p{L}*|zusammenfass\p{L}*|fass\p{L}*|riassum\p{L}*|总结|要約)/iu, ['summary', 'event']],
  [/\b(sound|voice|style|tone|dialogue)\b/i, ['style', 'person']],
]

/** Words that are names too. Typed without a capital, they are taken for the word. */
const PLAIN = new Set('will mark rose grace hope faith joy may june april august dawn summer autumn winter hunter art bill jack frank sky star old young man woman boy girl the king queen'.split(' '))
/** The same words with capitals, because nobody types “who is jay” with care. */
const spelled = (text: string) => text.replace(/\p{L}[\p{L}’']*/gu, w => (PLAIN.has(w) ? w : w[0].toUpperCase() + w.slice(1)))

/** What people without a name are called. */
const NAMELESS = /^(?:the\s+.+|(?:.+\s)?(?:boy|girl|man|woman|child|kid|stranger|king|queen|prince|princess|priest|witch))$/i

/** People who have no name are described, and never twice the same: “the Afghan boy” is “The boy” in the notes. */
function describedIn(entities: Entity[], text: string) {
  return entities
    .filter(e => e.kind === 'character')
    .filter(e =>
      namesFor(e).some(name => {
        if (!NAMELESS.test(name)) return false
        const called = name.replace(/^the\s+/i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return new RegExp(`(?<!\\p{L})(?:the|that|this)\\s+(?:[\\p{L}’'-]+\\s+){0,2}${called}(?!\\p{L})`, 'iu').test(text)
      }),
    )
    .map(e => e.id)
}

export function aimOf(project: Project, text: string, chapter: number): Aim {
  const last = chaptersOf(project).length
  const chapters = new Set<number>()
  const word = `(\\d{1,3}|${NUMBERS.join('|')})`
  for (const [, from, to] of text.matchAll(new RegExp(`\\b${CHAPTER}\\s+${word}(?:\\s*(?:-|–|to|through|and|a|al|y|et|à|bis|und|e)\\s*${word})?\\b`, 'gi'))) {
    const [a, b] = [numberOf(from), to ? numberOf(to) : numberOf(from)]
    for (let n = Math.min(a, b); n <= Math.max(a, b) && chapters.size < 12; n++) if (n <= last) chapters.add(n)
  }
  // “第27章” and “27장”.
  for (const [, n] of text.matchAll(/(?:第\s*)?(\d{1,3})\s*[章장]/gu)) if (Number(n) <= last) chapters.add(Number(n))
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
    who: [...new Set([...namedIn(project.entities, text), ...namedIn(project.entities, spelled(text)), ...describedIn(project.entities, text)])],
    chapters: [...chapters],
    kinds: [...new Set(SORTS.flatMap(([test, kinds]) => (test.test(text) ? kinds : [])))],
  }
}

/** “This chapter” and “the chapter”, but not “the chapter where they meet” or “the chapter 3 draft”. */
const HERE = /\b(?:this|the|my|current)\s+(?:(?:current|whole|entire|full|open)\s+)?chapter\b(?!\s+(?:where|when|in which|with|about|called|that|before|after|\d))/i
const PAGE = /\b(?:this|the|my|current)\s+(?:(?:current|whole|entire|full|open)\s+)?(?:scene|page|passage)\b/i
const ENDING = /\b(?:ending|finale|climax|epilogue|(?:the|my|its) (?:very )?end|(?:book|story|novel|it|this|everything) ends?)\b(?! up\b)/i
const BOOK = /\b(?:(?:the|my|this|whole|entire) (?:\w+ )?(?:story|book|novel|manuscript|draft|plot)|overall|so far|as a whole|plot holes?|big picture)\b/i
/** Asks for a judgement or for how things stand, which no single passage answers. */
const JUDGED = /\b(?:think|thoughts?|opinions?|honest\w*|feedback|critique|review|progress\w*|going|work(?:s|ing)?|good|bad|strong\w*|weak\w*|improve|better|missing|problems?|wrong|boring|engaging|interesting|structure|themes?|arcs?|stakes|consistent|payoffs?|paid off|set up|holes?|summar\w+|recap|so far|about)\b/i
const FLOW = /\b(?:pac(?:e|ed|ing)|slow|drags?|dragging|rushed|rushing|tension|momentum|rhythm|flows?|boring|too (?:long|short|fast|quick))\b/i

/** What a question from the author has to be answered from, going by how it is put. */
export function subjectOf(question: string, aim: Pick<Aim, 'chapters' | 'who'>): Subject {
  const page = PAGE.test(question)
  const here = HERE.test(question)
  const named = aim.chapters.length > 0
  const flow = FLOW.test(question)
  const book = BOOK.test(question) && (flow || JUDGED.test(question))
  // “How does this chapter end?” is about the chapter.
  const ending = !page && !here && !named && ENDING.test(question)
  return { chapter: here || (flow && !page && !named && !book && !aim.who.length), ending, book, flow }
}

/** Words that point back at something said before. */
const BACK = /\b(?:he|she|it|they|him|her|his|hers|its|them|their|theirs|again|else|more)\b|\bthat\W*$|^\W*(?:and|but|so|or|then|also|what about|how about)\b/i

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
  if (last.from === 'ai' && !last.failed) {
    // The notes it rested on say who it was about, even when its words don't.
    const about = project.entities.filter(e => last.refs?.includes(e.id)).map(e => e.name)
    said.unshift([last.text.join(' ').slice(0, 300), about.join(', ')].filter(Boolean).join('\n'))
  }
  for (const m of before.filter(b => b.from === 'you').slice(-4).reverse()) {
    const asked = m.text.join(' ')
    said.unshift([asked, m.about].filter(Boolean).join(' ').slice(0, 600))
    if (standsAlone(project, asked)) break
  }
  return [...said, question].filter(Boolean).join('\n')
}
