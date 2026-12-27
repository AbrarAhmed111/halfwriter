import { emptyProject } from '@/data'
import { toHtml } from '@/utils/text'
import type { Chapter, Entity, Project } from '@/utils/types'

/** A story with these scenes, one list of paragraphs for each, one to a chapter. */
export function bookOf(scenes: string[][], entities: Entity[] = []): Project {
  const base = emptyProject('book', 'A Book', '')
  const [blank] = base.parts[0].chapters
  const chapters = scenes.map((paragraphs, i): Chapter => ({
    ...blank, id: `c${i + 1}`, title: `Chapter ${i + 1}`,
    scenes: [{ ...blank.scenes[0], id: `s${i + 1}`, title: `Scene ${i + 1}`, html: toHtml(paragraphs), words: paragraphs.join(' ').split(/\s+/).length }],
  }))
  return { ...base, parts: [{ ...base.parts[0], chapters }], current: 's1', entities }
}

/** The same made-up numbers every time. */
export function dice(seed = 7) {
  let n = seed
  return (most: number) => {
    n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff
    return n % most
  }
}

/** A novel of about this many words, with ordinary words, rare words and talk. */
export function bigBook(words: number, chapters = 40): Project {
  const roll = dice()
  const little = 'the and a of to in he she it was had with on at for his her but not they'.split(' ')
  const rare = Array.from({ length: 9_000 }, (_, i) => {
    const part = (n: number) => 'bcdfglmnprstvz'[n % 14] + 'aeiou'[n % 5]
    return part(i) + part(Math.floor(i / 14)) + part(Math.floor(i / 196)) + 'rn'
  })
  const sentence = () => {
    const text = Array.from({ length: 5 + roll(18) }, () => (roll(100) < 55 ? little[roll(20)] : rare[Math.floor((roll(9_000) * roll(9_000)) / 9_000)])).join(' ')
    return `${text[0].toUpperCase()}${text.slice(1)}.`
  }
  const each = Math.round(words / chapters)
  return bookOf(Array.from({ length: chapters }, () => {
    const paragraphs: string[] = []
    for (let n = 0; n < each; ) {
      const text = Array.from({ length: 1 + roll(5) }, sentence).join(' ')
      paragraphs.push(roll(3) ? text : `“${text}” she said.`)
      n += text.split(' ').length
    }
    return paragraphs
  }))
}
