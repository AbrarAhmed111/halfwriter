'use client'

import { useSearchParams } from 'next/navigation'
import { TabRow } from '@/components/shell/tab-row'
import { anyConnected } from '@/store/aisSlice'
import { useProject, useStore } from '@/store/hooks'
import type { Project } from '@/utils/types'

const tabs = [
  { id: 'contradictions', label: 'Contradictions' },
  { id: 'knowledge', label: 'Who knows what' },
  { id: 'opinion', label: 'Opinion' },
  { id: 'repetition', label: 'Repetition' },
  { id: 'pacing', label: 'Pacing' },
] as const
type View = (typeof tabs)[number]['id']

/** The one asked for, or the first that has something to show: without an AI, that is one that doesn't need it. */
export const viewOf = (asked: string | null, project: Pick<Project, 'issues' | 'checked'>, connected: boolean): View =>
  tabs.find(t => t.id === asked)?.id ??
  (connected || project.checked || project.issues.some(i => i.status === 'open') ? 'contradictions' : 'repetition')

export function useCheckView() {
  const project = useProject()!
  const connected = useStore(s => anyConnected(s.ais))
  return viewOf(useSearchParams().get('view'), project, connected)
}

/** The ways a whole story can be looked at. */
export function CheckTabs() {
  const project = useProject()!
  const view = useCheckView()
  return (
    <TabRow
      label="Ways to check your story"
      current={view}
      className="mt-4"
      tabs={tabs.map(t => ({
        ...t,
        href: `/projects/${project.id}/continuity?view=${t.id}`,
      }))}
    />
  )
}
