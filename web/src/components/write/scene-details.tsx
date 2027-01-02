'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SceneTimePick } from '@/components/story/scene-time'
import { Segmented } from '@/components/ui/bits'
import { burst } from '@/components/ui/burst'
import { Button } from '@/components/ui/button'
import { Tick } from '@/components/ui/done'
import { Dialog } from '@/components/ui/overlay'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { examplesFor } from '@/utils/examples'
import { cn, type Place } from '@/utils/text'
import type { Project, Scene } from '@/utils/types'

/** Who is here, where, and when. Optional, and saved as it is typed. */
export function SceneDetails({
  project,
  place,
  open,
  onClose,
}: {
  project: Project
  place: Place
  open: boolean
  onClose: () => void
}) {
  const app = useApp()
  const { scene, chapter, chapterNo } = place
  const people = project.entities.filter(e => e.kind === 'character')
  const set = (change: Partial<Scene>) =>
    app(library.sceneEdited({ project: project.id, scene: scene.id, change }))

  const [finished, setFinished] = useState(false)
  const progress = useRef<HTMLDivElement>(null)
  useEffect(() => setFinished(false), [open, scene.id])
  const left = chapter.scenes.filter(s => s.status !== 'done').length

  return (
    <Dialog open={open} onClose={onClose} title="Who and where">
      <div className="space-y-5">
        <Field label="Scene name">
          <input
            className="field"
            value={scene.title}
            onChange={e => set({ title: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Where does it happen?">
            <input
              className="field"
              list="places"
              value={scene.place}
              placeholder={examplesFor(project).place}
              onChange={e => set({ place: e.target.value })}
            />
            <datalist id="places">
              {project.entities
                .filter(e => e.kind === 'location')
                .map(e => (
                  <option key={e.id} value={e.name} />
                ))}
            </datalist>
          </Field>
          <Field label="When?">
            <input
              className="field"
              value={scene.when}
              placeholder="The next morning"
              onChange={e => set({ when: e.target.value })}
            />
          </Field>
        </div>
        {people.length > 0 && (
          <div>
            <p className="mb-2 font-semibold">Who is in it?</p>
            <div className="flex flex-wrap gap-2">
              {people.map(p => {
                const on = scene.who.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      set({
                        who: on
                          ? scene.who.filter(w => w !== p.id)
                          : [...scene.who, p.id],
                      })
                    }
                    className={cn(
                      'h-9 rounded-full border px-3.5 font-medium transition-colors',
                      on
                        ? 'border-key bg-key text-key-ink'
                        : 'border-line text-ink-2 hover:border-line-strong hover:text-ink',
                    )}
                  >
                    {p.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <SceneTimePick project={project} scene={scene} />
        <div ref={progress}>
          <p className="mb-2 font-semibold">How far along is it?</p>
          <Segmented
            label="How far along is it?"
            value={scene.status}
            onChange={status => {
              const done = status === 'done' && scene.status !== 'done'
              set({ status })
              setFinished(done)
              // The last scene of a chapter earns the bigger one.
              if (done) burst(progress.current, left > 1 ? 'small' : 'medium')
            }}
            options={[
              { id: 'outline', label: 'Just an idea' },
              { id: 'drafting', label: 'Writing' },
              { id: 'done', label: 'Done' },
            ]}
          />
          <p role="status" className="font-medium text-good">
            {finished && (
              <span className="rise mt-3 flex items-center gap-2">
                <Tick />
                {left
                  ? `Well done. ${left} ${left === 1 ? 'scene' : 'scenes'} left in this chapter`
                  : `Well done. That’s chapter ${chapterNo} finished`}
              </span>
            )}
          </p>
        </div>
        <Button look="primary" onClick={onClose} className="w-full">
          Done
        </Button>
      </div>
    </Dialog>
  )
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block font-semibold">{label}</span>
    {children}
  </label>
)
