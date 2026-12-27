import type { Fields, Proposal } from '@/bible/types'

// On its own, so that pages which only name a field don't load the plan editor.

const labels: Record<string, string> = {
  role: 'In a few words', summary: 'Description', past: 'Before the story', wants: 'What they want', speech: 'How they talk',
  traits: 'Traits', aliases: 'Other names', knows: 'Who knows', unaware: 'Doesn’t know', who: 'About', why: 'Why', chapter: 'Chapter',
  reveal: 'Readers find out in', year: 'Year', season: 'Season', place: 'Place', text: 'Text',
}
export const labelOf = (field: string, kind: Proposal['kind']) =>
  field === 'knows' && kind === 'entry' ? 'Knows' : (labels[field] ?? field)

export const shown = (field: string, value: Fields[string]) => {
  if (Array.isArray(value)) return value.join(', ')
  if (field === 'reveal' && value !== undefined) return value === 0 ? 'Never' : `Chapter ${value}`
  return value === undefined ? '' : String(value)
}
