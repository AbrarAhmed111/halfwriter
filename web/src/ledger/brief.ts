import { aimOf } from '@/memory/ask'
import { chaptersOf } from '@/utils/text'
import type { Project, StoryEvent } from '@/utils/types'
import { ledgerOf, type Entry, type Ledger } from './ledger'
import { byAsk, mindAt, sharesWords } from './mind'
import { PAST, type Span } from './time'
import type { How, Reads, Stance } from './types'

export interface Knower {
  who: string
  /** Where in story time they come to know it. */
  since: Span
  how: How
  stance: Stance
  hides: boolean
}

/** The chapter that holds a point in story time. 0 is before the story, and undefined when nobody can say. */
export function chapterOf(ledger: Ledger, span: Span): number | undefined {
  if (span.hi <= PAST.hi) return 0
  if (span.hi - span.lo >= 1) return undefined
  return ledger.places.find(p => p.span.lo - 0.01 <= span.hi && span.hi <= p.span.hi + 0.01)?.chapter
}
/** The chapter in which readers first learn of it. */
export const toldIn = (ledger: Ledger, item: Entry) => ledger.places.find(p => p.scene.id === item.told[0])?.chapter ?? 0

/** Everyone who knows of something, and since when. Whoever never comes to know it isn't in it. */
export function knowersOf(ledger: Ledger, item: Entry): Knower[] {
  const all = new Map<string, Knower>()
  const add = (k: Knower) => {
    const was = all.get(k.who)
    if (!was || k.since.hi < was.since.hi) all.set(k.who, k)
  }
  for (const h of item.present) if (h.as !== 'unaware' && item.kind === 'event') add({ who: h.who, since: item.span, how: h.as === 'did' ? 'lived' : 'saw', stance: 'knows', hides: false })
  if (item.self && item.truth === 'true') for (const who of item.about) add({ who, since: item.span, how: 'lived', stance: 'knows', hides: false })
  for (const k of ledger.knowings) {
    if (k.item !== item.id || k.stance === 'unaware') continue
    add({ who: k.who, since: k.span, how: k.how, stance: k.stance, hides: k.hides })
    if (k.hides) all.get(k.who)!.hides = true
  }
  return [...all.values()].sort((a, b) => a.since.hi - b.since.hi)
}

/** Everything that happens on the pages, in the order it happens, for the timeline. */
export function eventsIn(project: Project, reads: Reads): (StoryEvent & { scene: string; quote: string; when: string })[] {
  const ledger = ledgerOf(project, reads)
  const order = new Map(ledger.places.map((p, i) => [p.scene.id, i]))
  return ledger.items
    .filter(i => i.kind === 'event' && i.truth === 'true')
    // What happens at the same time stays in the order it is told.
    .map((item, n) => ({ item, n }))
    .sort((a, b) => a.item.span.hi - b.item.span.hi || order.get(a.item.told[0])! - order.get(b.item.told[0])! || a.n - b.n)
    .map(({ item }) => {
      const no = chapterOf(ledger, item.span)
      return {
        id: item.id, title: item.text, detail: '', day: '', place: '', chapter: toldIn(ledger, item), who: item.about, scene: item.told[0], quote: item.quote,
        when: no === undefined ? 'Earlier, not said when' : no ? `Chapter ${no}` : 'Before the story',
      }
    })
}

const MOST = 14
const KNOWS = /\b(?:know|knows|knew|known|aware|find(?:s)? out|found out|learn(?:s|ed)?|told|tell|secret|suspect|believe)/i

/** Asks what led up to something. A clue never says what it is a clue to, so no search for words finds it. */
const CLUES = /\b(?:clues?|hints?|foreshadow\w*|signs?|giveaways?|gives? (?:it )?away|plant(?:s|ed)|set up|careful reader|pistas?|indices?|hinweise?)\b/i

/** What the record says about a question of the author's: when it happened, when readers learn it, and who knows it since when. */
export function recordFor(project: Project, reads: Reads, ask: string): string {
  const ledger = ledgerOf(project, reads)
  if (!ledger.items.length) return ''
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'someone'
  const people = project.entities.filter(e => e.kind === 'character')
  const named = new Set(aimOf(project, ask, 1).who)
  const at = (span: Span) => {
    const no = chapterOf(ledger, span)
    return no === undefined ? 'earlier, not said when' : no ? `chapter ${no}` : 'before the story'
  }
  const near = byAsk(ledger.items, ask).map((i, n) => ({ i, worth: sharesWords(i.text, ask) * 2 + i.about.filter(a => named.has(a)).length - n / 1_000 }))
    .filter(x => x.worth > 0.5).sort((a, b) => b.worth - a.worth).slice(0, MOST).map(x => x.i)
  const lines = near.map(item => {
    const knowers = knowersOf(ledger, item).map(k => `${nameOf(k.who)} (${at(k.since)}${k.stance === 'knows' ? '' : `, only ${k.stance} it`}${k.hides ? ', keeps it secret' : ''})`)
    const truth = item.truth === 'claimed' ? ` [only claimed${item.by ? ` by ${nameOf(item.by)}` : ''}]` : item.truth === 'false' ? ' [not true]' : ''
    return `- [${item.told[0]}] ${item.text}${truth}. ${item.kind === 'event' ? 'Happens' : 'So since'}: ${at(item.span)}. Readers learn it: chapter ${toldIn(ledger, item)}. Known to: ${item.common ? 'everyone' : knowers.join('; ') || 'nobody the pages name'}.`
  })
  const parts = lines.length ? [lines.join('\n')] : []
  if (CLUES.test(ask) && named.size) {
    const before = Number(/\bbefore chapter\s+(\d+)/i.exec(ask)?.[1] ?? Infinity)
    const small = ledger.items.filter(i => i.about.some(a => named.has(a)) && toldIn(ledger, i) < before)
      .sort((a, b) => toldIn(ledger, a) - toldIn(ledger, b)).slice(0, 60)
    if (small.length) parts.push(`Every small thing the pages have shown about them, in the order readers see it. Some may be clues:\n${small.map(i => `- [${i.told[0]}] chapter ${toldIn(ledger, i)}: ${i.text} (“${i.quote}”)`).join('\n')}`)
  }
  // “What does she know in chapter 4?” is answered for that very moment.
  const no = Number(/\bchapter\s+(\d+)/i.exec(ask)?.[1] ?? 0)
  const who = people.find(p => named.has(p.id))
  if (who && KNOWS.test(ask)) {
    const scenes = chaptersOf(project)[no - 1]?.scenes
    const { known, dark } = mindAt(project, reads, who, scenes?.length ? { at: { scene: scenes[scenes.length - 1].id, edge: 'end' } } : {})
    const when = scenes?.length ? `at the end of chapter ${no}` : 'at the last moment on the page'
    const list = (all: { id: string; text: string }[]) => byAsk(all, ask).slice(0, 25).map(k => `- ${k.text}`).join('\n')
    // A belief isn't knowledge, and a claim isn't the truth.
    const sure = (k: (typeof known)[number]) => {
      const truth = ledger.byId.get(k.id)?.truth ?? 'true'
      const said = [k.stance !== 'knows' && `only ${k.stance} it`, truth === 'claimed' && `heard it as a claim, which may be wrong`, truth === 'false' && 'it isn’t true'].filter(Boolean)
      return { id: k.id, text: said.length ? `${k.text} (${said.join(', ')})` : k.text }
    }
    if (known.length) parts.push(`${who.name} knows or believes ${when}:\n${list(known.map(sure))}`)
    const kept = dark.filter(d => d.why !== 'others')
    if (kept.length) parts.push(`${who.name} doesn't know ${when}, or the pages don't say:\n${list(kept)}`)
  }
  return parts.join('\n\n').slice(0, 14_000)
}
