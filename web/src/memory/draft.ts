import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { apart } from '@/components/write/history'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { chapterWords, chaptersOf, escape, locate, toHtml, toParagraphs, toPlain } from '@/utils/text'
import type { Draft, Message, Project, Scene } from '@/utils/types'
import { bring } from './bring'
import type { Gathered } from './gather'
import { slipNote, slips } from './guard'

/**
 * New text for the book that the author asked for in a conversation. It stands in the answer first, and only becomes
 * part of the story when they say so.
 */

/** Goes on after the last draft, instead of writing it another way. */
const ONWARD = /\b(?:continue|carry on|go on|keep (?:going|writing)|next|more|rest|finish)\b/i
const ANOTHER = /\b(?:again|instead|redo|differently|another|rewrite|version|shorter|longer)\b/i

/** The words of a draft that the author hasn't put in the book, when the new one goes on after it. */
export function draftBefore(before: Message[], scene: string, question: string): string[] {
  if (!ONWARD.test(question) || ANOTHER.test(question)) return []
  const parts: string[][] = []
  for (const m of [...before].reverse()) {
    if (m.from === 'you') continue
    if (m.draft?.state !== 'open' || m.draft.scene !== scene) break
    parts.unshift(m.text)
  }
  return parts.flat().filter(Boolean)
}

/** The story with the chapter in it that is only being thought of, so that all that is planned for it is found. */
function withChapter(project: Project, { scene, fresh }: Draft): Project {
  if (!fresh || locate(project, scene)) return project
  const last = project.parts.length - 1
  const blank: Scene = { id: scene, title: 'Scene 1', html: '', words: 0, place: '', who: [], when: '', status: 'outline' }
  return {
    ...project,
    parts: project.parts.map((p, i) => (i === last
      ? { ...p, chapters: [...p.chapters, { id: `${scene}-chapter`, title: 'Untitled chapter', summary: '', goal: 2400, scenes: [blank] }] }
      : p)),
  }
}

/** Fewer words than this and a chapter says nothing about how long the author's chapters are. */
const WHOLE = 400

function sizeOf(project: Project, chapter: number) {
  const all = chaptersOf(project).map(chapterWords)
  const others = all.filter((n, i) => n >= WHOLE && i !== chapter - 1)
  const usual = others.length ? Math.round(others.reduce((a, b) => a + b, 0) / others.length / 100) * 100 : 0
  return [
    usual > 0 && `The author’s other chapters have about ${usual} words each. A whole chapter should come near that, or be longer when what happens in it needs the room.`,
    `This chapter has ${all[chapter - 1] ?? 0} words so far.`,
  ].filter(Boolean).join(' ')
}

/** The most of an older talk that goes along, in letters. */
const TOLD = 12_000

/** What to read before writing: the page, the plan for this chapter, its people, and what the author told in the talk. */
export async function readFor(project: Project, draft: Draft, question: string, before: Message[]): Promise<Gathered> {
  const story = withChapter(project, draft)
  const at = locate(story, draft.scene)!
  const open = draftBefore(before, draft.scene, question)
  const mine = before.filter(m => m.from === 'you')
  const page = { before: [toPlain(at.scene.html), ...open].filter(Boolean).join('\n\n'), after: '' }
  // Who they talked about is who may be in it, though the pages haven't met them yet.
  const text = [...mine.slice(-6).map(m => m.text.join(' ').slice(0, 3_000)), question].join('\n').slice(-12_000)
  const read = await bring(story, { job: 'draft', scene: draft.scene, text, page })
  // The last exchanges are sent as they were. What was told before those would be lost.
  const { recent } = apart(before)
  const told = mine.filter(m => !recent.includes(m.id)).map(m => m.text.join('\n')).filter(t => t.length > 120).join('\n\n').slice(-TOLD)
  const more = [
    { id: 'size', name: 'How long chapters are', text: sizeOf(story, at.chapterNo), tier: 'scene' as const, score: 1, must: true },
    ...(told ? [{ id: 'told', name: 'What the author told you earlier in this conversation', text: told, tier: 'scene' as const, score: 0.97 }] : []),
  ]
  return { ...read, pieces: [...read.pieces.slice(0, 300 - more.length), ...more] }
}

/** A title that an AI put above the text all the same. */
const TITLE = /^(?:#{1,6}\s.*|\**\s*chapter\s+[\w-]+\s*(?:[:.–—-].{0,80})?\**)$/i

/** A draft as the paragraphs it would be in the book. */
export function proseOf(text: string[]) {
  const all = text.flatMap(t => t.split(/\n+/)).map(t => t.trim()).filter(Boolean)
  return TITLE.test(all[0] ?? '') ? all.slice(1) : all
}

/** Words between single stars are in italics. A break between scenes is stars too, and stays. */
const htmlOf = (paragraphs: string[]) =>
  paragraphs.map(p => (/^[*\s]+$/.test(p) ? toHtml([p]) : `<p>${escape(p).replace(/(?<![\w*])\*(\S(?:[^*]*[^\s*])?)\*(?![\w*])/g, '<em>$1</em>')}</p>`)).join('')

/** What the author should look at before they use it, or nothing. New names are no surprise in a new chapter. */
export function warningFor(project: Project, { scene }: Draft, text: string[]) {
  if (!locate(project, scene)) return undefined
  return slipNote(slips(project, scene, '', text.join('\n')).filter(s => s.kind === 'secret')) ?? undefined
}

/** Puts a draft behind the last words of its scene. Gives back whether it is there now. */
export function addDraft(id: string, draft: Draft, message: Message, settle: (state: Draft['state']) => void) {
  const { dispatch } = store
  const story = () => store.getState().library.projects[id] as Project | undefined
  const paragraphs = proseOf(message.text)
  if (!story() || !paragraphs.length) return
  if (draft.fresh && !locate(story()!, draft.scene)) {
    const parts = story()!.parts
    dispatch(library.chapterAdded({ project: id, part: parts[parts.length - 1].id, scene: draft.scene }))
  }
  const scene = locate(story()!, draft.scene)?.scene
  if (!scene) return notifyOops('That scene isn’t in your story anymore. You can still copy the text.')
  const was = scene.html
  // The editor leaves an empty paragraph behind the last one.
  const now = `${was.replace(/(?:<p>(?:\s|<br[^>]*>)*<\/p>\s*)+$/i, '')}${htmlOf(paragraphs)}`
  const file = (by: 'you' | 'ai', label: string, html: string) =>
    dispatch(library.snapshotTaken({ project: id, scene: draft.scene, by, label, html, ...(by === 'ai' && message.ai && { ai: message.ai }) }))
  if (toParagraphs(was).length && story()!.snapshots.find(s => s.scene === draft.scene)?.html !== was) file('you', 'Before the co-writer’s draft', was)
  dispatch(library.scenesWritten({ project: id, scenes: [{ id: draft.scene, html: now }] }))
  file('ai', 'Added the co-writer’s draft', now)
  settle('kept')
  notifyDone('It’s in your story now', () => {
    if (locate(story() ?? ({ parts: [] } as unknown as Project), draft.scene)?.scene.html !== now)
      return notify('You changed that scene since, so it stays. The version before is in its history.')
    dispatch(library.scenesWritten({ project: id, scenes: [{ id: draft.scene, html: was }] }))
    settle('open')
  })
}
