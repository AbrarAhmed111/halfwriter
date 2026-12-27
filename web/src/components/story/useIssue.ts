'use client'

import { useCallback } from 'react'
import { notify, notifyDone } from '@/components/ui/toast'
import { namedIn } from '@/memory/chunks'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import type { Issue, IssueStatus, Project } from '@/utils/types'

const said: Record<Exclude<IssueStatus, 'open'>, string> = {
  ignored: 'Okay, I won’t bring it up again',
  intentional: 'Got it, that’s on purpose',
  'canon-updated': 'Your story notes are updated',
  fixed: 'Fixed',
}

/** Settles a conflict the way the author chose, with a way back. */
export function useIssue(project: Project) {
  const app = useApp()
  return useCallback(
    (issue: Issue, status: IssueStatus) => {
      const set = (to: IssueStatus) =>
        app(library.issueSet({ project: project.id, id: issue.id, status: to }))
      const factId = `canon-${issue.id}`
      const old = project.facts.find(
        f => !issue.note && f.status === 'conflict' && f.scene === issue.earlier.scene && issue.earlier.mark.includes(f.quote.slice(0, 12)),
      )
      set(status)
      if (status === 'canon-updated') {
        if (old)
          app(library.factPut({ project: project.id, fact: { ...old, status: 'retconned' } }))
        app(
          library.factPut({
            project: project.id,
            fact: {
              id: factId,
              entity: old?.entity ?? namedIn(project.entities, issue.canon)[0] ?? '',
              text: issue.canon,
              status: 'canon',
              scene: issue.now.scene,
              quote: issue.now.mark,
              confidence: 1,
            },
          }),
        )
      }
      if (status === 'open') return
      const say = status === 'ignored' ? notify : notifyDone
      say(said[status], () => {
        set('open')
        if (status === 'canon-updated') {
          app(library.factRemoved({ project: project.id, id: factId }))
          if (old) app(library.factPut({ project: project.id, fact: old }))
        }
      })
    },
    [app, project],
  )
}
