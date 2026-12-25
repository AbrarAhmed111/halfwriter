import type { Font } from '@/store/deskSlice'

/** The face each choice sets the page in. */
export const pageFont: Record<Font, string> = {
  modern: 'var(--font-ui)',
  classic: 'var(--font-story)',
  typewriter: 'var(--font-typewriter)',
}
