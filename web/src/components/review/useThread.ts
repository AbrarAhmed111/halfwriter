'use client'

import { useCallback } from 'react'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import type { Thread } from '@/utils/types'

/** Writes a thread the way it is now, and gives back a way to undo that. */
export function useThread(project: string) {
  const app = useApp()
  return useCallback(
    (now: Thread, was?: Thread) => {
      const put = (now?: Thread, was?: Thread) =>
        app(library.recordsPut({ project, puts: [{ list: 'threads', id: (now ?? was)!.id, was, now }] }))
      put(now, was)
      return () => put(was, now)
    },
    [app, project],
  )
}
