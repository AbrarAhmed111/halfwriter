import { slips } from '@/memory/guard'
import { findNames, nameTest } from '@/utils/names'
import type { Project } from '@/utils/types'
import { bare, losesMarks } from './format'
import { modeOf } from './modes'
import type { Mode } from './types'

/**
 * Holds a new version against the original, without an AI. It can't tell what a sentence means, but it can tell when
 * a name, a number, a “not” or a line of dialogue came or went, and those are what a story hangs on.
 */

const wordsIn = (text: string) => text.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? []

const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const numeral = new Map([
  ...NUMBERS.map((w, i): [string, string] => [w, String(i)]),
  ...TENS.map((w, i): [string, string] => [w, String((i + 2) * 10)]),
  ['hundred', '100'], ['thousand', '1000'], ['million', '1000000'], ['dozen', '12'], ['twice', '2x'], ['half', '1/2'],
])
// “One” is mostly a pronoun, and “may” and “march” are mostly verbs.
numeral.delete('one')
const TIMES = new Set(
  'monday tuesday wednesday thursday friday saturday sunday january february april june july august september october november december yesterday today tomorrow tonight morning noon afternoon evening midnight night dawn dusk spring summer autumn winter minute minutes hour hours day days week weeks month months year years'.split(' '),
)
const NOTS = new Set('not no never none nobody nothing nowhere neither nor without hardly barely cannot'.split(' '))
// Also where the apostrophe is missing, which is what an edit may be there to mend.
const isNot = (w: string) =>
  NOTS.has(w) || w.endsWith("n't") || /^(?:do|does|did|is|are|was|were|ca|wo|would|could|should|have|has|had|must|need)nt$/.test(w)

const tally = (list: string[]) => list.reduce((all, w) => all.set(w, (all.get(w) ?? 0) + 1), new Map<string, number>())
const moved = (before: string[], after: string[]) => {
  const [a, b] = [tally(before), tally(after)]
  return {
    gone: [...a].filter(([w, n]) => n > (b.get(w) ?? 0)).map(([w]) => w),
    came: [...b].filter(([w, n]) => n > (a.get(w) ?? 0)).map(([w]) => w),
  }
}

/** What is said aloud. Single quotes count only where no apostrophe could stand. */
export const speech = (text: string) =>
  [...text.matchAll(/“([^“”]+)”?|"([^"]+)"?|(?<![\p{L}\p{N}])‘((?:[^’]|’(?=\p{L}))+)’|«([^«»]+)»?/gu)]
    .map(m => (m[1] ?? m[2] ?? m[3] ?? m[4]).trim())
    .filter(Boolean)

/** How many letters differ, up to three. Tells a corrected spelling from another word. */
function apart(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return Math.min(3, row[b.length])
}

const some = (list: string[]) => list.slice(0, 3).map(w => `“${w}”`).join(', ')

const LOST = 'Some italics, bold or line breaks are missing.'

export function warningsFor(project: Project, scene: string, mode: Mode, was: string, now: string, asked = false): string[] {
  const rules = modeOf(mode)
  const [before, after] = [bare(was), bare(now)]
  const [a, b] = [wordsIn(before), wordsIn(after)]
  const found: string[] = []

  const told = slips(project, scene, before, after)
  told.filter(s => s.kind === 'secret').slice(0, 1).forEach(s => found.push(`It may give away: “${s.text.slice(0, 120)}”`))
  const fresh = told.filter(s => s.kind === 'new').map(s => s.text)
  if (fresh.length) found.push(`It brings in ${some(fresh)}.`)

  // Said twice, so that even one mention counts as a name.
  const known = project.entities.filter(e => e.kind !== 'lore').map(e => [e.name, ...e.aliases, ...(e.kind === 'character' ? [e.name.split(' ')[0]] : [])])
    .map(list => list.filter(n => n.trim().length > 1)).filter(list => list.length)
  const names = [
    ...known,
    ...findNames([before, before]).filter(n => !known.some(list => nameTest(list).test(n.name))).map(n => [n.name]),
  ]
  const left = names.filter(list => nameTest(list).test(before) && !nameTest(list).test(after)).map(list => list[0])
  if (left.length) found.push(`It no longer names ${some([...new Set(left)])}.`)

  // The author asked for the story to change, so the rest is what they asked for.
  if (asked) return losesMarks(was, now) ? [...found, LOST] : found

  const numbers = moved(a.flatMap(w => numeral.get(w) ?? (/\d/.test(w) ? w : [])), b.flatMap(w => numeral.get(w) ?? (/\d/.test(w) ? w : [])))
  if (numbers.gone.length || numbers.came.length) found.push('A number is different.')
  const times = moved(a.filter(w => TIMES.has(w)), b.filter(w => TIMES.has(w)))
  if (times.gone.length || times.came.length) found.push(`A time is different: ${some([...times.gone, ...times.came])}.`)
  if (a.filter(isNot).length !== b.filter(isNot).length) found.push('A “not” or “never” came or went, which can turn the meaning around.')

  const [said, says] = [speech(before), speech(after)]
  if (said.length !== says.length) found.push('There are more or fewer lines of dialogue.')
  else if (!rules.speech && said.some((s, i) => rewords(s, says[i]).length > (mode === 'proofread' ? 0 : 2)))
    found.push('It changes what someone says.')

  const other = rewords(before, after)
  if (mode === 'proofread' && other.length > 1) found.push('It replaces words, which goes further than proofreading.')
  else if (b.length >= 8 && other.length / b.length > rules.most) found.push('It changes more than this kind of edit should.')
  if (a.length >= 12 && b.length < a.length * rules.least) found.push('It leaves out a good part of the paragraph.')
  if (a.length >= 12 && b.length > a.length * (mode === 'proofread' ? 1.15 : 1.4)) found.push('It is much longer, so something may have been added.')
  if (losesMarks(was, now)) found.push(LOST)
  return found
}

/** Words of the new version that aren't in the old one, not even spelled a little differently. */
function rewords(before: string, after: string) {
  const { gone, came } = moved(wordsIn(before), wordsIn(after))
  const old = [...new Set(gone)]
  return came.filter(w => !old.some(o => o === w || (Math.min(o.length, w.length) > 2 ? apart(o, w) <= 2 : apart(o, w) <= 1)))
}
