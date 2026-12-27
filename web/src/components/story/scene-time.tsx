'use client'

import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { chaptersOf } from '@/utils/text'
import type { Project, Scene, SceneTime } from '@/utils/types'

const IS: Record<SceneTime['is'] | 'auto', string> = {
  auto: 'As your pages tell it',
  now: 'Right after the scene before it',
  past: 'Before the story begins',
  same: 'At the same time as another scene',
  before: 'Before another scene',
  after: 'After another scene',
}

/** Where a scene stands in story time. It decides what everyone in it can know, so the author has the last word. */
export function SceneTimePick({ project, scene }: { project: Project; scene: Scene }) {
  const app = useApp()
  const set = (time?: SceneTime) => app(library.sceneEdited({ project: project.id, scene: scene.id, change: { time } }))
  const all = chaptersOf(project).flatMap((c, i) => c.scenes.map(s => ({ id: s.id, name: `Chapter ${i + 1}, ${s.title}` })))
  const others = all.filter(s => s.id !== scene.id)
  const before = all[all.findIndex(s => s.id === scene.id) - 1] ?? others[0]
  const is = scene.time?.is ?? 'auto'
  const beside = is === 'same' || is === 'before' || is === 'after'
  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block font-semibold">Where does it stand in story time?</span>
        <select
          className="field w-full" value={is}
          onChange={e => {
            const to = e.target.value as keyof typeof IS
            if (to === 'auto') set()
            else set({ is: to, ...(['same', 'before', 'after'].includes(to) && { of: scene.time?.of ?? before.id }) })
          }}
        >
          {(Object.keys(IS) as (keyof typeof IS)[]).filter(k => others.length || !['same', 'before', 'after'].includes(k)).map(k => <option key={k} value={k}>{IS[k]}</option>)}
        </select>
      </label>
      {beside && (
        <select className="field mt-2 w-full" aria-label="Which scene?" value={scene.time?.of ?? ''} onChange={e => set({ is, of: e.target.value })}>
          {others.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
      <p className="mt-1.5 text-sm text-ink-3">For memories and jumps in time. Characters only know what came before.</p>
    </div>
  )
}
