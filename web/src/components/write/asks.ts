import { aimOf, numberIn } from '@/memory/ask'
import { chaptersOf, locate, scenesOf, toPlain, uid } from '@/utils/text'
import type { Draft, Message, Project } from '@/utils/types'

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
  if (answer.pages?.length || answer.done?.length || answer.draft) return
  const words = flat(q).replace(/^(?:(?:and|but|also|now|ok|okay|yes|please|pls|can you|could you|i want|i need)[,\s]+)+/i, '').replace(/(?:[\s,]+(?:please|pls|too|also))*[\s.!?]*$/i, '')
  if (!REST.test(words)) return
  const question = flat(asked.text.join(' '))
  if (TELLS.test(question) && !ON_WRITING.test(question)) return question
  // “With descriptions”, and then “shorter”.
  return goesOnAbout(question, before.slice(0, -2))
}

export const MANNERS = String.raw`(?:(?:please|pls|now|also|and|so|then|ok|okay|yes|yeah|hey|just|well|can you|can u|could you|would you|will you|i want you to|i want u to|i['’]?d like you to|i need you to|you can|let['’]?s|go ahead and)[,\s]+)*`
const CHANGES = String.raw`(?:add|create|delete|remove|rename|merge|combine|replace|update|correct|fix|edit|mark|drop|turn|give|get rid of|change(?! of\b)|set(?! in\b)|call(?! me\b| it\b)|make(?! no\b| sense\b| sure\b)|note down|write down)\b`
const REQUEST = new RegExp(`^${MANNERS}${CHANGES}`, 'i')
/** “Mara is 34 now, so update her age.” Without such a word it may be the story that is being told. */
const REQUEST_LATER = new RegExp(`[,;:]\\s+(?:and |then )?(?:so|please|so please)\\s+${CHANGES}`, 'i')
const GO_AHEAD = /^(?:(?:yes|yeah|yep|sure|ok|okay|please|pls)[,\s]+)*(?:do (?:it|that|this|so|both|all(?: of (?:it|them|that))?)|go ahead|go for it|make (?:the|that|those|these|both) changes?)(?:[,\s]+(?:please|pls|then|now))*$/i
const sentencesOf = (q: string) => q.split(/[.!?\n]+/).map(flat).filter(Boolean)
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u)

/**
 * Whether the author asks for a change themselves, going by their words and not by what a model makes of them.
 * `names` are of what would change: a request for one entry is no yes to changing another. When it can't be told, it
 * isn't one, so the worst that can happen is one question too many.
 */
export function asksToChange(q: string, names: string[]) {
  const wanted = new Set(names.flatMap(words).filter(w => w.length > 2 && w !== 'the'))
  return sentencesOf(q).some(s => {
    if (GO_AHEAD.test(s)) return true
    if (!REQUEST.test(s) && !REQUEST_LATER.test(s)) return false
    return !wanted.size || words(s).some(w => wanted.has(w)) || /\b(?:her|him|his|hers|it|its|them|their|this|that|they|both)\b/i.test(s)
  })
}

const THIS = '(?:all (?:of )?)?(?:this|that|it|these|those|them|the above|everything)(?: (?:information|info|details?|facts?|points?|explanation|part))?(?: (?:i (?:just )?(?:said|told you|explained|wrote)|above))?'
const BIBLE = '(?:my|the|her|his|their|our) (?:story(?: |-)?(?:bible|notes|memory)|bible|notes?|memory|(?:character )?(?:profile|details|entry|notes))'
/** The notes themselves, said without “my” too: “update story bible”. */
const NOTES = `(?:${BIBLE}|story(?: |-)?bible)`
const UPDATE = `(?:(?:updates?|updating) (?:${THIS} (?:in|on|to) )?(?:in |on |to )?|(?:save|add|put|note|write|record|store) (?:${THIS} )?(?:to|in|into) )${NOTES}`
const ENDING = '(?:[,\\s]+(?:please|pls|too|as well|now|for (?:me|later)))*$'
const SAVES = [
  `(?:save|remember|store|record|note(?: down)?|write down)\\s+${THIS}(?: (?:to|in|into|for|under) ${BIBLE})?`,
  `(?:add|put|keep|write)\\s+${THIS} (?:to|in|into|on|under) ${BIBLE}`,
  `(?:update|change|improve|complete|fill in|extend)\\s+(?:[^,;:]{1,60}['’]s?|${BIBLE.replace('|bible|', '|')}|my|the|her|his|their)?(?: ?(?:story bible|bible|character|details?|profile|entry|notes?|record|backstory|page))* (?:with|to include|using|from) ${THIS}`,
  // “Updates the story bible”, above all that is to go in, or after it.
  UPDATE,
].map(s => new RegExp(`^${MANNERS}${s}${ENDING}`, 'i'))

/** The same with what is to be saved in one sentence: “Mara is 34, so update the notes”, “update the notes: Mara is 34”. */
const SAVES_WITH = [
  new RegExp(`^${MANNERS}${UPDATE}(?:\\s*[:–—]\\s*| that )(?=\\S)`, 'i'),
  new RegExp(`[,;]\\s+(?:and |so |now |then )*(?:please )?${UPDATE}${ENDING}`, 'i'),
]

/** “Save this to my story bible.” That is a yes to saving what was said, so nobody has to be asked again. */
const isSaving = (sentence: string) => SAVES.some(r => r.test(sentence))
const savesWith = (sentence: string) => !isSaving(sentence) && SAVES_WITH.some(r => r.test(sentence)) && !/^(?:don['’]?t|do not|never)\b/i.test(sentence)
export const asksToSave = (q: string) => sentencesOf(q).some(s => isSaving(s) || savesWith(s))
/** Whether the message with that request also tells something itself. Otherwise it is about what was said before. */
export const tellsMore = (q: string) => {
  const all = sentencesOf(q)
  // However short it is, “Mara is 34” is what they want saved.
  return all.some(savesWith) || all.filter(s => !isSaving(s)).join(' ').split(' ').length > 4
}

/** Said before what is wanted, most of all after a misunderstanding. */
const AGAIN = String.raw`(?:(?:no|i (?:meant|mean|said|asked(?: you)?|want(?: you)?|need(?: you)?|told you)|(?:at ?least|atleast)|to|that you|you (?:should|must|have to|need to)|try to|help me(?: to)?|start(?: to)?|just)[,\s]+)*`
const PART = String.raw`(?:chapters?|scenes?|story|book|lines?|paragraphs?|prose|passage|draft|text)`
/** About the story, not a part of it. */
export const NOT_PROSE = /\b(?:summar\w*|synops[ie]s|outlines?|lists?|ideas?|bullet\w*|points|descriptions?|details|names?|titles?|feedback|opinion|review|critique|notes?|bible|memory|explanation|analysis|blurb|timeline|questions?|suggestions?|advice|tips|info(?:rmation)?|recap|table|report|email|query|profile|backstory)\b/i
const WRITES = [
  `(?:write|draft|compose|generate|create)\\b(?! (?:down|to my|about how)).{0,80}\\b${PART}\\b`,
  // “Can you write it?”, about what was just told.
  '(?:write|draft) (?:it|this|that|them|more|everything|all of (?:it|this|that)|the rest|what (?:happens|comes) next|what i (?:said|told you))(?: (?:in|into|for|as|all|out|now|please|pls|then|fully|completely|properly)\\b.{0,60})?$',
  `(?:continue|finish|complete|carry on with|go on with|extend)\\s+(?:(?:writing|with)\\s+)?(?:the |this |my |our |rest of |that )*(?:next |current |whole |open )*(?:${PART})(?:\\s+(?:\\d+|three|two|one|four|five|six|seven|eight|nine|ten))?\\b`,
  `(?:give|provide|show|send|make|tell|get)\\s+(?:me\\s+|us\\s+)?(?:with\\s+)?(?:the |a |my )*(?:rest|next|remaining|full|whole|entire|complete|continuation|prose)\\b.{0,30}\\b(?:chapters?|scenes?|lines?|paragraphs?|prose)\\b`,
].map(s => new RegExp(`^${MANNERS}${AGAIN}${MANNERS}${s}`, 'i'))
/** The same in the languages asked for most. What can't be told for sure goes to the co-writer, who may still write. */
const WRITES_ELSEWHERE = /^\W*(?:(?:por favor|s['’]il (?:te|vous) pla[iî]t|bitte|per favore|puedes|peux-tu|pouvez-vous|kannst du|puoi|você pode|pode)[,\s]+)*(?:escr[ií]b(?:e|ir|eme|a)|redacta|écri(?:s|re|vez)|rédige|schreibe?n?|escrev(?:a|er)|scriv(?:i|ere)|continúa|continue[rz]?|continua)(?!\p{L})(?=.{0,60}(?<!\p{L})(?:cap[ií]tulo|escena|chapitre|scène|kapitel|szene|cena|capitolo|scena)(?!\p{L}))(?!.*(?<!\p{L})(?:resum\p{L}*|résum\p{L}*|zusammenfassung|riassunto|lista|liste|ideas?|idées?|ideen|títulos?|titres?|titel)(?!\p{L}))/iu
/** After a draft, these few words want the next part of it. */
const GOES_ON = new RegExp(`^${MANNERS}(?:continue|go on|keep (?:going|writing)|carry on|(?:write |some )?more|next|the rest|and then|what(?:['’]s| is| happens| comes) next)(?:[,\\s]+(?:please|pls|now|it|writing))*[\\s.?!]*$`, 'i')

/**
 * Whether the author plainly asks for new text for the book. It is then written right away. Anything less plain goes
 * to the co-writer, who can still have it written.
 */
export function asksToWrite(q: string, before: Message[] = []) {
  const last = before[before.length - 1]
  if (last?.from === 'ai' && last.draft && GOES_ON.test(flat(q))) return true
  if (onlyAsks(q) || asksToSave(q)) return false
  // What is to happen in it often follows, and may be about anything.
  return sentencesOf(q.split(':')[0]).some(s => WRITES_ELSEWHERE.test(s) || (!NOT_PROSE.test(s) && WRITES.some(r => r.test(s))))
}

/** An answer that turns the author down, though anything they ask for can be written. */
export const refusesToWrite = (text: string) =>
  text.length < 700 &&
  /\b(?:can(?:no|['’])t|can not|won['’]t|will not|unable to|not able to|not allowed to|don['’]t)\s+(?:\w+\s+){0,2}(?:write|provide|generate|produce|draft|compose|create|give)\b[^.!?\n]{0,60}\b(?:prose|chapters?|scenes?|passages?|text|lines|story|book|manuscript)\b/i.test(text)

/** What an answer wants written, from its line. Nothing in it can be trusted to be there. */
export function wantsWritten(raw: string): { chapter?: number; wish: string } | undefined {
  for (const [, line] of raw.matchAll(/^[ \t]*@@[ \t]*(\{.*)$/gm)) {
    if (!/"do"\s*:\s*"write"/.test(line)) continue
    try {
      const { chapter, wish } = JSON.parse(line.slice(0, line.lastIndexOf('}') + 1)) as Ask
      const n = Number(chapter)
      return { ...(Number.isInteger(n) && n > 0 && { chapter: n }), wish: typeof wish === 'string' ? flat(wish).slice(0, 1_900) : '' }
    } catch {
      return { wish: '' }
    }
  }
}

/** Where new text goes: the chapter the author names, or else the one they have open. */
export function draftFor(project: Project, { q, open, quote, chapter, before = [] }: {
  q: string; open: string; quote?: string; chapter?: number; before?: Message[]
}): Draft | undefined {
  const chapters = chaptersOf(project)
  const at = locate(project, (quote && sceneOf(project, quote, open)) || open) ?? locate(project, project.current)
  const here = at?.chapterNo ?? chapters.length
  const last = before[before.length - 1]
  // Going on with a draft stays with that draft, wherever the author has gone since.
  if (last?.draft && !/\bchapters?\b/i.test(q) && !chapter && (locate(project, last.draft.scene) || last.draft.fresh))
    return { scene: last.draft.scene, chapter: last.draft.chapter, ...(last.draft.fresh && { fresh: true }), state: 'open' }
  const said = numberIn(q)
  const beyond = (said && said > chapters.length) || (/\bnext chapter\b/i.test(q) && here >= chapters.length)
  const n = beyond ? chapters.length + 1 : said ?? aimOf(project, q, here).chapters[0] ?? chapter ?? here
  if (n > chapters.length || !chapters.length) return { scene: uid('scene'), chapter: chapters.length + 1, fresh: true, state: 'open' }
  const { scenes } = chapters[n - 1]
  if (n === here && at && (quote || !toPlain(at.scene.html) || !/\bchapters?\b/i.test(q))) return { scene: at.scene.id, chapter: n, state: 'open' }
  const written = [...scenes].reverse().find(s => toPlain(s.html))
  return { scene: (written ?? scenes[0]).id, chapter: n, state: 'open' }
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
  /** All scenes of the chapter, when it is for the whole of it. */
  scenes?: string[]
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
    const number = Number(ask.chapter)
    const whole = !locate(project, label) && Number.isInteger(number) ? chaptersOf(project)[number - 1]?.scenes.map(s => s.id) : undefined
    const first = whole?.find(id => toPlain(locate(project, id)!.scene.html)) ?? whole?.[0]
    const scene = first ?? (locate(project, label) ? label : (sceneOf(project, about, open) ?? open))
    const said = typeof ask.wish === 'string' ? flat(ask.wish).slice(0, 1_200) : ''
    const wish = [said, `In the author’s own words: “${flat(q).slice(0, 700)}”`].filter(Boolean).join(' ')
    const twice = wishes.find(w => w.scene === scene)
    if (twice) twice.wish = `${said} ${twice.wish}`
    else wishes.push({ scene, wish, ...(first && { scenes: whole }), ask: JSON.stringify({ do: 'page', ...(first ? { chapter: number } : { scene }), wish: said }) })
  }
  return wishes
}
