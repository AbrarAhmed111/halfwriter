import { aimOf, numberIn } from '@/memory/ask'
import { chaptersOf, locate } from '@/utils/text'
import type { Message, Project } from '@/utils/types'
import { asksToSave, MANNERS, NOT_PROSE, onlyAsks, tellsMore } from './asks'

/**
 * What a few words of the author's settle, and what an answer says it does. An AI that says “I will rewrite it” or
 * “That is saved” may have done nothing, so neither is taken at its word.
 */

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
/** “This entire chaper” is about a chapter. */
const spelled = (text: string) => flat(text).replace(/\bcha(?:per|pte|ptr|ptor|ptar|tper|pater|pther|tpter)(s?)\b/gi, 'chapter$1')
const sentences = (text: string) => text.split(/(?<=[.!?…])\s+|\n+/).filter(s => s.trim())

/* A rewrite of the page */

const REWORKS = '(?:rewrite|re-write|rework|reword|rephrase|revise|simplify|polish|proofread|shorten|tighten|improve|edit)'
const ALL_OF = '(?:(?:all|everything|the whole|the entire) (?:of|in) )?'
const SCOPE = '(?:(?:this|the|my|current|open|whole|entire|full|complete) )*(?:chapter(?: (?:\\d{1,3}|[a-z]+(?= |$)))?|scene)'
const WORDING = '(?:english|language|wording|words?|vocabulary|sentences?|grammar|spelling|typos?|punctuation|prose|writing|tone|dialogues?|simpler|easier|plainer|shorter|longer)'
/** “Rewrite this chapter in simple words”. */
const REWORK = new RegExp(`^${MANNERS}(?:help me (?:to )?)?${REWORKS} ${ALL_OF}${SCOPE}\\b`, 'i')
/** “Make the English simpler in this chapter”. */
const RESTYLE = new RegExp(`^${MANNERS}(?:make|change|fix|correct|turn|keep|use|${REWORKS.slice(3, -1)})\\b(?=.*\\b${WORDING}\\b)(?=.*\\b${SCOPE}\\b)`, 'i')
const PART = /\b(?:chapters?|scenes?)\b/i

/** Whether the author plainly asks for a whole scene or chapter to be worded differently. */
export const asksToRework = (q: string) => {
  const text = spelled(q)
  return !onlyAsks(text) && !NOT_PROSE.test(text) && sentences(text).some(s => REWORK.test(s) || RESTYLE.test(s))
}

/** The chapter or the scene that a request is for. Nothing when it names more than one, or one that isn't there. */
export function placeOf(project: Project, open: string, q: string, answer = ''): { chapter?: number; scene: string } | undefined {
  const here = locate(project, open) ?? locate(project, project.current)
  if (!here) return
  const text = [q, answer].map(spelled).find(t => PART.test(t))
  if (!text || !/\bchapters?\b/i.test(text)) return { scene: here.scene.id }
  const named = aimOf(project, text, here.chapterNo).chapters
  const said = numberIn(text)
  if (named.length > 1 || (said && said > chaptersOf(project).length)) return
  const chapter = named[0] ?? here.chapterNo
  // “The scene in chapter 3” is the open one, as long as that is where the author is.
  if (chapter === here.chapterNo && /\bscene\b/i.test(text)) return { scene: here.scene.id }
  return { chapter, scene: chaptersOf(project)[chapter - 1].scenes[0]?.id ?? here.scene.id }
}

const DOING = '(?:now |also |just |gladly )?(?:rewrit|re-writ|rework|reword|rephras|revis|simplif|polish|proofread|shorten|tighten|improv|edit|chang|adjust|mak)\\w*\\b'
const PAGES = '(?=.*\\b(?:chapters?|scenes?|passages?|pages?|paragraphs?|prose|dialogue)\\b)'
const PROMISE = new RegExp(`\\b(?:i(?:['’]ll| will|['’]m going to| am going to|['’]m| am)|let me) ${DOING}${PAGES}`, 'i')
const OFFER = new RegExp(`\\b(?:i (?:can|could)|(?:shall|should|can|may) i|(?:want|like) me to) ${DOING}${PAGES}`, 'i')
const says = (text: string, test: RegExp) => sentences(text).some(s => test.test(flat(s)) && !NOT_PROSE.test(s))

/** An answer that says it changes the page. */
export const promisesPage = (text: string) => says(text, PROMISE)
const offersPage = (text: string) => promisesPage(text) || says(text, OFFER)

/* Saving */

const CLAIM = new RegExp(
  '^(?:(?:ok|okay|yes|sure|done|great|alright|got it)[,.!:]? )*(?:' +
    [
      '(?:that|this|it|everything|all of (?:it|that|this))(?:[\'’]s| is| has been| was)(?: now| all| already)? (?:saved|stored|recorded)(?: (?:now|to|in|into|under)\\b.*)?',
      '(?:i(?:[\'’]ve| have)? )?(?:now |just |already )?(?:saved|stored|recorded|added|updated|noted|put)\\b.*\\b(?:bible|notes|memory)\\b.*',
      '(?:i(?:[\'’]ve| have)? )?(?:now |just |already )?(?:saved|stored|recorded) (?:it|that|this|everything|all of (?:it|that|this))\\b.*',
      '(?:your|the) (?:story bible|bible|notes) (?:is|are|has been|have been)(?: now)? updated\\b.*',
      'saved',
    ].join('|') +
    ')[.!]*$',
  'i',
)
const claims = (sentence: string) => CLAIM.test(flat(sentence))
/** An answer that says something was saved. Only the browser saves, so it can't know. */
export const claimsSaved = (text: string) => sentences(text).some(claims)
/** An answer without that. */
export const unclaimed = (text: string[]) => text.map(t => sentences(t).filter(s => !claims(s)).join(' ')).filter(Boolean)

/** “Where?”, about what was just saved. */
export const asksWhere = (q: string) =>
  /^(?:(?:but|so|and|ok|okay)[,\s]+)*where(?:(?:['’]s| is| was| are| did| have| do)? (?:it|that|this|they|you|u|i)(?: (?:save|saved|put|add|added|see|find|store|stored))?(?: (?:it|that|this|them))?)?[\s?.!]*$/i.test(flat(q))

/* Yes */

const YES = /^(?:(?:yes|yeah|yea|yep|yup|ya|sure|ok|okay|okey|alright|please|pls|absolutely|definitely|of course|go ahead|go for it|do (?:it|that|this|so)|sounds good|perfect|correct|right)(?:[\s,.!]+|$))+$/i
export const agrees = (q: string) => YES.test(flat(q))
/** Words that are about what was said before them and tell nothing themselves. */
const leans = (q: string) => agrees(q) || asksWhere(q) || (asksToSave(q) && !tellsMore(q))

/** The message that a “yes” or “save it” goes back to, with what was answered since. */
export function rootOf(before: Message[]): { asked: Message; replies: Message[] } | undefined {
  const replies: Message[] = []
  for (let i = before.length - 1; i > 0; i -= 2) {
    const [asked, reply] = [before[i - 1], before[i]]
    if (asked.from !== 'you' || reply.from !== 'ai') return
    replies.push(reply)
    if (!leans(asked.text.join('\n'))) return { asked, replies }
  }
}

const settled = (m: Message) => Boolean(m.failed || m.draft || m.pages?.length || m.done?.length || (m.found && m.found.state !== 'nothing'))

/** What a bare “yes” sets going, when that is plain from what was said. Anything else is for the co-writer. */
export function agreedTo(before: Message[]): { do: 'page' | 'save'; asked: Message; answer: string } | { do: 'card'; id: string } | undefined {
  const last = before[before.length - 1]
  // With a question in it, the yes may be the answer to that.
  if (last?.found?.state === 'open' && !last.text.join(' ').includes('?')) return { do: 'card', id: last.id }
  const root = rootOf(before)
  if (!root || root.replies.some(settled)) return
  const question = root.asked.text.join('\n')
  const said = root.replies.map(r => r.text.join('\n'))
  const answer = said.find(offersPage)
  if (!root.asked.about && (answer || asksToRework(question))) return { do: 'page', asked: root.asked, answer: answer ?? '' }
  if (tellsMore(question) && (asksToSave(question) || (!onlyAsks(question) && said.some(claimsSaved)))) return { do: 'save', asked: root.asked, answer: '' }
}
