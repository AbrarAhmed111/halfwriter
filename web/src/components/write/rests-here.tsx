'use client'

import { useMemo, useState } from 'react'
import { checkStory, stopCheck, touched } from '@/check/run'
import { useGo } from '@/components/shell/useGo'
import { Button } from '@/components/ui/button'
import { restsOn } from '@/ledger/after'
import { useReads } from '@/ledger/useReads'
import { anyConnected } from '@/store/aisSlice'
import { useStore } from '@/store/hooks'
import type { Project, Scene } from '@/utils/types'

const MOST = 5

/** What later pages take from the open scene, and a check of this scene alone against the rest. */
export function RestsHere({ project, scene }: { project: Project; scene: Scene }) {
  const reads = useReads(project.id)
  const go = useGo(project.id)
  const connected = useStore(s => anyConnected(s.ais))
  const check = useStore(s => s.desk.checks[project.id])
  const [all, setAll] = useState(false)
  const list = useMemo(() => restsOn(project, reads, scene.id), [project, reads, scene.id])
  const changed = useMemo(() => Boolean(project.checked?.read) && touched(project).includes(scene.id), [project, scene.id])
  const canCheck = connected && changed
  if (!list.length && !canCheck) return null
  return (
    <section>
      <h3 className="mb-2.5 font-bold">If you change this scene</h3>
      {list.length > 0 && (
        <>
          <p className="mb-2 text-sm text-ink-3">Later pages rest on it. Look at them too.</p>
          <ul className="-mx-2">
            {(all ? list : list.slice(0, MOST)).map(r => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.scene, r.quote)} className="block w-full rounded p-2 text-left hover:bg-desk-soft">
                  <span className="block text-ink-2">{r.on}</span>
                  <span className="tnum block text-sm text-ink-3">{r.text} in chapter {r.chapter}</span>
                </button>
              </li>
            ))}
          </ul>
          {list.length > MOST && (
            <button type="button" aria-expanded={all} onClick={() => setAll(a => !a)} className="mt-1 text-sm font-semibold text-ink-2 hover:text-ink">
              {all ? 'Show less' : `Show all ${list.length}`}
            </button>
          )}
        </>
      )}
      {canCheck && (
        <div className="mt-3">
          {check
            ? <Button size="sm" onClick={() => stopCheck(project.id)}>Stop checking</Button>
            : <Button size="sm" onClick={() => void checkStory(project.id, { only: [scene.id] })}>Check this scene against the rest</Button>}
        </div>
      )}
    </section>
  )
}
