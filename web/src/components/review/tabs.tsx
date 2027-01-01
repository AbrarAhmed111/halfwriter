'use client'

import { useSearchParams } from 'next/navigation'
import { TabRow } from '@/components/shell/tab-row'
import { useProject } from '@/store/hooks'

const tabs = [
  { id: 'contradictions', label: 'Contradictions' },
  { id: 'knowledge', label: 'Who knows what' },
  { id: 'opinion', label: 'Opinion' },
  { id: 'repetition', label: 'Repetition' },
  { id: 'pacing', label: 'Pacing' },
] as const
type View = (typeof tabs)[number]['id']

export const viewOf = (params: { get: (name: string) => string | null }): View =>
  tabs.find(t => t.id === params.get('view'))?.id ?? 'contradictions'

/** The ways a whole story can be looked at. */
export function CheckTabs() {
  const project = useProject()!
  const view = viewOf(useSearchParams())
  return (
    <TabRow
      label="Ways to check your story"
      current={view}
      className="mt-4"
      tabs={tabs.map(t => ({
        ...t,
        href: `/projects/${project.id}/continuity${t.id === 'contradictions' ? '' : `?view=${t.id}`}`,
      }))}
    />
  )
}
