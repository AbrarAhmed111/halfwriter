import type { StoryEvent } from './types'

const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'] as const

/** When it happens, as the story dates it. Empty for a story that gives no dates. */
export const dateOf = (e: Pick<StoryEvent, 'year' | 'season'>) => [e.season, e.year].filter(v => v !== undefined).join(' ')

/** Story order. What has no year goes after the last thing that readers learned of up to then. */
export function inStoryOrder(events: StoryEvent[]): StoryEvent[] {
  // Without a season it could be anywhere in its year, so it goes before what has one.
  const when = (e: StoryEvent) => e.year! * 5 + (e.season ? SEASONS.indexOf(e.season) + 1 : 0)
  const dated = events.filter(e => e.year !== undefined).sort((a, b) => when(a) - when(b))
  const others = events.filter(e => e.year === undefined).sort((a, b) => a.chapter - b.chapter)
  for (const e of others) dated.splice(dated.findLastIndex(d => d.chapter <= e.chapter) + 1, 0, e)
  return dated
}

/** Those that readers are told of after something that happens later. */
export function toldLate(events: { id: string; chapter: number }[]): Set<string> {
  const late = new Set<string>()
  let first = Infinity
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].chapter > first) late.add(events[i].id)
    first = Math.min(first, events[i].chapter)
  }
  return late
}
