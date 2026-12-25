'use client'

import { useCallback } from 'react'
import { notify, notifyDone } from '@/components/ui/toast'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { locate, uid } from '@/utils/text'
import type { Fact, Project } from '@/utils/types'

/** The author's yes or no on something the Story Brain noticed. */
export function useFacts(project: Project) {
  const app = useApp()

  const keep = useCallback(
    (fact: Fact) => {
      let next: Fact = { ...fact, status: 'canon' }
      if (fact.entity.startsWith('new:')) {
        const name = fact.entity.slice(4)
        const id = uid(name.toLowerCase())
        const chapter = locate(project, fact.scene)?.chapterNo ?? 1
        app(
          library.entityPut({
            project: project.id,
            entity: {
              id,
              kind: 'character',
              name,
              aliases: [],
              role: 'New character',
              summary: '',
              traits: [],
              appears: [chapter],
            },
          }),
        )
        next = { ...next, entity: id, text: `${name} first appears in chapter ${chapter}.` }
      }
      app(library.factPut({ project: project.id, fact: next }))
      notifyDone('Saved to your story', () =>
        app(library.factPut({ project: project.id, fact })),
      )
    },
    [app, project],
  )

  const drop = useCallback(
    (fact: Fact) => {
      app(library.factRemoved({ project: project.id, id: fact.id }))
      notify('Removed', () =>
        app(library.factPut({ project: project.id, fact })),
      )
    },
    [app, project.id],
  )

  return { keep, drop }
}
