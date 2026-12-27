import { locate, scenesOf, toPlain } from '@/utils/text'
import type { Message, Project } from '@/utils/types'

/** A change to the pages, as the co-writer asked for it. Nothing in it can be trusted to be there. */
type Ask = Record<string, unknown>

/** More scenes than this at once and nobody can look them over. */
const MOST = 3
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** “What did you change?”, in any of the ways it is asked. It is answered from what is known, not from an AI's memory. */
const WHAT_CHANGED =
  /^(?:(?:so|and|but|ok|okay|wait|hey|sorry)[,\s]+)*(?:what(?: all| exactly)?|which (?:things?|parts?|words?|lines?)) (?:did|have|had|has) (?:you|u|it) (?:just |even |actually )?(?:chang|edit|updat|modif)(?:e|ed|ied|y)?(?: (?:exactly|there|here|now|just now|so far|(?:in|on|about|to) (?:it|there|(?:my|the|this) (?:story|scene|notes?|page|chapter))))*\s*[?.!]*$/i
export const asksWhatChanged = (q: string) =>
  WHAT_CHANGED.test(flat(q)) || /^(?:show me )?what(?:['’]?s| is| was| has)?(?: been)? (?:changed|different)(?: now)?\s*[?.!]*$/i.test(flat(q))

/** A plain question wants an answer. Some models change something anyway, most of all right after they did. */
export const onlyAsks = (q: string) =>
  /^(?:(?:so|and|but|ok|okay|wait)[,\s]+)*(?:what|why|who|whom|whose|when|where|which|how)\b[^.!?\n]*\?+$/i.test(flat(q)) &&
  !/^(?:\w+[,\s]+)*?(?:how about|what about|what if|why (?:not|don['’]?t (?:you|we|u)))\b/i.test(flat(q))

/** The last answer that changed something, or suggested to. */
export const lastChanged = (chat: Message[]) =>
  [...chat].reverse().find(m => m.pages?.length || m.done?.some(d => !d.failed))

/** The scene that some quoted words are from. The open one, when they could be from more than one. */
function sceneOf(project: Project, quote: string, open: string) {
  const words = flat(quote)
  if (!words) return
  const has = (html: string) => flat(toPlain(html)).includes(words)
  const here = locate(project, open)?.scene
  return here && has(here.html) ? open : scenesOf(project).find(s => has(s.html))?.id
}

export interface Wish {
  scene: string
  wish: string
  ask: string
}

/** Which scenes an answer wants changed, and how. The author's own words go along, so nothing is lost on the way. */
export function wishesOf(project: Project, asks: Ask[], { q, chat, quote, open }: { q: string; chat: Message[]; quote?: string; open: string }): Wish[] {
  const about = quote || [...chat].slice(-6).reverse().find(m => m.from === 'you' && m.about)?.about || ''
  const wishes: Wish[] = []
  for (const ask of asks) {
    if (ask.do !== 'page' || wishes.length >= MOST) continue
    const label = typeof ask.scene === 'string' ? ask.scene.replace(/^\s*\[|\]\s*$/g, '').trim() : ''
    const scene = locate(project, label) ? label : (sceneOf(project, about, open) ?? open)
    const said = typeof ask.wish === 'string' ? flat(ask.wish).slice(0, 1_200) : ''
    const wish = [said, `In the author’s own words: “${flat(q).slice(0, 700)}”`].filter(Boolean).join(' ')
    const twice = wishes.find(w => w.scene === scene)
    if (twice) twice.wish = `${said} ${twice.wish}`
    else wishes.push({ scene, wish, ask: JSON.stringify({ do: 'page', scene, wish: said }) })
  }
  return wishes
}
