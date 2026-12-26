'use client'

import { useMemo } from 'react'
import { Toggle } from '@/components/ui/bits'
import { desk } from '@/store/deskSlice'
import { useApp, usePrefs, useStore } from '@/store/hooks'
import type { Place } from '@/utils/text'
import type { Project } from '@/utils/types'
import { LastRead } from '@/components/story/last-read'
import { contextFor } from './context'

const groups = [
  'This page',
  'People and places',
  'Story so far',
  'Your rules',
] as const

/** Everything the co-writer sees before it writes, and the off switches. */
export function Reads({ project, place }: { project: Project; place: Place }) {
  const app = useApp()
  const { reach, contextOff } = usePrefs()
  const last = useStore(s => s.memory.runs[project.id]?.[0])
  const pieces = useMemo(
    () => contextFor(project, place.scene.id, reach),
    [project, place.scene.id, reach],
  )
  return (
    <>
      <p className="-mt-2 text-md text-ink-2">
        Before it writes a word, it picks what matters from these parts of your
        story. Turn off anything you’d rather keep to yourself.
      </p>
      <div className="-mx-2 mt-5 max-h-[52vh] space-y-5 overflow-y-auto px-2">
        {last && (
          <section>
            <h3 className="text-sm font-semibold text-ink-3">Last time</h3>
            <LastRead run={last} />
          </section>
        )}
        {groups.map(g => {
          const mine = pieces.filter(p => p.group === g)
          if (!mine.length) return null
          return (
            <section key={g}>
              <h3 className="mb-1 text-sm font-semibold text-ink-3">{g}</h3>
              {mine.map(p => (
                <div key={p.id} className="flex items-center gap-4 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{p.name}</p>
                    {p.detail && (
                      <p className="truncate text-sm text-ink-3">{p.detail}</p>
                    )}
                  </div>
                  <Toggle
                    label={p.name}
                    on={!contextOff.includes(p.id)}
                    onChange={() => app(desk.contextToggled(p.id))}
                  />
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </>
  )
}
