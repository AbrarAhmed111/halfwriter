import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { Plan, Chapter, Project, Scene } from './types'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

export const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 9)}`

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
}

export const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const toHtml = (paragraphs: string[]) =>
  paragraphs.map(p => `<p>${escape(p)}</p>`).join('')

/** Paragraph HTML to plain paragraphs. */
export const toParagraphs = (html: string): string[] =>
  html
    .split(/<\/(?:p|h[1-6]|blockquote|li)>/)
    .map(chunk =>
      chunk
        .replace(/<br\s*\/?>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, m => ENTITIES[m] ?? m)
        .trim(),
    )
    .filter(Boolean)

export const toPlain = (html: string) => toParagraphs(html).join('\n\n')

/** The last lines of a passage, cut between sentences, in about this many letters at most. */
export function ending(paragraphs: string[], letters = 170): string[] {
  const kept: string[] = []
  let room = letters
  for (const line of [...paragraphs].reverse()) {
    if (line.length > room) break
    kept.unshift(line)
    room -= line.length
  }
  const last = paragraphs[paragraphs.length - 1]
  if (kept.length || !last) return kept
  // One long last paragraph: its closing sentences, or its closing words.
  const starts = [...last.matchAll(/[.!?][”’"')]*\s+/g)].map(m => m.index + m[0].length)
  const from = starts.find(at => last.length - at <= letters)
  return [from ? last.slice(from) : `…${last.slice(-letters).replace(/^\S*\s/, '')}`]
}

export const countWords = (text: string) =>
  text.trim() ? text.trim().split(/\s+/).length : 0

export const num = (n: number) => n.toLocaleString('en-US')

/** True only on the step that carries a count from under its goal to it or past it. */
export const crossed = (was: number, now: number, goal: number) =>
  goal > 0 && was < goal && now >= goal

export const chaptersOf = (project: Project): Chapter[] =>
  project.parts.flatMap(p => p.chapters).filter(c => !c.archived)

export const scenesOf = (project: Project): Scene[] =>
  chaptersOf(project).flatMap(c => c.scenes)

export interface Place {
  chapter: Chapter
  scene: Scene
  /** Position in the manuscript, counted from 1. */
  chapterNo: number
  sceneNo: number
}

export function locate(project: Project, sceneId: string): Place | null {
  const chapters = chaptersOf(project)
  for (let i = 0; i < chapters.length; i++) {
    const j = chapters[i].scenes.findIndex(s => s.id === sceneId)
    if (j >= 0) {
      return {
        chapter: chapters[i],
        scene: chapters[i].scenes[j],
        chapterNo: i + 1,
        sceneNo: j + 1,
      }
    }
  }
  return null
}

export const chapterWords = (chapter: Chapter) =>
  chapter.scenes.reduce((sum, s) => sum + s.words, 0)

export const projectWords = (project: Project) =>
  chaptersOf(project).reduce((sum, c) => sum + chapterWords(c), 0)

/** What the author has planned, in chapter order. What has no chapter yet comes last. */
export const plansOf = (project: Project): Plan[] =>
  [...(project.plans ?? [])].sort((a, b) => (a.chapter ?? Infinity) - (b.chapter ?? Infinity) || 0)

/** Chapters that already have prose in them. */
export const writtenChapters = (project: Project) =>
  chaptersOf(project).filter(c => chapterWords(c) > 0).length

export function ago(at: number, now = Date.now()) {
  const min = Math.round((now - at) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const hours = Math.round(min / 60)
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  const months = Math.round(days / 30)
  return `${months} ${months === 1 ? 'month' : 'months'} ago`
}

export const clock = (at: number) =>
  new Date(at).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })

/** Where a word starting with the query begins, so "ring" finds "rings" but not "spring". */
export function wordAt(text: string, query: string) {
  const q = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return q ? text.search(new RegExp(`(?<![\\p{L}\\p{N}])${q}`, 'iu')) : -1
}

/** What people call a character in passing: "Emily Carter" is Emily, "Old Fenn" is Fenn. */
export const firstName = (name: string) =>
  name.replace(/^(old|king|queen|prince|princess|lord|lady|sir|captain|dr)\.? /i, '').split(' ')[0]
