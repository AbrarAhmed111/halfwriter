import type { Project, StyleBible } from '@/utils/types'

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
