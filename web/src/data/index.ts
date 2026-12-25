import type { Chapter, Project, Snapshot, StyleBible } from '@/utils/types'
import { toHtml } from '@/utils/text'
import {
  ashenDecisions,
  ashenEntities,
  ashenEvents,
  ashenFacts,
  ashenIntents,
  ashenIssues,
  ashenRules,
  ashenStyle,
  ashenThreads,
} from './ashen-bible'
import { ashenParts } from './ashen-manuscript'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

const sceneHtml = (id: string) =>
  ashenParts
    .flatMap(p => p.chapters)
    .flatMap(c => c.scenes)
    .find(s => s.id === id)?.html ?? ''

function ashenSnapshots(now: number): Snapshot[] {
  const current = sceneHtml('c31s2')
  const beforeEnding = current
    .replace(
      '<p>Emily walked slowly toward the door. She laid her bare palm against the lock plate, and the iron warmed.</p>',
      '',
    )
    .replace('<p>Behind her, the lantern went out.</p>', '')
  const beforeRing = beforeEnding.replace(
    'When she looked up he was watching her left hand, where the silver ring had turned on her finger so that the stone faced her palm. She had not turned it.',
    'When she looked up he was watching her hand.',
  )
  const first = beforeRing
    .replace(
      'It sat at the end of the passage like something left behind by a careful tenant, its iron gone brown, its lock plate worn smooth in the shape of a palm.',
      'It sat at the end of the passage, brown with rust, and the lock plate was very worn.',
    )
    .replace(
      'The draught came from under it. She could feel it on her ankles, cold and steady, carrying the smell of river mud and, beneath that, candle smoke. Somebody had been burning tallow on the other side, and not long ago.',
      'There was a draught. It smelled of the river and of candles.',
    )
  return [
    { id: 's5', scene: 'c31s2', at: now - 14 * MIN, label: 'Wrote the ending beat', by: 'you', html: current },
    { id: 's4', scene: 'c31s2', at: now - 52 * MIN, label: 'Kept a rewrite: the ring turns', by: 'ai', html: beforeEnding },
    { id: 's3', scene: 'c31s2', at: now - 78 * MIN, label: 'Kept two rewrites: door, draught', by: 'ai', html: beforeRing },
    { id: 's2', scene: 'c31s2', at: now - 26 * HOUR, label: 'First draft', by: 'you', html: first },
    { id: 's1', scene: 'c31s1', at: now - 27 * HOUR, label: 'Finished the scene', by: 'you', html: sceneHtml('c31s1') },
  ]
}

export const blankStyle: StyleBible = {
  pov: 'Third person limited',
  tense: 'Past',
  tone: [],
  dialogue: 'Natural',
  description: 'Balanced',
  exposition: 'Minimal',
  sentence: 50,
  sample: '',
}

type ShortChapter = [title: string, words: number, place: string, paragraphs: string[]]

const shortBook = (prefix: string, chapters: ShortChapter[]): Chapter[] =>
  chapters.map(([title, words, place, paragraphs], i) => ({
    id: `${prefix}-c${i + 1}`,
    title,
    summary: '',
    goal: 2300,
    scenes: [
      {
        id: `${prefix}-c${i + 1}s1`,
        title: 'Scene 1',
        place,
        who: [],
        when: '',
        words,
        html: toHtml(paragraphs),
        status: i === chapters.length - 1 ? 'drafting' : 'done',
      },
    ],
  }))

const hollowChapters = shortBook('hollow', [
  ['The Lift Operator', 2310, 'Level Nine', [
    'The city had been built downward, so the rich lived near the sky and called it the ground.',
    'Osei ran the last lift that still went all the way. It took fifty minutes and he had a chair for it.',
  ]],
  ['Fifty Minutes', 2450, 'The Lift', [
    'Nobody talks for the first ten levels. By thirty they will tell you anything. He had learned four languages and the location of two bodies this way.',
  ]],
  ['The Woman with No Floor', 2280, 'The Lift', [
    'She got in at Nine and would not press a button. “I’ll know it when I hear it,” she said.',
  ]],
  ['Pressure', 2190, 'Level Sixty', [
    'At sixty your ears stop apologising to you. Osei handed her a boiled sweet without looking.',
  ]],
  ['An Echo, Signed For', 2360, 'Level Seventy-One', [
    'The parcel was the size of a hatbox and there was nothing in it. It was the nothing that had been insured.',
  ]],
  ['Municipal Dark', 2240, 'Level Eighty', [
    'Below eighty the lamps were paid for by committee, and it showed.',
  ]],
  ['The Counterweight', 2330, 'The Shaft', [
    'For every lift that goes down, something else comes up. In nineteen years he had never thought to ask what.',
  ]],
  ['Level Zero', 2040, 'The Bottom', [
    'The doors opened on a room with one chair in it. It was his chair.',
  ]],
])

const thrillerChapters = shortBook('thriller', [
  ['Chapter one', 1840, 'Route 9', [
    'The motel charged by the week and asked you to pay in the order you meant to leave.',
  ]],
  ['Chapter two', 1360, 'Room 14', [
    'There was a phone in the bathtub. It was still warm, and it was ringing.',
  ]],
])

export function seedProjects(now = Date.now()): Record<string, Project> {
  const ashen: Project = {
    id: 'the-ashen-crown',
    title: 'The Ashen Crown',
    genre: 'Fantasy',
    cover: 'crown',
    target: 100_000,
    planned: 45,
    dailyGoal: 2000,
    today: 1240,
    editedAt: now - 14 * MIN,
    current: 'c31s2',
    parts: ashenParts,
    entities: ashenEntities,
    facts: ashenFacts,
    issues: ashenIssues,
    threads: ashenThreads,
    events: ashenEvents,
    snapshots: ashenSnapshots(now),
    style: ashenStyle,
    rules: ashenRules,
    intents: ashenIntents,
    decisions: ashenDecisions,
  }
  const hollow: Project = {
    ...emptyProject('the-hollow-city', 'The Hollow City', 'Speculative mystery', now - 9 * DAY),
    cover: 'city',
    target: 60_000,
    planned: 20,
    current: 'hollow-c8s1',
    parts: [{ id: 'hollow-p1', title: 'Descent', chapters: hollowChapters }],
    entities: [
      {
        id: 'osei',
        kind: 'character',
        name: 'Osei',
        aliases: [],
        role: 'Protagonist',
        summary: 'Operates the last lift that goes all the way down.',
        traits: ['Observant', 'Unhurried'],
        appears: [1, 2, 3, 4, 5, 6, 7, 8],
        now: 'The Bottom',
      },
    ],
    facts: [
      {
        id: 'hf1',
        entity: 'osei',
        text: 'The full descent takes fifty minutes.',
        status: 'canon',
        scene: 'hollow-c1s1',
        quote: 'It took fifty minutes and he had a chair for it.',
        confidence: 0.98,
      },
    ],
  }
  const thriller: Project = {
    ...emptyProject('untitled-thriller', 'Untitled Thriller', 'Thriller', now - 34 * DAY),
    cover: 'thriller',
    target: 80_000,
    planned: 30,
    current: 'thriller-c2s1',
    parts: [{ id: 'thriller-p1', title: 'Part one', chapters: thrillerChapters }],
  }
  return { [ashen.id]: ashen, [hollow.id]: hollow, [thriller.id]: thriller }
}

export function emptyProject(
  id: string,
  title: string,
  genre: string,
  editedAt = Date.now(),
): Project {
  const scene = `${id}-c1s1`
  return {
    id,
    title,
    genre,
    cover: 'plain',
    target: 80_000,
    planned: 30,
    dailyGoal: 1000,
    today: 0,
    editedAt,
    current: scene,
    parts: [
      {
        id: `${id}-p1`,
        title: 'Part one',
        chapters: [
          {
            id: `${id}-c1`,
            title: 'Chapter one',
            summary: '',
            goal: 2400,
            scenes: [
              {
                id: scene,
                title: 'Scene 1',
                html: '',
                words: 0,
                place: '',
                who: [],
                when: '',
                status: 'outline',
              },
            ],
          },
        ],
      },
    ],
    entities: [],
    facts: [],
    issues: [],
    threads: [],
    events: [],
    snapshots: [],
    style: blankStyle,
    rules: [],
    intents: [],
    decisions: [],
  }
}

/** Words written per day, oldest first, ending yesterday. */
export const recentDays = [
  820, 1410, 0, 1960, 2240, 1120, 640, 1880, 2310, 1540, 0, 1720, 2060,
]
