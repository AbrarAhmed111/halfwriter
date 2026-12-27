import { chaptersOf, toPlain } from '@/utils/text'
import type { Project, Reading } from '@/utils/types'
import type { Page } from './gather'

/** What the server says it gave the AI. */
export interface Given {
  sent: { id: string; short?: boolean }[]
  left: { id: string; why: string }[]
}

/** Works out what was read of each chapter, from what really reached the AI and not from what was looked up. */
export function readingOf(project: Project, pages: Page[], given: Given): Reading {
  const sent = new Map(given.sent.map(s => [s.id, Boolean(s.short)]))
  const chapters = chaptersOf(project)
  // A scene with nothing in it can't be missing.
  const scenes = new Map(chapters.map((c, i) => [i + 1, c.scenes.filter(s => toPlain(s.html).trim())]))
  const reading: Reading = { full: [], part: [], sum: [], ends: [], short: [] }
  for (const n of [...new Set(pages.map(p => p.chapter))].sort((a, b) => a - b)) {
    const mine = pages.filter(p => p.chapter === n)
    const texts = mine.filter(p => p.how === 'full')
    const whole = texts.filter(p => sent.get(p.piece) === false)
    const all = texts.length > 0 && whole.length === texts.length && new Set(texts.map(p => p.scene)).size >= (scenes.get(n)?.length ?? 0)
    const told = mine.flatMap(p => {
      const short = sent.get(p.piece)
      return short === undefined ? [] : [short ? p.brief : p.how]
    })
    if (all) reading.full.push(n)
    else if (whole.length) reading.part.push(n)
    else if (told.includes('sum')) reading.sum.push(n)
    else if (told.includes('ends')) reading.ends.push(n)
    if (texts.some(p => p.asked) && whole.length < texts.length) reading.short.push(n)
  }
  return reading
}

/** “3”, “3 and 4”, “1 to 7, 9 and 12”. */
export function runsOf(numbers: number[]) {
  const runs: [number, number][] = []
  for (const n of numbers) {
    const last = runs[runs.length - 1]
    if (last && last[1] === n - 1) last[1] = n
    else runs.push([n, n])
  }
  const said = runs.flatMap(([a, b]) => (a === b ? [`${a}`] : b === a + 1 ? [`${a}`, `${b}`] : [`${a} to ${b}`]))
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : (said[0] ?? '')
}

const chaptersIn = (numbers: number[]) => `chapter${numbers.length > 1 ? 's' : ''} ${runsOf(numbers)}`

/** What was read, in a sentence or two for the author. */
export function readingLine({ full, part, sum, ends, short }: Reading) {
  const said = [
    full.length && `all of ${chaptersIn(full)}`,
    part.length && `parts of ${chaptersIn(part)}`,
    sum.length && `a summary of ${chaptersIn(sum)}`,
    ends.length && `how ${chaptersIn(ends)} ${ends.length > 1 ? 'begin and end' : 'begins and ends'}`,
  ].filter(Boolean) as string[]
  if (!said.length) return 'Read your notes, but no pages.'
  const line = `Read ${said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said[0]}.`
  return short.length ? `${line} ${chaptersIn(short).replace('c', 'C')} didn’t fit in full, so take this with care.` : line
}
