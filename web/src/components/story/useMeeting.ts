import { useSyncExternalStore } from 'react'
import { askThem } from '@/living/run'

/** Characters who are answering right now. Kept here and not on the page, because they go on when it is closed. */
const answering = new Set<string>()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach(hear => hear())
const listen = (hear: () => void) => {
  listeners.add(hear)
  return () => void listeners.delete(hear)
}

/** Whether the character in this talk is answering, on whichever page they were asked. */
export const useAnswering = (key: string) => useSyncExternalStore(listen, () => answering.has(key), () => false)

/** Asks a character something, unless they are still answering. */
export function meet(key: string, ...asked: Parameters<typeof askThem>) {
  if (answering.has(key)) return
  answering.add(key)
  tell()
  void askThem(...asked).finally(() => {
    answering.delete(key)
    tell()
  })
}
