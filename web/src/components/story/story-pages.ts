/** What a story holds, in the order of the menu. */
interface StoryPlace<T extends string> {
  id: T
  label: string
  /** The heading, when it isn't the label. */
  title?: string
  path: string
}

export const storyPages: StoryPlace<'people' | 'world' | 'plan' | 'plot' | 'timeline'>[] = [
  { id: 'people', label: 'People', path: 'bible' },
  { id: 'world', label: 'World', path: 'bible?view=world' },
  { id: 'plan', label: 'Plan', path: 'plan' },
  { id: 'plot', label: 'Plot', path: 'threads' },
  { id: 'timeline', label: 'Timeline', path: 'timeline' },
]

/** Talking with the co-writer, and what shapes its answers. */
export const cowriterPages: StoryPlace<'talk' | 'style' | 'memory'>[] = [
  { id: 'talk', label: 'Conversations', title: 'HalfWriter', path: 'talk' },
  { id: 'style', label: 'Style', path: 'voice' },
  { id: 'memory', label: 'Memory', path: 'memory' },
]

export type StoryTab = (typeof storyPages | typeof cowriterPages)[number]['id']
