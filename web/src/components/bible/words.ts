import type { Category, Conflict, Fields, Proposal, Verdict } from '@/bible/types'
import { kinds } from '@/components/story/plan-item'

export const categories: { id: Category; name: string }[] = [
  { id: 'people', name: 'Characters' },
  { id: 'places', name: 'Locations' },
  { id: 'world', name: 'Worldbuilding' },
  { id: 'plot', name: 'Plot and events' },
  { id: 'secrets', name: 'Secrets and mysteries' },
  { id: 'timeline', name: 'Timeline' },
  { id: 'bonds', name: 'Relationships' },
  { id: 'rules', name: 'Story rules' },
  { id: 'decisions', name: 'Your decisions' },
  { id: 'other', name: 'Other' },
]

export const verdicts: Record<Verdict, { name: string; look: string }> = {
  new: { name: 'New', look: 'bg-good-wash text-good' },
  detail: { name: 'Adds detail', look: 'bg-pencil-wash text-pencil' },
  updated: { name: 'Updated', look: 'bg-pencil-wash text-pencil' },
  conflict: { name: 'Contradiction', look: 'bg-draft-wash text-draft' },
  unsure: { name: 'Not clear', look: 'bg-draft-wash text-draft' },
  same: { name: 'Already there', look: 'bg-ink/[0.07] text-ink-3' },
}

export const natures: Record<Conflict['nature'], string> = {
  contradiction: 'These can’t both be true',
  development: 'May be how things change over the story',
  timeline: 'The timing doesn’t match',
  narrator: 'May be what someone believes or claims',
  secret: 'One may be the truth behind the other',
  outdated: 'The story bible may be out of date',
}

const sorts: Record<string, string> = {
  character: 'Person', location: 'Place', item: 'Thing', faction: 'Group', lore: 'Rule of this world',
  premise: 'What it is about', themes: 'What it is really about', conflicts: 'Who wants what', direction: 'Where it is going', ending: 'How it ends',
  ...Object.fromEntries(kinds.map(k => [k.id, k.name])),
}

export function kindOf(p: Pick<Proposal, 'kind' | 'sort' | 'standing'>) {
  if (p.kind === 'decision') return p.standing === 'proposed' ? 'Just an idea' : 'Decision'
  if (p.sort) return p.standing === 'proposed' ? `${sorts[p.sort]}, just an idea` : sorts[p.sort]
  return { bond: 'Relationship', thread: 'Open question', event: 'Before the story', style: 'How it is written' }[p.kind as string] ?? ''
}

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

/** What a proposal is called in the list. */
export const titleOf = (p: Proposal) =>
  p.kind === 'overview' ? 'The whole story' : ['plan', 'decision', 'style'].includes(p.kind) || !p.name ? kindOf(p) : p.name

/** Cuts a text into sentences, and says which of them the other text doesn't have. */
export function sentences(text: string, other: string) {
  const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const has = ` ${bare(other)} `
  return (text.match(/[^.!?…]+(?:[.!?…]+["”’)]*\s*|$)/g) ?? [text]).map(s => ({ text: s, fresh: Boolean(bare(s)) && !has.includes(` ${bare(s)} `) }))
}
