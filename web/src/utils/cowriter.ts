import type { Project } from './types'
import { chaptersOf, projectWords, toParagraphs } from './text'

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

export const suggestions = (project: Project) =>
  projectWords(project) ? ['What happens in the latest chapter?', 'Who appears in my story?'] : []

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
