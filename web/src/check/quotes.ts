import { toParagraphs } from '@/utils/text'

// One letter for one letter, so a place in the folded text is the same place in the real one.
export const fold = (text: string) =>
  text.replace(/[‘’‛]/g, "'").replace(/[“”„]/g, '"').replace(/[–—]/g, '-').replace(/\s/g, ' ')

/** Tells how far into a scene quoted words stand, from 0 to 1, or null when they aren't there. */
export function spotOf(html: string) {
  const text = toParagraphs(html).map(fold).join('\n')
  return (quote: string) => {
    const wanted = fold(quote).trim()
    const at = wanted ? text.indexOf(wanted) : -1
    return at < 0 ? null : at / text.length
  }
}
