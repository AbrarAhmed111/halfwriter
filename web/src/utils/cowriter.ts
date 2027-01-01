import type { Project } from './types'
import { chaptersOf, projectWords, toParagraphs, type Place } from './text'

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

/** Shows text a few words at a time, for the example on the front page. */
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

/** Somewhere the story could go. The co-writer is asked to take it there. */
const next = [
  'Someone stays silent, and that is the answer',
  'Something shifts outside',
  'Everyone is far too calm',
]
const openings = ['Start with a strange sound', 'Start with someone arriving', 'Start with a secret']

export const ideasFor = (blank: boolean) => (blank ? openings : next)

/** A fixed order for the same seed, so the questions hold still while the writer types. */
function rank(seed: number, text: string) {
  let h = seed | 0
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return (h ^ (h >>> 13)) >>> 0
}

/**
 * Questions to ask about the story, made from who and what is in it. Another seed gives other ones.
 * No two are of the same kind, and none was asked before.
 */
export function suggestions(project: Project, place: Place, seed: number, asked: string[] = [], limit = 3) {
  if (!projectWords(project)) return []
  const { scene, chapterNo } = place
  const people = project.entities.filter(e => e.kind === 'character')
  const here = people.filter(e => scene.who.includes(e.id))
  const cast = here.length ? here : people.filter(e => e.appears.some(n => n <= chapterNo))
  const open = project.threads.filter(t => t.status !== 'resolved' && !t.unclear)

  const kinds = [
    scene.words
      ? [
          'What is the weakest part of this scene?',
          'Where does this scene drag?',
          'What would make this scene more tense?',
          'What could I cut from this scene?',
          'Does the dialogue here sound natural?',
          'How could this scene end stronger?',
        ]
      : ['How could this scene open?', 'What does this scene need to do?'],
    // “The boy” in the notes is “the boy” in a sentence.
    cast.map(e => e.name.replace(/^The (?=\p{Ll})/u, 'the ')).flatMap(name => [
      `What does ${name} want right now?`,
      `What is ${name} hiding?`,
      `Does ${name} act in character here?`,
      `How has ${name} changed so far?`,
    ]),
    open.flatMap(({ name }) => [
      `Where did I leave “${name}”?`,
      `How could “${name}” pay off?`,
    ]),
    [
      'What could happen next?',
      'What would surprise the reader here?',
      'What could go wrong next?',
      'Give me three ways to raise the stakes',
    ],
    [
      'What have I left unanswered?',
      'What will readers be wondering by now?',
      ...(chapterNo > 1
        ? ['Does anything here clash with earlier chapters?', 'Catch me up on the story so far']
        : []),
    ],
  ]
  const by = (a: string, b: string) => rank(seed, a) - rank(seed, b)
  return kinds
    .flatMap(kind => kind.filter(q => !asked.includes(q)).sort(by).slice(0, 1))
    .sort(by)
    .slice(0, limit)
}

const STOP = new Set(
  'about after again also been before chapter could does from have into more much scene should some story tell than that their them then there these they this what when where which while with would your feel make'.split(
    ' ',
  ),
)

export const clip = (text: string, max = 150) =>
  text.length <= max
    ? text
    : `${text.slice(0, text.lastIndexOf(' ', max)).replace(/[\s.,;:]+$/, '')}…`

/** The scenes that share the most words with what was typed. */
export function findScenes(project: Project, query: string, limit = 6) {
  const terms = new Set(
    query.toLowerCase().split(/[^\p{L}’']+/u).filter(w => w.length > 2 && !STOP.has(w)),
  )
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
