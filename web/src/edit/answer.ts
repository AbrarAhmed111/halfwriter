import { bare } from './format'
import { modeOf } from './modes'
import type { Change, Flag, Kind, Mode, Note, Para } from './types'

/** The passage as an AI sees it. `headOf` may name what begins at a paragraph, such as a chapter. */
export const labelled = (paras: Para[], headOf?: (p: Para) => string | undefined) =>
  paras
    .flatMap(p => {
      const head = headOf?.(p)
      return [...(head ? [`## ${head}`] : []), `[${p.id}]${p.leave ? ' (keep)' : ''} ${p.text.trim()}`]
    })
    .join('\n')

const KINDS: Kind[] = ['mistake', 'craft', 'taste', 'good']
const AREAS = [
  'strength', 'language', 'wording', 'repetition', 'dialogue', 'pacing', 'tone', 'clarity', 'continuity',
  'structure', 'character', 'tension',
]
// One letter for one letter, so quotes are found however their marks are written.
const fold = (text: string) =>
  text.replace(/[‘’‛]/g, "'").replace(/[“”„]/g, '"').replace(/[–—]/g, '-').replace(/\s/g, ' ').toLowerCase()
const line = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

export interface Answer {
  changes: Change[]
  flags: Flag[]
  notes: Note[]
  /** Said something that can't be used: unknown paragraphs, or words that aren't there. */
  lost: number
  /** Said that it was finished. */
  done: boolean
  /** Said anything that can be read. */
  clear: boolean
}

/** Reads the whole lines of an answer. Whatever isn't about these paragraphs, or goes beyond the mode, is left out. */
export function readAnswer(text: string, paras: Para[], mode: Mode): Answer {
  const answer: Answer = { changes: [], flags: [], notes: [], lost: 0, done: false, clear: false }
  const at = new Map(paras.map((p, i) => [p.id, i]))
  const taken = new Set<string>()
  const { reshape } = modeOf(mode)
  const known = (id: unknown) => (typeof id === 'string' && at.has(id.trim()) ? id.trim() : undefined)

  for (const l of text.split('\n')) {
    let said: Record<string, unknown>
    try {
      said = JSON.parse(l.slice(l.indexOf('{'), l.lastIndexOf('}') + 1))
    } catch {
      continue
    }
    if (said.done === true) answer.done = answer.clear = true
    else if (typeof said.flag === 'string') {
      answer.clear = true
      const words = line(said.flag, 400)
      if (words) answer.flags.push({ text: words, ...(known(said.p) && { para: known(said.p) }) })
    } else if (typeof said.note === 'string') {
      answer.clear = true
      const words = line(said.note, 1_200)
      const quote = line(said.q, 300)
      const wanted = fold(quote)
      const para = known(said.p)
      // The label can be off by one, but the words have to be there.
      const found = quote ? [...(para ? [paras[at.get(para)!]] : []), ...paras].find(p => fold(bare(p.text)).includes(wanted)) : undefined
      if (!words || (quote && !found)) {
        answer.lost++
        continue
      }
      const area = AREAS.find(a => a === said.area) ?? 'wording'
      const kind = area === 'strength' ? 'good' : (KINDS.find(k => k === said.kind) ?? 'craft')
      const idea = line(said.idea, 600)
      answer.notes.push({
        area, kind, text: words,
        ...((found?.id ?? para) && { para: found?.id ?? para }),
        ...(quote && { quote }),
        ...(idea && { idea }),
      })
    } else if (said.to !== undefined && typeof said.p === 'string') {
      answer.clear = true
      if (mode === 'develop') continue
      const [first, last = first] = said.p.split(/\s*[-–]\s*/)
      const [from, to] = [at.get(first.trim()), at.get(last.trim())]
      const lines = (Array.isArray(said.to) ? said.to : [said.to])
        .flatMap(t => (typeof t === 'string' ? t.split('\n') : []))
        .map(t => t.replace(/^\s*\[P\d+\]\s*(?:\(keep\)\s*)?/, '').trim())
        .filter(Boolean)
      if (from === undefined || to === undefined || to < from || !lines.length) {
        answer.lost++
        continue
      }
      const ids = paras.slice(from, to + 1).map(p => p.id)
      const same = lines.length === ids.length && ids.every((id, i) => paras[at.get(id)!].text.trim() === lines[i])
      if (same) continue
      if (ids.some(id => paras[at.get(id)!].leave)) continue
      const across = new Set(paras.slice(from, to + 1).map(p => p.scene)).size > 1
      if (across || ids.some(id => taken.has(id)) || (!reshape && (ids.length > 1 || lines.length > 1))) {
        answer.lost++
        continue
      }
      ids.forEach(id => taken.add(id))
      answer.changes.push({
        id: ids.join('-'), paras: ids, to: lines, why: line(said.why, 400),
        kind: (['mistake', 'craft', 'taste'] as const).find(k => k === said.kind) ?? 'craft',
        warnings: [], state: 'open',
      })
    }
  }
  return answer
}

/** What the second reading found, by the number of the pair. Null when it never said it was finished. */
export function readVerdict(text: string): Map<number, string> | null {
  const found = new Map<number, string>()
  let done = false
  for (const l of text.split('\n')) {
    try {
      const said = JSON.parse(l.slice(l.indexOf('{'), l.lastIndexOf('}') + 1))
      if (said.done === true) done = true
      const what = line(said.what, 300)
      if (Number.isInteger(said.pair) && what) found.set(said.pair, what)
    } catch {}
  }
  return done ? found : null
}
