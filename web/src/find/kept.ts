import { useSyncExternalStore } from 'react'
import type { Done } from './replace'

export type Scope = 'scene' | 'chapter' | 'book'

/** What the panel is set to. Kept while it is closed, because opening a result on a phone closes it. */
export interface Kept {
  text: string
  words: string
  caps: boolean
  whole: boolean
  scope: Scope
  /** The last replacement, for as long as it can be taken back. */
  done: Done | null
  /** The new words no entry should take, so replacing one by one doesn’t ask every time. */
  refused: string
}

const blank: Kept = { text: '', words: '', caps: false, whole: false, scope: 'book', done: null, refused: '' }
let kept = blank
let story = ''
const listeners = new Set<() => void>()

export const getKept = () => kept

export function keep(change: Partial<Kept>) {
  kept = { ...kept, ...change }
  listeners.forEach(tell => tell())
}

const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

/** Another story starts with an empty panel. */
export function useKept(project: string) {
  if (story !== project) {
    story = project
    kept = blank
  }
  return useSyncExternalStore(listen, getKept, getKept)
}
