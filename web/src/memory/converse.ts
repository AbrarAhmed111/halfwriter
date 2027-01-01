import { tellProblem } from '@/components/settings/problem'
import { notifyDone } from '@/components/ui/toast'
import { asksToChange, asksToSave, asksToWrite, asksWhatChanged, draftFor, goesOnAbout, lastChanged, onlyAsks, refusesToWrite, tellsMore, wantsWritten, wishesOf } from '@/components/write/asks'
import { agreedTo, agrees, asksToRework, asksWhere, claimsSaved, placeOf, promisesPage, rootOf, unclaimed } from '@/components/write/follow'
import { takeCites } from '@/components/write/context'
import { apart, askedOf, historyOf, present } from '@/components/write/history'
import { anyConnected } from '@/store/aisSlice'
import { CHAT, liveKey, memory } from '@/store/memorySlice'
import store from '@/store/store'
import { clip } from '@/utils/cowriter'
import { countWords, locate, toPlain, uid } from '@/utils/text'
import type { Done, Draft, Message, Note, PageChange, Project, Reading } from '@/utils/types'
import { compose, WriterError, type Job } from '@/utils/writer'
import { bring } from './bring'
import type { Gathered } from './gather'
import { readingOf, type Given } from './reading'

/**
 * Talking with the co-writer, wherever it happens. An answer belongs to its conversation and not to a page, so it
 * goes on when the panel is closed or another page is opened.
 */

/** The chat beside the page is a conversation like any other, one for each story. */
export { CHAT }
const CHAT_TITLE = 'Chat beside your page'

/** Asked about a quote or about the open scene, this looks for what doesn't fit the story. */
export const CHECK = 'Does this fit the rest of my story?'
/** The same question in other words. It gets a careful check of the page, not a chat about it. */
const CHECKS = /^does (?:this|the)(?: (scene|chapter|passage|page))? (?:fit|match|agree)(?: with)? the rest of (?:my|the) (?:story|book)\??$/i

const GO_ON = 'Go on exactly where you stopped. Don’t repeat anything, don’t start over, and say nothing about the break.'

/** Puts what was just typed into the story. The writing page sets it, because only it has the editor. */
export const onPage = { save: () => {} }

/** An answer without the lines that ask for changes, or the start of one still on its way in. */
export const readable = (text: string) => text.replace(/^[ \t]*(?:@@.*|@$)\n?/gm, '')

export interface Where {
  project: string
  talk: string
}
/** Works out what was read, once the server has said what it passed on. */
type Reader = (given: Given) => Reading
interface Run {
  control: AbortController
  /** Puts what there is so far into the conversation. */
  keep: (cut: NonNullable<Message['cut']>) => void
}

const runs = new Map<string, Run>()
/** How to take back what an answer changed, the last change last, for as long as the app is open. */
const undos = new Map<string, { undo: () => void; items: number[] }[]>()

const storyOf = (id: string) => store.getState().library.projects[id] as Project | undefined
export const talkOf = ({ project, talk }: Where) => store.getState().memory.talks[project]?.find(t => t.id === talk)
const messageOf = (at: Where, id: string) => talkOf(at)?.messages.find(m => m.id === id)
export const putMessage = (at: Where, message: Message) => store.dispatch(memory.told({ ...at, message }))
const paragraphs = (text: string) => text.trim().split(/\n+/)

/** How often an AI is asked for the rest of a draft by itself. Each time brings about 2,000 words. */
const ROUNDS = 6
/** The line an AI ends with when a draft isn't finished. */
const UNFINISHED = /^\s*@@.*"more"\s*:\s*true/m

/** What the browser is about to lose with the page. Runs before the conversations are saved for the last time. */
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => runs.forEach(run => run.keep('lost')), { capture: true })

/** Runs `next` once for each picture on the screen, however fast the words come. */
function paced(next: () => void) {
  let waiting = false
  return () => {
    if (waiting) return
    waiting = true
    const run = () => {
      waiting = false
      next()
    }
    // A page nobody looks at draws no pictures.
    if (typeof requestAnimationFrame === 'undefined' || document.hidden) setTimeout(run, 250)
    else requestAnimationFrame(run)
  }
}

export function stop(at: Where) {
  const key = liveKey(at.project, at.talk)
  const run = runs.get(key)
  if (!run) return
  runs.delete(key)
  run.keep('stopped')
  run.control.abort()
}

/** A question, with what it is about and the scene that was open. */
interface Asked {
  question: string
  /** It only wants to be told something, so nothing may change. */
  told?: boolean
  about?: string
  scene: string
}
/** Prepares a request. `written` is what a draft has so far. */
type Prepare = (project: Project, reads: (by: Reader) => void, written: string[]) => Promise<Job>

/**
 * Gets an answer and shows it as it comes. `base` is what an answer that goes on already has, and `was` how it stood
 * before, for when nothing more comes.
 */
async function answer(at: Where, base: Message, { question, told, about, scene }: Asked, job: Prepare, was?: Message) {
  const { owner } = store.getState().memory
  const key = liveKey(at.project, at.talk)
  const control = new AbortController()
  let raw = ''
  /** What a draft has from earlier rounds. */
  let written = base.draft ? base.text.filter(Boolean) : []
  const came = () => Boolean(raw.trim()) || written.length > base.text.filter(Boolean).length
  let ai = base.ai
  let reader: Reader | undefined
  let given: Given | undefined
  let ended = false
  let stage = 'Finding what matters in your story'

  /** Somebody else's stories may be on the desk by now, or this one deleted. */
  const here = () => store.getState().memory.owner === owner && Boolean(storyOf(at.project)) && Boolean(talkOf(at))
  const made = (last: boolean): Message => {
    const project = storyOf(at.project)!
    if (base.draft) {
      const text = [...written, ...paragraphs(readable(raw)).filter(Boolean)]
      return { ...base, ...(ai && { ai }), text: text.length ? text : [''] }
    }
    const { text: clean, cites, refs } = takeCites(readable(raw), project)
    const seen = last && given ? reader?.(given) : undefined
    const some = <T>(a: T[] | undefined, b: T[] | undefined) => {
      const all = [...new Set([...(a ?? []), ...(b ?? [])])]
      return all.length ? all : undefined
    }
    const more = {
      ...(ai && { ai }),
      ...(base.notes && { notes: base.notes }),
      ...(some(base.refs, last ? refs : []) && { refs: some(base.refs, last ? refs : []) }),
      ...(base.found && { found: base.found }),
      ...(base.done && { done: base.done }),
      ...(base.pages && { pages: base.pages }),
      // An answer that goes on was read for when it began.
      ...((base.read ?? seen) && { read: base.read ?? seen }),
    }
    return { id: base.id, from: 'ai', text: joined(base.text, clean), cites: some(base.cites, last ? cites : []) ?? [], ...more }
  }
  const show = paced(() => {
    if (ended) return
    if (!here()) return control.abort()
    store.dispatch(memory.liveSet({ ...at, live: { message: made(false), stage: raw.trim() || came() ? '' : stage } }))
  })
  /** The last of it. */
  const end = (message: () => Message) => {
    if (ended) return
    // First, so that a mistake in it can still be told instead of leaving the chat busy for good.
    const whole = here() && message()
    ended = true
    if (runs.get(key)?.control === control) runs.delete(key)
    if (!whole) return
    putMessage(at, whole)
    store.dispatch(memory.liveSet(at))
  }
  const partly = (cut: Message['cut']) => (): Message => (was && !came() ? was : { ...made(true), ...(cut && { cut }) })
  runs.set(key, {
    control,
    keep: cut => (cut === 'lost' ? here() && putMessage(at, partly(cut)()) : end(partly(cut))),
  })
  store.dispatch(memory.liveSet({ ...at, live: { message: base, stage } }))

  try {
    const project = storyOf(at.project)!
    const once = () => compose(() => job(storyOf(at.project) ?? project, by => (reader = by), written), {
      project: at.project,
      signal: control.signal,
      onText: (soFar, by) => {
        raw = soFar
        ai = by ?? ai
        show()
      },
      onStage: (next, failed) => {
        stage = !failed ? 'Asking AI' : next.provider === failed.provider ? 'No answer yet. Trying again' : 'No answer yet. Asking another AI'
        show()
      },
      onRead: g => (given = g),
    })
    let got = await once()
    if (base.draft) {
      // A chapter is longer than one answer may be, so the rest is asked for until it is whole.
      for (let round = 1; got && !ended && (got.cut || UNFINISHED.test(got.text)) && round < ROUNDS; round++) {
        const more = paragraphs(readable(got.text)).filter(Boolean)
        if (!more.length) break
        written = [...written, ...(got.cut ? trimmed(more) : more)]
        raw = ''
        got = await once()
      }
      if (!got || ended) return end(partly('stopped'))
      raw = got.text
      ai = got.ai ?? ai
      const whole = !(got.cut || UNFINISHED.test(got.text))
      const { warningFor } = await import('./draft')
      return end(() => {
        const message = partly(whole ? undefined : 'length')()
        // An AI may still say no. That is an answer, and no text for the book.
        if (countWords(message.text.join(' ')) < 120 && refusesToWrite(message.text.join(' '))) return { ...message, draft: undefined }
        const warning = warningFor(storyOf(at.project)!, message.draft!, message.text)
        return { ...message, draft: { ...message.draft!, ...(warning && { warning }) } }
      })
    }
    if (!got || ended) return end(partly('stopped'))
    raw = got.text
    ai = got.ai ?? ai
    // The chat hands new text for the book over. One that says it can't is not the last word on it.
    const wanted = told || onlyAsks(question) ? undefined : wantsWritten(raw) ?? (refusesToWrite(readable(raw)) ? { wish: '' } : undefined)
    if (wanted && here()) {
      const chat = present(talkOf(at)!.messages)
      const mine = chat.findIndex(m => m.id === base.id) - 1
      const before = chat.slice(0, Math.max(0, mine))
      const draft = whereTo(at, question, before, { open: scene, quote: about, chapter: wanted.chapter })
      if (draft) {
        const { noticedIn } = await import('@/told/find')
        // Stopped while that was loading.
        if (ended) return
        const news = base.found || mine < 0 ? undefined : noticedIn(raw, chat[mine], before, talkOf(at)!.messages.filter(m => m.gone))
        ended = true
        if (runs.get(key)?.control === control) runs.delete(key)
        return write(at, { ...base, text: [''], draft, ...(news && { found: { ...news, state: 'open' as const } }) }, { question, about, scene }, before, wanted.wish)
      }
    }
    // A plain question wants an answer. Some models change something anyway, most of all right after they did.
    const chats = at.talk === CHAT && !told && !onlyAsks(question)
    // Some models say that they will rewrite the page and forget the line that makes it happen.
    const promised = chats && !/^\s*@@/m.test(raw) && promisesPage(raw) ? placeOf(storyOf(at.project)!, scene, question, raw) : undefined
    const changes = chats && (Boolean(promised) || /^\s*@@/m.test(raw))
    const edits = changes ? await import('./edits') : undefined
    const all = edits?.splitEdits(raw).asks ?? []
    const saves = !told && asksToSave(question)
    const find = !told && !onlyAsks(question) && /^\s*@@.*"told"/m.test(raw) ? await import('@/told/find') : undefined
    const forPages = promised && !edits!.isWondering(question) ? [{ do: 'page', ...promised, ...(promised.chapter && { scene: '' }), wish: readable(raw) }] : all.filter(a => a.do === 'page')
    const run = forPages.length ? await import('@/edit/run') : undefined
    end(() => {
      const chat = present(talkOf(at)!.messages)
      const mine = chat.findIndex(m => m.id === base.id) - 1
      const news = base.found || mine < 0 ? undefined : find?.noticedIn(raw, chat[mine], chat.slice(0, mine), talkOf(at)!.messages.filter(m => m.gone))
      const message: Message = {
        ...partly(got.cut ? 'length' : undefined)(),
        ...(news && { found: { ...news, state: 'open' as const, ...(saves && { saving: true }) } }),
      }
      // It can't save anything itself, so it mustn't say that it did.
      if (!news && !saves && !message.done?.length && claimsSaved(message.text.join('\n'))) {
        const root = mine < 0 ? undefined : agrees(question) ? rootOf(chat.slice(0, mine))?.asked : chat[mine]
        const tells = root && !root.about && !onlyAsks(root.text.join('\n')) && tellsMore(root.text.join('\n'))
        const text = unclaimed(message.text)
        if (tells && !message.found) return { ...message, text: text.length ? text : ['Look over what I’d save from that.'], found: { points: [], of: [root.id], state: 'open' } }
        if (!message.found) return { ...message, text: [...text, 'Nothing was saved. Tell me what to save, and it goes into your Story Bible.'] }
      }
      if (!edits) return message
      const done = [...(message.done ?? [])]
      const from = done.length
      // What was only told has its own card, so it isn't asked about twice.
      const forNotes = all.filter(a => a.do !== 'page' && a.do !== 'told' && (!news || !['add', 'change', 'bond'].includes(String(a.do)) || asksToChange(question, [])))
      if (forNotes.length && edits.isWondering(question))
        done.push({ ask: '{}', text: 'Nothing was changed in your notes, because you were only wondering. Tell me to change it and I will.', failed: true })
      else if (forNotes.length) {
        const made = edits.makeEdits(at.project, forNotes, false, names => asksToChange(question, names))
        if (made.undo) remember(at, base.id, made.undo, made.done.flatMap((d, i) => (d.failed || d.asks ? [] : [from + i])))
        done.push(...made.done)
      }
      // These only suggest, so wondering aloud may bring some up.
      const pages: PageChange[] = [...(message.pages ?? [])]
      if (run) {
        onPage.save()
        const before = chat.slice(0, Math.max(0, mine))
        for (const wish of wishesOf(storyOf(at.project)!, forPages, { q: question, chat: before, quote: about, open: scene })) {
          try {
            const edit = run.startEdit(at.project, { mode: 'deep', scenes: wish.scenes ?? [wish.scene], wish: wish.wish, asked: true, second: false })
            if (edit) pages.push({ edit, scene: wish.scene, ask: wish.ask })
            else done.push({ ask: wish.ask, text: 'That scene is still empty, so there’s nothing to change', failed: true })
          } catch (error) {
            console.error('The scene could not be changed:', error)
            done.push({ ask: wish.ask, text: 'Something went wrong with the change to the scene. Ask me again.', failed: true })
          }
        }
      }
      const text = message.text.some(Boolean) || !pages.length ? message.text : ['Here is what I’d change in the scene.']
      return { ...message, text, ...(done.length && { done }), ...(pages.length && { pages }) }
    })
    if (here()) void takeUp(at, base.id, saves).catch(error => console.error('What the author told was not taken up:', error))
  } catch (error) {
    if (control.signal.aborted) return end(partly('stopped'))
    if (!(error instanceof WriterError)) console.error('The co-writer could not answer:', error)
    // Half an answer is worth more than none.
    if (came()) return end(partly('lost'))
    const passing = !(error instanceof WriterError) || error.passing
    if (was) {
      // What was there stays, and going on can be tried again.
      end(() => was)
      return tellProblem(error)
    }
    end(() => ({ id: base.id, from: 'ai', cites: [], text: [error instanceof WriterError ? error.message : 'Something went wrong. Try again.'], failed: true, passing }))
  }
}

/** Works out what the author told, and saves it when they asked for that themselves. */
async function takeUp(at: Where, id: string, saves: boolean) {
  const answered = messageOf(at, id)
  if (!answered || (!answered.found && !saves)) return
  const run = await import('@/told/run')
  if (saves) {
    // “Save this” is the answer to a card that is still waiting for one.
    const chat = present(talkOf(at)!.messages)
    const mine = chat.findIndex(m => m.id === id) - 1
    const waiting = chat.slice(Math.max(0, mine - 8), Math.max(0, mine)).reverse().find(m => m.found?.state === 'open')
    if (waiting) await run.save(at, waiting.id)
    else if (!answered.found && mine >= 0 && !answered.done?.some(d => !d.failed)) {
      const before = tellsMore(chat[mine].text.join('\n')) ? undefined : (rootOf(chat.slice(0, mine))?.asked ?? chat.slice(0, mine).reverse().find(m => m.from === 'you'))
      putMessage(at, { ...answered, found: { points: [], of: [...(before ? [before.id] : []), chat[mine].id], state: 'open', saving: true } })
    }
  }
  if (messageOf(at, id)?.found?.state === 'open') await run.look(at, id)
}

/** Puts the rest of an answer behind its beginning. Words that go on in the same paragraph stay in it. */
function joined(before: string[], more: string) {
  const next = paragraphs(more)
  if (!before.some(Boolean)) return next
  if (!next.some(Boolean)) return before
  const last = before[before.length - 1]
  const apart = /^\s*\n/.test(more) || /^(?:[-*•]|\d+[.)])\s/.test(next[0]) || /[:]$/.test(last)
  return apart ? [...before, ...next] : [...before.slice(0, -1), `${last} ${next[0]}`, ...next.slice(1)]
}

/** Up to its last whole sentence, so what follows has a clean place to begin. */
export function trimmed(text: string[]) {
  const all = text.filter(Boolean)
  const last = all[all.length - 1] ?? ''
  if (/[.!?…:]["”’')\]]*$/.test(last)) return all
  const whole = last.match(/^.*[.!?…]["”’')\]]*(?=\s)/)?.[0]
  if (whole) return [...all.slice(0, -1), whole]
  return all.length > 1 && last.length < 400 ? all.slice(0, -1) : all
}

/** What to read for a question asked in a conversation so far. */
async function jobFor(at: Where, project: Project, scene: string, question: string, about: string | undefined, before: Message[], reads: (by: Reader) => void) {
  const { seeking } = await import('./ask')
  const read = await bring(project, {
    job: at.talk === CHAT ? 'chat' : 'plan',
    scene,
    text: about ? `${question} ${about}` : seeking(project, question, before),
    ask: question,
    talk: { id: at.talk, ...apart(before) },
  })
  reads(given => readingOf(project, read.pages, given))
  return read
}

/** Said next to a message that would otherwise be read on its own, far below the talk it belongs to. */
const goesOn = (topic: string) =>
  `\n\n(This goes on about your last answer, to “${clip(topic, 300)}”. Give that answer again the way the author wants it now. Nothing in the story or the notes is to be changed.)`

/** What was said so far. Beside the page, that includes what became of every change to it. */
const said = (at: Where, before: Message[]) =>
  at.talk === CHAT ? { history: historyOf(before, store.getState().edits.docs, storyOf(at.project)), pages: true, tells: true, writes: true } : { history: historyOf(before, {}, storyOf(at.project)), tells: true, writes: true }

/** Where new text goes that the author asks for. */
function whereTo(at: Where, q: string, before: Message[], more: { open: string; quote?: string; chapter?: number }) {
  const project = storyOf(at.project)
  return project && draftFor(project, { q, before, ...more })
}

/** Has new text for the book written into an answer. */
async function write(at: Where, base: Message, asked: Asked, before: Message[], wish = '') {
  await answer(at, base, asked, drafting(at, base.draft!, asked, before, wish))
  if (messageOf(at, base.id)?.found?.state === 'open') void takeUp(at, base.id, false).catch(error => console.error('What the author told was not taken up:', error))
}

const drafting = (at: Where, draft: Draft, { question, about }: Asked, before: Message[], wish = ''): Prepare => {
  let read: Promise<Gathered> | undefined
  return async (project, _, written) => {
    // Every round is for the same page, which nothing was added to yet.
    read ??= import('./draft').then(m => m.readFor(project, draft, question, before))
    const text = `${askedOf(question, about).slice(0, 58_000)}\n\n(It is for chapter ${draft.chapter}.)`
    return { task: 'draft', text, ...(wish && { idea: wish }), context: written.join('\n\n').slice(-120_000), read: await read, history: historyOf(before, {}, project) }
  }
}

/** Puts a draft into the story, because the author said so. */
export async function keepDraft(at: Where, id: string) {
  const { addDraft } = await import('./draft')
  // Typing the story doesn't have yet would be lost.
  onPage.save()
  const message = messageOf(at, id)
  if (message?.draft?.state !== 'open') return
  addDraft(at.project, message.draft, message, state => {
    const now = messageOf(at, id)
    if (now?.draft) putMessage(at, { ...now, draft: { ...now.draft, state } })
  })
}

/**
 * Does what the author's words settle by themselves: a yes to what was offered, a plain request to reword a chapter,
 * or where something was saved. Gives back whether it did. Everything else is for the co-writer.
 */
function settle(at: Where, base: Message, typed: string, before: Message[], open: string): boolean {
  const last = before[before.length - 1]
  const say = (text: string, more: Partial<Message> = {}) => {
    putMessage(at, { ...base, text: [text], ...more })
    return true
  }
  if (asksWhere(typed) && last?.from === 'ai') {
    const { found } = last
    if (found?.saved?.length) return say(`It’s in your Story Bible, under ${[...new Set(found.saved.map(s => s.title))].join(', ')}.`)
    if (found?.state === 'open') return say('It isn’t saved yet. It waits for your answer above.')
    if (!found && !last.done?.length && claimsSaved(last.text.join('\n'))) return say('Nowhere yet. I said it was saved, and that was wrong. Say “yes” and I’ll save it to your Story Bible.')
    return false
  }
  const agreed = agrees(typed) ? agreedTo(before) : undefined
  if (agreed?.do === 'card') {
    void import('@/told/run').then(run => run.save(at, agreed.id)).catch(error => console.error('It could not be saved:', error))
    return say('I’m on it. What goes into your Story Bible shows above.')
  }
  if (agreed?.do === 'save') {
    say('I’m going through what you told me. What goes into your Story Bible shows below.', { found: { points: [], of: [agreed.asked.id], state: 'open', saving: true } })
    void takeUp(at, base.id, false).catch(error => console.error('What the author told was not taken up:', error))
    return true
  }
  // A draft that isn't in the book yet is what “this chapter” means then, and only the co-writer can tell.
  if (at.talk !== CHAT || last?.draft?.state === 'open' || !(agreed || asksToRework(typed))) return false
  // Without an AI, the usual way says so and helps to connect one.
  if (!anyConnected(store.getState().ais)) return false
  const question = askedOf(agreed ? agreed.asked.text.join('\n') : typed)
  const project = storyOf(at.project)!
  const place = placeOf(project, open, question, agreed?.answer)
  if (!place) return false
  const where = place.chapter ? `chapter ${place.chapter}` : 'the open scene'
  say(`I’m working on ${where}. Each change shows below, and nothing in your story moves until you use it.`)
  void rework(at, base.id, place, question, agreed?.answer ?? '', open)
  return true
}

/** Has a scene or a whole chapter worked over, without asking the co-writer first whether it should be. */
async function rework(at: Where, id: string, { chapter, scene }: { chapter?: number; scene: string }, question: string, answer: string, open: string) {
  const set = (more: Partial<Message>) => {
    const message = messageOf(at, id)
    if (message && !message.gone) putMessage(at, { ...message, ...more })
  }
  const { owner } = store.getState().memory
  try {
    const run = await import('@/edit/run')
    // Cleared, asked again or signed out while that was loading.
    if (store.getState().memory.owner !== owner || !storyOf(at.project) || !messageOf(at, id) || messageOf(at, id)?.gone) return
    onPage.save()
    const [wish] = wishesOf(storyOf(at.project)!, [{ do: 'page', ...(chapter ? { chapter } : { scene }), wish: answer }], { q: question, chat: [], open })
    const edit = run.startEdit(at.project, { mode: 'deep', scenes: wish.scenes ?? [wish.scene], wish: wish.wish, asked: true, second: false })
    set(edit ? { pages: [{ edit, scene: wish.scene, ask: wish.ask }] } : { text: [`${chapter ? `Chapter ${chapter}` : 'That scene'} is still empty, so there’s nothing to change.`] })
  } catch (error) {
    console.error('The page could not be changed:', error)
    set({ text: ['Something went wrong with that change. Try again.'], failed: true, passing: true })
  }
}

/** Asks the co-writer something. With `again`, the question takes the place of an earlier one and all that followed. */
export function ask(at: Where, asked: string, { about, scene, again }: { about?: string; scene?: string; again?: string } = {}) {
  const typed = asked.trim()
  const story = storyOf(at.project)
  if (!typed || !story) return
  stop(at)
  const quote = again ? messageOf(at, again)?.about : about
  if (!talkOf(at)) store.dispatch(memory.talkPut({ project: at.project, talk: { id: at.talk, title: at.talk === CHAT ? CHAT_TITLE : clip(typed, 70), messages: [], at: Date.now() } }))
  if (again) store.dispatch(memory.untold({ ...at, from: again }))
  const before = present(talkOf(at)?.messages ?? [])
  const open = scene ?? story.current
  putMessage(at, { id: uid('msg'), from: 'you', text: [typed], cites: [], ...(quote && { about: quote }) })
  // What was changed is known, so nobody has to ask an AI to remember it.
  const last = at.talk !== CHAT || quote || !asksWhatChanged(typed) ? undefined : lastChanged(before)
  if (last) {
    const back = last.undone || (!last.pages?.length && last.done?.every(d => d.undone || d.failed || d.asks || d.declined))
    return putMessage(at, {
      id: uid('msg'), from: 'ai', cites: [], recalls: last.id,
      text: [back ? 'This is what I changed. You took it back, so none of it counts.' : 'This is what I did last, word for word.'],
    })
  }
  const base: Message = { id: uid('msg'), from: 'ai', text: [''], cites: [] }
  if (!quote && settle(at, base, typed, before, open)) return
  putMessage(at, base)
  // Names picked with @ are only names to everyone else.
  const question = askedOf(typed)
  if (asksToWrite(typed, before) && !CHECKS.test(question)) {
    // What was just typed is what the draft goes on from.
    onPage.save()
    const draft = whereTo(at, typed, before, { open, quote })
    if (draft) {
      const message = { ...base, draft }
      putMessage(at, message)
      return void write(at, message, { question, about: quote, scene: open }, before)
    }
  }
  const topic = at.talk === CHAT && !quote ? goesOnAbout(typed, before) : undefined
  void answer(at, base, { question, told: Boolean(topic), about: quote, scene: open }, async (project, reads) => {
    const place = locate(project, open)
    const check = at.talk === CHAT ? question.match(CHECKS) : null
    const chapter = check?.[1]?.toLowerCase() === 'chapter'
    const passage = quote || (chapter ? place?.chapter.scenes : place && [place.scene])?.map(s => toPlain(s.html)).join('\n').trim()
    if (check && passage) {
      const read = await bring(project, { job: 'check', scene: open, text: passage })
      if (place) {
        const n = place.chapterNo
        const whole = !quote && passage.length <= 60_000 && (chapter || place.chapter.scenes.length === 1)
        // The page goes along as the text to check, so the server doesn't count it among what was read.
        reads(given => {
          const reading = readingOf(project, read.pages.filter(p => p.chapter !== n), given)
          return { ...reading, [whole ? 'full' : 'part']: [n] }
        })
      }
      return { task: 'check', text: passage.slice(0, 60_000), read }
    }
    const read = await jobFor(at, project, open, question, quote, before, reads)
    return { task: at.talk === CHAT ? 'chat' : 'plan', text: `${askedOf(typed, quote).slice(0, 60_000)}${topic ? goesOn(topic) : ''}`, read, ...said(at, before), ...(topic && { pages: false }) }
  })
}

/** Has an answer that was cut off go on. */
export function goOn(at: Where, id: string, scene?: string) {
  const talk = talkOf(at)
  const chat = present(talk?.messages ?? [])
  const index = chat.findIndex(m => m.id === id)
  const story = storyOf(at.project)
  if (index < 1 || !story) return
  stop(at)
  const { cut: _, ...half } = chat[index]
  const base: Message = { ...half, text: trimmed(half.text) }
  const asked = chat[index - 1]
  const question = askedOf(asked.text.join('\n'))
  if (base.draft) {
    const wanted = { question, about: asked.about, scene: scene ?? story.current }
    return void answer(at, base, wanted, drafting(at, base.draft, wanted, chat.slice(0, index - 1)), chat[index])
  }
  void answer(at, base, { question, told: !asked.about && Boolean(goesOnAbout(question, chat.slice(0, index - 1))), about: asked.about, scene: scene ?? story.current }, async (project, reads) => {
    const before = chat.slice(0, index - 1)
    const read = await jobFor(at, project, scene ?? project.current, question, asked.about, before, reads)
    return { task: at.talk === CHAT ? 'chat' : 'plan', text: GO_ON, read, ...said(at, [...before, asked, base]) }
  }, chat[index])
}

function remember(at: Where, id: string, undo: () => void, items: number[]) {
  undos.set(id, [...(undos.get(id) ?? []), { undo, items }])
  notifyDone(items.length > 1 ? `${items.length} changes made` : 'Change made', () => takeBack(at, id))
}

export const canUndo = (id: string) => Boolean(undos.get(id)?.length)

/** Takes back the last changes an answer made, once, from wherever it was asked. */
export function takeBack(at: Where, id: string) {
  const all = undos.get(id)
  const last = all?.[all.length - 1]
  if (!last) return
  undos.set(id, all.slice(0, -1))
  last.undo()
  const message = messageOf(at, id)
  if (message) putMessage(at, { ...message, done: message.done?.map((d, i) => (last.items.includes(i) ? { ...d, undone: true } : d)) })
}

/** The author's yes or no to a change that waited for them. */
export async function settleChange(at: Where, id: string, index: number, yes: boolean) {
  const { asks: _, ...change } = messageOf(at, id)?.done?.[index] ?? ({} as Done)
  if (!change.ask) return
  const set = (to: Done) => {
    const message = messageOf(at, id)
    if (message) putMessage(at, { ...message, done: message.done?.map((d, i) => (i === index ? to : d)) })
  }
  if (!yes) return set({ ...change, declined: true })
  const { makeEdits } = await import('./edits')
  // Answered twice while that was loading.
  if (!messageOf(at, id)?.done?.[index]?.asks) return
  const { done, undo } = makeEdits(at.project, [JSON.parse(change.ask)], true)
  if (undo) remember(at, id, undo, [index])
  set({ ...done[0], ask: change.ask })
}

/** What the author made of something an answer suggested. */
export function settleNote(at: Where, id: string, note: Note) {
  // The answer may have changed since it was drawn.
  const message = messageOf(at, id)
  if (message) putMessage(at, { ...message, notes: message.notes?.map(n => (n.id === note.id ? note : n)) })
}

/** Whether an answer left something in the story, so asking again would hide what it did. */
export const leftSomething = (m: Message) =>
  Boolean(m.draft?.state === 'kept' || m.pages?.length || m.found?.saved?.length || m.done?.some(d => !d.failed && !d.asks && !d.declined && !d.undone && !m.undone) || m.notes?.some(n => n.settled === 'kept'))
