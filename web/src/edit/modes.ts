import type { JobId } from '@/memory/gather'
import type { Mode } from './types'

interface Rules {
  id: Mode
  label: string
  /** What it does, and what it leaves alone. */
  hint: string
  /** How much of the story it gets to read. */
  reads: JobId
  /** The share of words that may change before it is worth a warning. */
  most: number
  /** How short a paragraph may become. */
  least: number
  /** Whether words inside a line of dialogue may differ. */
  speech: boolean
  /** Whether paragraphs may be joined, split or moved. */
  reshape: boolean
  /** Whether a second reading compares every change with the original. */
  second: boolean
  /** Whether each part has to know how the one before it turned out. */
  inOrder: boolean
}

export const modes: Rules[] = [
  {
    id: 'proofread', label: 'Proofread', hint: 'Fixes spelling, grammar and punctuation. No correct word is replaced.',
    reads: 'polish', most: 0.2, least: 0.85, speech: false, reshape: false, second: false, inOrder: false,
  },
  {
    id: 'copy', label: 'Copy edit', hint: 'Also mends clumsy sentences and wrong words. Your style stays as it is.',
    reads: 'rewrite', most: 0.45, least: 0.7, speech: false, reshape: false, second: false, inOrder: false,
  },
  {
    id: 'line', label: 'Line edit', hint: 'Works on rhythm, flow, tone and dialogue, and gives a short report.',
    reads: 'dialogue', most: 0.8, least: 0.55, speech: true, reshape: false, second: true, inOrder: true,
  },
  {
    id: 'deep', label: 'Deep edit', hint: 'All of that, and may join, split or reorder paragraphs. Gives a full report.',
    reads: 'dialogue', most: 1, least: 0.45, speech: true, reshape: true, second: true, inOrder: true,
  },
  {
    id: 'develop', label: 'Story feedback', hint: 'An honest opinion on structure, people, pacing and tension. Changes nothing.',
    reads: 'check', most: 0, least: 1, speech: false, reshape: false, second: false, inOrder: true,
  },
]

export const modeOf = (id: Mode) => modes.find(m => m.id === id)!
