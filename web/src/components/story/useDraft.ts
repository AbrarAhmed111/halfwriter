import { useCallback, useReducer } from 'react'
import { useStore } from '@/store/hooks'

/** Questions typed and not sent, for as long as the tab is open. */
const drafts = new Map<string, string>()

/** What is being typed in one conversation. It is still there when the panel or the page is opened again. */
export function useDraft(project: string, talk: string) {
  const owner = useStore(s => s.memory.owner)
  const key = `${owner ?? ''}/${project}/${talk}`
  const [, draw] = useReducer((n: number) => n + 1, 0)
  const set = useCallback(
    (text: string) => {
      if (text) drafts.set(key, text)
      else drafts.delete(key)
      draw()
    },
    [key],
  )
  return [drafts.get(key) ?? '', set] as const
}
