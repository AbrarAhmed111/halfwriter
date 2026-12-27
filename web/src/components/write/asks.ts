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

/** Asks to be told something, like a list or who someone is. */
const TELLS = /\b(?:list|show|tell|give|provide|name|names|summar\w+|recap|explain|describe|who|what|which|where|when|how many)\b/i
/** About how the writing is. Short words after that may well be meant for the page. */
const ON_WRITING = /\b(?:scenes?|pages?|passages?|paragraphs?|dialogue|prose|think|opinion|feedback|review|improve|better|change|rewrite|edit)\b/i
const INFO = 'descriptions?|details?|names?|ages?|roles?|jobs?|info(?:rmation)?|explanations?|examples?|reasons?|chapters?|numbers?|personalit(?:y|ies)|relation\\w*|backgrounds?|bios?|summar(?:y|ies)|intros?|introductions?'
/** What is left of a sentence that only makes sense after the answer before it. */
const REST = new RegExp(
  '^(?:' +
    [
      `(?:with|without|include|including|plus|add|give|also|need|want)\\b.{0,40}\\b(?:${INFO})(?: (?:too|also|please|of (?:each|all|them|everyone|every one)(?: of them)?|for (?:each|all|them|everyone)(?: of them)?))*`,
      `(?:(?:a )?(?:little|bit|few|some|more|less|fewer|short|brief|small) )+(?:${INFO})`,
      '(?:(?:make|keep) (?:it|that|this|the list) )?(?:a (?:bit|little) |much |even )?(?:shorter|longer|briefer|simpler|brief|short|more detailed|less detailed)',
      '(?:in|as) (?:a |an |one |two |three )?(?:short |simple |numbered |bulleted )?(?:table|list|bullets?|bullet points|points|order|alphabetical order|detail|sentences?|words?|lines?|paragraph)(?: each)?',
      '(?:only|just) (?:the )?(?:main|important|major|minor|names?|men|women|first|last|top)(?: (?:ones?|characters?|people|names?))?',
      '(?:all|every one|everyone|each)(?: of (?:them|it))?|again|go on|continue|more|the rest|and the (?:rest|others?)|others?',
    ].join('|') +
    ')$',
  'i',
)

/**
 * The question that a few words go on about: after “list all characters”, “with little descriptions” is about that
 * list. The scene that happens to be open has nothing to do with it, however much the words sound like an edit.
 */
export function goesOnAbout(q: string, before: Message[]): string | undefined {
  const [asked, answer] = before.slice(-2)
  if (asked?.from !== 'you' || answer?.from !== 'ai' || asked.about || answer.failed) return
  if (answer.pages?.length || answer.done?.length) return
  const words = flat(q).replace(/^(?:(?:and|but|also|now|ok|okay|yes|please|pls|can you|could you|i want|i need)[,\s]+)+/i, '').replace(/(?:[\s,]+(?:please|pls|too|also))*[\s.!?]*$/i, '')
  if (!REST.test(words)) return
  const question = flat(asked.text.join(' '))
  if (TELLS.test(question) && !ON_WRITING.test(question)) return question
  // “With descriptions”, and then “shorter”.
  return goesOnAbout(question, before.slice(0, -2))
}

/** The last answer that changed something, or suggested to. */
export const lastChanged = (chat: Message[]) =>
  [...chat].reverse().find(m => m.pages?.length || m.done?.some(d => !d.failed && !d.asks && !d.declined))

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
