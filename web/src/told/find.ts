import { factsIn, line, names, objectsIn, type Loose } from '@/bible/facts'
import type { BibleFact } from '@/bible/types'
import { wondersAt } from '@/memory/edits'
import { termsOf } from '@/memory/search'
import type { Message } from '@/utils/types'
import type { Unclear } from './types'

/** How far back an answer may point. Anything older was offered in its own time. */
const BACK = 4
/** More than fits on a card. A reply with more has gone wrong. */
const MOST = 8

const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const wordsOf = (m: Message) => m.text.join('\n').trim()
const linesIn = (reply: string) => reply.split('\n').filter(l => /^\s*@@/.test(l)).join('\n')

/** Whether a point was put to the author before in this conversation. More about the same matter is something new. */
export function answered(point: string, chat: Message[]) {
  const terms = [...new Set(termsOf(point))]
  return chat.some(m => m.found && m.found.state !== 'nothing' && m.found.points.some(old => {
    const has = new Set(termsOf(old))
    return bare(old) === bare(point) || (terms.length > 0 && terms.filter(t => has.has(t)).length >= terms.length * 0.7)
  }))
}

/**
 * What an answer noticed that the author told. It only counts when it rests on the author's own words, and not on
 * what the co-writer said or made of them. `question` is the latest message of the author's.
 */
export function noticedIn(reply: string, question: Message, before: Message[], gone: Message[] = []): { points: string[]; of: string[] } | undefined {
  const mine = [question, ...before.filter(m => m.from === 'you').slice(-BACK).reverse()]
  const points: string[] = []
  const of = new Set<string>()
  for (const o of objectsIn(linesIn(reply))) {
    if (o.do !== 'told') continue
    const quote = bare(line(o.q, 600))
    const source = quote.length > 2 ? mine.find(m => bare(wordsOf(m)).includes(quote)) : undefined
    const fresh = names(o.points, 200).filter(p => !answered(p, [...before, ...gone]) && !points.includes(p))
    if (!source || !fresh.length) continue
    points.push(...fresh)
    of.add(source.id)
  }
  return points.length ? { points: points.slice(0, MOST), of: [...of] } : undefined
}

/** The label of what the author answered to a question of the card. It isn't a message of its own. */
export const ANSWERS = 'answers'

/** What the AI gets to read: the author's words, and what was said before them, so that “she” and “that” make sense. */
export function readingOf(mine: Message[], before: Message[], known: string[], asks: Unclear[] = []) {
  const replies = asks.flatMap(a => (a.answer ? [`${a.question}\n${a.answer}`] : []))
  const sections = [
    ...mine.map(m => ({ id: m.id, path: [] as string[], text: wordsOf(m) })),
    ...(replies.length ? [{ id: ANSWERS, path: [] as string[], text: replies.join('\n') }] : []),
  ]
  const talk = before.filter(m => !m.failed && m.text.some(Boolean)).slice(-6)
    .map(m => `${m.from === 'you' ? 'Author' : 'Co-writer'}: ${wordsOf(m).slice(0, 1_500)}`)
  const context = [
    known.length > 0 && `<known>${known.join('; ')}</known>`,
    talk.length > 0 && `<before>\n${talk.join('\n')}\n</before>`,
    ...sections.map((s, i) => `<section id="S${i + 1}"${s.id === ANSWERS ? ' about="what the author answered when asked"' : ''}>\n${s.text}\n</section>`),
  ].filter(Boolean).join('\n\n')
  return { context, sections }
}

/** Takes an answer apart. What doesn't rest on the author's own words is left out, whatever the AI makes of it. */
export function toldIn(reply: string, sections: { id: string; path: string[]; text: string }[]): { facts: BibleFact[]; asks: Unclear[]; clear: boolean } {
  const all = objectsIn(reply)
  // From where the author begins to wonder, nothing they say can become true by this.
  const maybe = sections.map(s => ({ text: bare(s.text), from: bare(s.text.slice(0, wondersAt(s.text) ?? s.text.length)).length, ever: wondersAt(s.text) !== undefined }))
  const wondering = (o: Loose) => {
    const quote = bare(line(o.q, 200))
    return maybe.some(m => m.ever && quote && m.text.indexOf(quote) >= m.from)
  }
  const facts = factsIn(all.map(o => JSON.stringify(wondering(o) ? { ...o, sure: 'proposed', as: 'hypothesis' } : o)).join('\n'), sections).flatMap(f => {
    if (f.quote) return [f]
    // “Yes” is too short to be looked for, but it can be all they said.
    const all = sections.find(s => s.id === f.section)!.text.trim()
    return bare(all).length <= 5 ? [{ ...f, quote: all }] : []
  })
  const asks = all.flatMap(o => (line(o.ask, 300) ? [{ question: line(o.ask, 300) }] : [])).slice(0, 3)
  return { facts, asks, clear: all.length > 0 }
}
