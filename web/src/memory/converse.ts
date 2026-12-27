import { notifyDone, notifyOops } from '@/components/ui/toast'
import { takeCites } from '@/components/write/context'
import { apart, askedOf, historyOf, present } from '@/components/write/history'
import { liveKey, memory } from '@/store/memorySlice'
import store from '@/store/store'
import { aiOf } from '@/utils/ais'
import { clip } from '@/utils/cowriter'
import { locate, toPlain, uid } from '@/utils/text'
import type { Done, Message, Note, Project, Reading } from '@/utils/types'
import { compose, WriterError, type Job } from '@/utils/writer'
import { bring } from './bring'
import { splitNotes } from './notes'
import { readingOf, type Given } from './reading'

/**
 * Talking with the co-writer, wherever it happens. An answer belongs to its conversation and not to a page, so it
 * goes on when the panel is closed or another page is opened.
 */

/** The chat beside the page is a conversation like any other, one for each story. */
export const CHAT = 'chat'
const CHAT_TITLE = 'Chat beside your page'

/** Asked about a quote or about the open scene, this looks for what doesn't fit the story. */
export const CHECK = 'Does this fit the rest of my story?'
/** The same question in other words. It gets a careful check of the page, not a chat about it. */
const CHECKS = /^does (?:this|the)(?: (scene|chapter|passage|page))? (?:fit|match|agree)(?: with)? the rest of (?:my|the) (?:story|book)\??$/i

const GO_ON = 'Go on exactly where you stopped. Don’t repeat anything, don’t start over, and say nothing about the break.'

/** An answer without the lines that ask for changes, or the start of one still on its way in. */
const readable = (text: string) => text.replace(/^[ \t]*(?:@@.*|@$)\n?/gm, '')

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
const put = (at: Where, message: Message) => store.dispatch(memory.told({ ...at, message }))
const paragraphs = (text: string) => text.trim().split(/\n+/)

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

/**
 * Gets an answer and shows it as it comes. `base` is what an answer that goes on already has, and `was` how it stood
 * before, for when nothing more comes.
 */
async function answer(at: Where, base: Message, question: string, job: (project: Project, reads: (by: Reader) => void) => Promise<Job>, was?: Message) {
  const { owner } = store.getState().memory
  const key = liveKey(at.project, at.talk)
  const control = new AbortController()
  let raw = ''
  let ai = base.ai
  let reader: Reader | undefined
  let given: Given | undefined
  let ended = false
  let stage = 'Finding what matters in your story'

  /** Somebody else's stories may be on the desk by now, or this one deleted. */
  const here = () => store.getState().memory.owner === owner && Boolean(storyOf(at.project)) && Boolean(talkOf(at))
  const made = (last: boolean): Message => {
    const project = storyOf(at.project)!
    const { text, notes } = at.talk === CHAT ? { text: raw, notes: [] } : splitNotes(raw)
    const { text: clean, cites, refs } = takeCites(readable(text), project)
    const seen = last && given ? reader?.(given) : undefined
    const some = <T>(a: T[] | undefined, b: T[] | undefined) => {
      const all = [...new Set([...(a ?? []), ...(b ?? [])])]
      return all.length ? all : undefined
    }
    const more = {
      ...(ai && { ai }),
      ...(some(base.notes, last ? notes : []) && { notes: some(base.notes, last ? notes : []) }),
      ...(some(base.refs, last ? refs : []) && { refs: some(base.refs, last ? refs : []) }),
      ...(base.done && { done: base.done }),
      // An answer that goes on was read for when it began.
      ...((base.read ?? seen) && { read: base.read ?? seen }),
    }
    return { id: base.id, from: 'ai', text: joined(base.text, clean), cites: some(base.cites, last ? cites : []) ?? [], ...more }
  }
  const show = paced(() => {
    if (ended) return
    if (!here()) return control.abort()
    store.dispatch(memory.liveSet({ ...at, live: { message: made(false), stage: raw.trim() ? '' : stage } }))
  })
  /** The last of it. */
  const end = (message: () => Message) => {
    if (ended) return
    ended = true
    if (runs.get(key)?.control === control) runs.delete(key)
    if (!here()) return
    put(at, message())
    store.dispatch(memory.liveSet(at))
  }
  const partly = (cut: Message['cut']) => (): Message => (was && !raw.trim() ? was : { ...made(true), ...(cut && { cut }) })
  runs.set(key, {
    control,
    keep: cut => (cut === 'lost' ? here() && put(at, partly(cut)()) : end(partly(cut))),
  })
  store.dispatch(memory.liveSet({ ...at, live: { message: base, stage } }))

  try {
    const project = storyOf(at.project)!
    const got = await compose(() => job(project, by => (reader = by)), {
      project: at.project,
      signal: control.signal,
      onText: (soFar, by) => {
        raw = soFar
        ai = by ?? ai
        show()
      },
      onStage: (next, failed) => {
        const { name } = aiOf(next.provider)
        stage = !failed ? `Asking ${name}` : next.provider === failed.provider ? `${name} couldn’t answer. Trying again` : `${aiOf(failed.provider).name} couldn’t answer. Asking ${name}`
        show()
      },
      onRead: g => (given = g),
    })
    if (!got || ended) return end(partly('stopped'))
    raw = got.text
    ai = got.ai ?? ai
    const asks = at.talk === CHAT && /^\s*@@/m.test(raw) ? await import('./edits') : undefined
    end(() => {
      const message = partly(got.cut ? 'length' : undefined)()
      if (!asks) return message
      if (asks.isWondering(question))
        return { ...message, done: [...(message.done ?? []), { ask: '{}', text: 'Nothing was changed, because you were only wondering. Tell me to change it and I will.', failed: true }] }
      const { done, undo } = asks.makeEdits(at.project, asks.splitEdits(raw).asks)
      const from = message.done?.length ?? 0
      if (undo) remember(at, base.id, undo, done.flatMap((d, i) => (d.failed || d.asks ? [] : [from + i])))
      return { ...message, done: [...(message.done ?? []), ...done] }
    })
  } catch (error) {
    if (control.signal.aborted) return end(partly('stopped'))
    // Half an answer is worth more than none.
    if (raw.trim()) return end(partly('lost'))
    if (!(error instanceof WriterError)) console.error('The co-writer could not answer:', error)
    const passing = !(error instanceof WriterError) || error.passing
    if (was) {
      // What was there stays, and going on can be tried again.
      end(() => was)
      return notifyOops(error instanceof WriterError ? error.message : 'Something went wrong. Try again.')
    }
    end(() => ({ id: base.id, from: 'ai', cites: [], text: [error instanceof WriterError ? error.message : 'Something went wrong. Try again.'], failed: true, passing }))
  }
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
  put(at, { id: uid('msg'), from: 'you', text: [typed], cites: [], ...(quote && { about: quote }) })
  const base: Message = { id: uid('msg'), from: 'ai', text: [''], cites: [] }
  put(at, base)
  // Names picked with @ are only names to everyone else.
  const question = askedOf(typed)
  void answer(at, base, question, async (project, reads) => {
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
    return { task: at.talk === CHAT ? 'chat' : 'plan', text: askedOf(typed, quote).slice(0, 60_000), read, history: historyOf(before) }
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
  void answer(at, base, question, async (project, reads) => {
    const before = chat.slice(0, index - 1)
    const read = await jobFor(at, project, scene ?? project.current, question, asked.about, before, reads)
    return { task: at.talk === CHAT ? 'chat' : 'plan', text: GO_ON, read, history: historyOf([...before, asked, base]) }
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
  if (message) put(at, { ...message, done: message.done?.map((d, i) => (last.items.includes(i) ? { ...d, undone: true } : d)) })
}

/** The author's yes or no to a change that waited for them. */
export async function settleChange(at: Where, id: string, index: number, yes: boolean) {
  const { asks: _, ...change } = messageOf(at, id)?.done?.[index] ?? ({} as Done)
  if (!change.ask) return
  const set = (to: Done) => {
    const message = messageOf(at, id)
    if (message) put(at, { ...message, done: message.done?.map((d, i) => (i === index ? to : d)) })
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
  if (message) put(at, { ...message, notes: message.notes?.map(n => (n.id === note.id ? note : n)) })
}

/** Whether an answer left something in the story, so asking again would hide what it did. */
export const leftSomething = (m: Message) =>
  Boolean(m.done?.some(d => !d.failed && !d.asks && !d.declined && !d.undone && !m.undone) || m.notes?.some(n => n.settled === 'kept'))
