/**
 * Stand-in for the backend co-writer. Everything here is local mock logic with
 * the same shape the real API will have: async, streamed and cancellable.
 */
import { ashenAnswers } from '@/data/answers'
import type { Answer, Project } from './types'
import { chaptersOf, locate, toParagraphs, projectWords } from './text'

export const actions = [
  { id: 'rewrite', label: 'Improve' },
  { id: 'expand', label: 'Make longer' },
  { id: 'shorten', label: 'Make shorter' },
  { id: 'describe', label: 'Describe it more' },
  { id: 'tension', label: 'Add suspense' },
  { id: 'emotion', label: 'Add feeling' },
  { id: 'show', label: 'Show, don’t tell' },
  { id: 'dialogue', label: 'Better dialogue' },
  { id: 'polish', label: 'Fix grammar' },
] as const

export type ActionId = (typeof actions)[number]['id'] | 'ask'

/** Reads out text a few words at a time, the way a model would. */
export async function stream(
  text: string,
  onText: (soFar: string) => void,
  signal: AbortSignal,
  pace = 1,
): Promise<boolean> {
  const words = text.split(/(?<=\s)/)
  let soFar = ''
  await wait(60, signal)
  for (let i = 0; i < words.length; ) {
    if (signal.aborted) return false
    const take = 1 + (i % 3 === 0 ? 1 : 0)
    soFar += words.slice(i, i + take).join('')
    i += take
    onText(soFar)
    await wait((26 + ((i * 37) % 34)) * pace, signal)
  }
  return !signal.aborted
}

export const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>(resolve => {
    if (signal?.aborted) return resolve()
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })

/** Somewhere the story could go, and the lines that take it there. */
export interface Idea {
  idea: string
  line: string
}

const continuations: Record<string, Idea[]> = {
  c31s2: [
    {
      idea: 'A light appears under the door',
      line: 'Marcus swore under his breath, and she heard his hand find the wall. She did not need the light. There was a line of gold beneath the door now, thin as a thread, and something was walking back and forth across it.',
    },
    {
      idea: 'Someone inside hears her',
      line: '“Daniel?” she said, before she could stop herself. The footsteps on the other side stopped.',
    },
    {
      idea: 'A voice she knows answers',
      line: 'It was a long time before anyone answered. When the voice came it was hoarse, and lower than she remembered, and it said the thing he used to say when they were small and she had found his hiding place. “You took long enough.”',
    },
    {
      idea: 'She can’t find the words',
      line: 'She put her forehead against the iron. She had drawn three hundred miles of road to get here, and she could not think of one word to put at the end of it.',
    },
  ],
  c31s3: [
    {
      idea: 'The room isn’t a prison',
      line: 'The room was not a cell. That was the first thing wrong with it. There was a table, and a shelf with four cups on it, and a chair pushed in.',
    },
    {
      idea: 'Daniel has changed',
      line: 'He had grown a beard and it did not suit him. She held on to that, because it was small enough to hold.',
    },
    {
      idea: 'He asks her to sit down',
      line: '“You’ll want to sit,” Daniel said. “It’s a long way back up, and one of us is going to have to do the talking.”',
    },
  ],
}

const anyScene: Idea[] = [
  {
    idea: 'Someone stays silent, and that is the answer',
    line: 'She waited for the rest of it. When nothing came she understood that the waiting was the answer, and that she had been given it some time ago.',
  },
  {
    idea: 'Something shifts outside',
    line: 'Outside, the wind changed its mind about the shutters. Nobody in the room looked up.',
  },
  {
    idea: 'Everyone is far too calm',
    line: 'It would have been easier if somebody had shouted. Instead there was only the sound of a chair being put back carefully where it belonged.',
  },
]

const openings: Idea[] = [
  {
    idea: 'Start with a strange sound',
    line: 'The knocking started a little after two, and it was coming from inside the wall.',
  },
  {
    idea: 'Start with someone arriving',
    line: 'By the time the bus reached the end of the line she was the only one left on it, and the driver had stopped pretending not to look.',
  },
  {
    idea: 'Start with a secret',
    line: 'Three people in town knew what was buried under the boathouse, and one of them was getting married in the morning.',
  },
]

export const ideasFor = (sceneId: string, blank: boolean): Idea[] =>
  blank ? openings : (continuations[sceneId] ?? anyScene)

/** Authored variants for lines in the scene the demo opens on. */
const variants: { line: string; by: Partial<Record<ActionId, string[]>> }[] = [
  {
    line: 'Emily walked slowly toward the door.',
    by: {
      rewrite: [
        'Emily crept toward the door, each step measured against the silence beyond it.',
        'Emily crossed the last of the passage the way she would cross ice.',
      ],
      expand: [
        'Emily walked slowly toward the door. Water had pooled in the last few yards of the passage, and she went through it without lifting her skirts, because lifting them would have meant letting go of the journal.',
      ],
      shorten: ['Emily went to the door.'],
      tension: [
        'Emily walked toward the door. Behind it, something that had been moving stopped.',
      ],
      show: [
        'Emily took one step, then counted to three before she took the next.',
      ],
      emotion: [
        'Emily walked toward the door as she had walked toward her father’s bed, at the end, wanting to have already arrived.',
      ],
      describe: [
        'Emily walked slowly toward the door. Up close the iron had a grain to it, like wood, and a bloom of rust the colour of weak tea.',
      ],
    },
  },
  {
    line: '“Take it off,” he said.',
    by: {
      dialogue: ['“Take it off.” Then, when she did not move, “Please, Emily. I know what it does to people who keep it on.”'],
      tension: ['“Take it off,” he said, and she heard that he had already moved closer.'],
      rewrite: ['“Take that off,” he said, in the voice he used for horses.'],
      expand: ['“Take it off,” he said. He had set the lantern on the floor. She could not remember seeing him do it, and now both his hands were free.'],
    },
  },
  {
    line: 'Behind her, the lantern went out.',
    by: {
      rewrite: ['The lantern went out. Nobody had touched it.'],
      tension: ['Behind her, the lantern went out, and Marcus did not say a word.'],
      expand: ['Behind her, the lantern went out. It did not gutter. It was simply over, like a sentence she had expected to be longer.'],
      describe: ['Behind her, the lantern went out, and the smell of hot oil came forward to fill the place where the light had been.'],
      shorten: ['The lantern went out.'],
    },
  },
]

const swaps: [RegExp, string][] = [
  [/\blooked at\b/g, 'studied'],
  [/\blooked\b/g, 'glanced'],
  [/\bdoor\b/g, 'doorway'],
  [/\bcold\b/g, 'bitter'],
  [/\bsmall\b/g, 'slight'],
  [/\bsmaller\b/g, 'slighter'],
  [/\bstopped\b/g, 'went still'],
  [/\bknew\b/g, 'understood'],
  [/\bfound\b/g, 'came upon'],
  [/\bbegan to\b/g, 'started to'],
  [/\bthe way\b/g, 'just as'],
  [/\bbecause\b/g, 'since'],
  [/\bstair\b/g, 'steps'],
]

const additions: Partial<Record<ActionId, string[]>> = {
  expand: [
    'She let the moment run on a little longer than was comfortable, because the comfortable part was the part she did not believe.',
    'It took her a second to notice that she had been counting.',
  ],
  describe: [
    'The air tasted of iron and old candle, and it moved, faintly, as if the place were breathing through its teeth.',
    'Water ticked somewhere below, slow and even, like a clock nobody had thought to stop.',
  ],
  tension: [
    'Nobody moved. Then somebody did, and it was not either of them.',
    'Somewhere behind the wall a sound began, and stopped, as though it had heard them too.',
  ],
  emotion: [
    'Her throat closed around whatever she had been going to say next.',
    'She was tired of being the one who noticed things.',
  ],
  dialogue: [
    '“Say it plainly,” she said. “Just once. I’d like to know what it sounds like.”',
  ],
}

function tighten(text: string) {
  return text
    .replace(/\b(slowly|carefully|suddenly|really|simply|quite|just|only|even|almost)\s/gi, '')
    .replace(/, (as if|as though|the way|like|because)[^.?!”]*(?=[.?!])/g, '')
    .replace(/\bin order to\b/g, 'to')
    .trim()
}

export function revise(action: ActionId, text: string, attempt: number) {
  const known = variants.find(v => text.includes(v.line))
  const options = known?.by[action] ?? known?.by.rewrite
  if (known && options) {
    return text.replace(known.line, options[attempt % options.length])
  }
  if (action === 'polish') return text.trim()
  if (action === 'shorten') {
    const short = tighten(text)
    if (short !== text.trim()) return capital(short)
    const sentences = text.trim().split(/(?<=[.?!]”?)\s+/)
    if (sentences.length > 1) return sentences.slice(0, -1).join(' ')
    return text.trim()
  }
  const extra = additions[action]
  if (extra) return `${text.trim()} ${extra[attempt % extra.length]}`
  const swapped = swaps.reduce(
    (out, [from, to], i) => ((i + attempt) % 4 === 3 ? out : out.replace(from, to)),
    text.trim(),
  )
  return swapped === text.trim()
    ? `${text.trim()} ${additions.expand![attempt % 2]}`
    : swapped
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const suggestions = (project: Project) =>
  project.id === 'the-ashen-crown'
    ? ashenAnswers.map(a => a.question)
    : !projectWords(project)
      ? []
      : ['What happens in the latest chapter?', 'Who appears in my story?']

const STOP = new Set(
  'about after again also been before chapter could does from have into more much scene should some story tell than that their them then there these they this what when where which while with would your feel make'.split(
    ' ',
  ),
)

/** Real keyword retrieval over the manuscript, used when no answer matches. */
export function findPassages(project: Project, query: string, limit = 4) {
  const terms = query
    .toLowerCase()
    .split(/[^\p{L}’']+/u)
    .filter(w => w.length > 3 && !STOP.has(w))
  if (!terms.length) return []
  return chaptersOf(project)
    .flatMap(c => c.scenes)
    .flatMap(scene =>
      toParagraphs(scene.html).map(paragraph => {
        const low = paragraph.toLowerCase()
        const hits = terms.filter(t => low.includes(t)).length
        return { scene: scene.id, paragraph, hits }
      }),
    )
    .filter(p => p.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, limit)
}

export function answer(project: Project, question: string): Answer {
  const low = question.toLowerCase()
  if (project.id === 'the-ashen-crown') {
    const exact = ashenAnswers.find(a => a.question === question)
    if (exact) return exact
    const scored = ashenAnswers
      .map(a => ({ a, score: a.match.filter(m => low.includes(m)).length }))
      .sort((x, y) => y.score - x.score)
    if (scored[0].score >= 2) return scored[0].a
  }
  const found = findPassages(project, question, 3)
  if (!found.length) {
    return {
      text: [
        'I couldn’t find anything about that in your story. Try naming a person, a place or a thing, and I’ll look again.',
      ],
      cites: [],
    }
  }
  const place = locate(project, found[0].scene)
  const cites = [...new Set(found.map(f => f.scene))]
  return {
    text: [
      `The closest passage is in chapter ${place?.chapterNo}: “${clip(found[0].paragraph)}”`,
      cites.length > 1
        ? 'The other scenes below touch on it too. Open one to read it in place.'
        : 'That is the only scene that touches on it so far.',
    ],
    cites,
  }
}

export const clip = (text: string, max = 150) =>
  text.length <= max
    ? text
    : `${text.slice(0, text.lastIndexOf(' ', max)).replace(/[\s.,;:]+$/, '')}…`

/** Ideas and the words that carry them. Stands in for embeddings. */
const concepts: [RegExp, string[]][] = [
  [/\b(first|encounter|finds?|discover)/, ['rolled', 'found', 'spine']],
  [/\bring\b/, ['ring', 'silver']],
  [/\b(betray|lies?|lied|lying|trust)/, ['sleeve', 'believe', 'never here', 'lie']],
  [/\b(brother|sibling)/, ['daniel']],
  [/\b(sea|swim|coast|ocean)/, ['harbour', 'swim', 'sea', 'coastline']],
  [/\b(magic|spell|cost|price)/, ['nails', 'costs', 'warmth', 'memory']],
  [/\b(afraid|fear|scared|dread)/, ['frightened', 'breath', 'counted']],
  [/\b(king|murder|killed|poison)/, ['king', 'ash', 'nails']],
  [/\b(kind|tender|gentle|love)/, ['kindly', 'kindness', 'mended', 'loved']],
  [/\b(crown|theft|stole|stolen)/, ['sack', 'circle', 'oats']],
  [/\b(goodbye|leaving|leaves|alone)/, ['left', 'walked', 'road']],
  [/\b(childhood|memory|remember|past)/, ['summer', 'father', 'nine']],
  [/\b(door|sealed|locked)/, ['door', 'sealed', 'blood', 'lock']],
]

export function findByMeaning(project: Project, query: string, limit = 6) {
  const low = query.toLowerCase()
  const terms = new Set(
    low.split(/[^\p{L}’']+/u).filter(w => w.length > 2 && !STOP.has(w)),
  )
  concepts.forEach(([test, words]) => {
    if (test.test(low)) words.forEach(w => terms.add(w))
  })
  const best = new Map<string, { scene: string; paragraph: string; score: number }>()
  chaptersOf(project)
    .flatMap(c => c.scenes)
    .forEach(scene =>
      toParagraphs(scene.html).forEach(paragraph => {
        const text = paragraph.toLowerCase()
        let score = 0
        terms.forEach(t => {
          if (text.includes(t)) score += 1
        })
        if (score > (best.get(scene.id)?.score ?? 0))
          best.set(scene.id, { scene: scene.id, paragraph, score })
      }),
    )
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit)
}
