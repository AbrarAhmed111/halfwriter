/** What someone is like inside, for a person who doesn't only know the right things but also acts like themself. */
export const NATURE = [
  { id: 'values', label: 'What matters to them', hint: 'What would they never give up?', you: 'What matters to you' },
  { id: 'fears', label: 'What they fear', hint: 'What do they avoid at any price?', you: 'What you fear' },
  { id: 'triggers', label: 'What sets them off', hint: 'What makes them angry, or go quiet?', you: 'What sets you off' },
  { id: 'pressure', label: 'Under pressure', hint: 'Do they fight, joke, freeze or lie?', you: 'How you act under pressure' },
  { id: 'hides', label: 'What they hide from others', hint: 'A feeling, a habit, a weakness?', you: 'What you hide from others, and admit only to someone you trust' },
  { id: 'humour', label: 'What they find funny', hint: 'Dry, cruel, silly, or nothing at all?', you: 'Your sense of humour' },
] as const

export type NatureField = (typeof NATURE)[number]['id']
export const NATURE_FIELDS = NATURE.map(n => n.id)
