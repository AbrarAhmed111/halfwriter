/** What the writer is looking for, and how closely it has to match. */
export interface Find {
  text: string
  /** Capitals have to match too. */
  caps: boolean
  /** “Ann” doesn’t find “Anna”. */
  whole: boolean
}

export interface Span {
  from: number
  to: number
}

const SINGLE = "'‘’‚‛"
const DOUBLE = '"“”„‟'
/** Accents that some keyboards and files store apart from their letter. */
const ACCENT = '\\u0300-\\u036f'
const LETTER = /[\p{L}\p{N}\p{M}]/u
/** These are written without spaces, so there is no edge of a word to look for. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u

const safe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One letter as it may be written on the page. */
function anyWay(letter: string) {
  if (SINGLE.includes(letter)) return `[${SINGLE}]`
  if (DOUBLE.includes(letter)) return `[${DOUBLE}]`
  if (/^\s$/.test(letter)) return '[^\\S\\n]'
  const ways = [...new Set([letter, letter.normalize('NFC'), letter.normalize('NFD')])]
  return ways.length > 1 ? `(?:${ways.map(safe).join('|')})` : safe(letter)
}

/** Finds every match in a line of text, or null when there is nothing to look for. */
export function finder({ text, caps, whole }: Find): ((line: string) => Span[]) | null {
  if (!text) return null
  const letters = text.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []
  const edge = (letter = '') => whole && LETTER.test(letter) && !UNSPACED.test(letter)
  const re = new RegExp(
    (edge(letters[0]) ? '(?<![\\p{L}\\p{N}\\p{M}])' : '') +
      letters.map(anyWay).join('') +
      // “cafe” is not in “café”, however the é is stored.
      `(?![${ACCENT}])` +
      (edge(letters[letters.length - 1]) ? '(?![\\p{L}\\p{N}\\p{M}])' : ''),
    caps ? 'gu' : 'giu',
  )
  return line => Array.from(line.matchAll(re), m => ({ from: m.index, to: m.index + m[0].length }))
}
