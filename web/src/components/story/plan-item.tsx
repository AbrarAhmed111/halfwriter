'use client'

import { Check, ChevronDown, EyeOff, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/ui/toast'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { cn, firstName } from '@/utils/text'
import type { Plan, PlanKind, Project } from '@/utils/types'
import { Editable } from './editable'
import { Origins } from './origins'
import { Standings } from './parts'

export const kinds: { id: PlanKind; name: string }[] = [
  { id: 'event', name: 'Something happens' },
  { id: 'death', name: 'A death' },
  { id: 'twist', name: 'A twist' },
  { id: 'secret', name: 'A secret' },
  { id: 'foreshadowing', name: 'A hint to plant' },
  { id: 'outline', name: 'What a chapter does' },
]

const numberIn = (text: string, least: number) => {
  const n = parseInt(text, 10)
  return Number.isInteger(n) && n >= least ? Math.min(n, 999) : undefined
}

/** When readers find out, in words. */
export function secrecy(plan: Plan) {
  if (plan.reveal === 0) return 'Readers never find out'
  const at = plan.reveal ?? (plan.kind === 'secret' ? (plan.chapter ?? 0) : plan.chapter)
  if (at) return `Readers find out in chapter ${at}`
  return plan.kind === 'secret' ? 'Readers never find out' : ''
}

/** One thing the author means to happen or keeps back, and who may know. */
export function PlanItem({ project, plan, start }: { project: Project; plan: Plan; start?: boolean }) {
  const app = useApp()
  const [open, setOpen] = useState(Boolean(start))
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (start) row.current?.scrollIntoView({ block: 'center' })
  }, [start])
  const at = { project: project.id }
  const set = (change: Partial<Plan>) => app(library.planPut({ ...at, plan: { ...plan, ...change } }))
  const people = project.entities.filter(e => e.kind === 'character')
  const knows = plan.knows ?? []
  const hidden = secrecy(plan)

  return (
    <li ref={row} id={plan.id} className="border-b border-line py-3">
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 sm:flex-nowrap sm:items-start">
        {/* On a phone the words get the whole width, and the buttons go below. */}
        <div className="min-w-0 flex-1 max-sm:basis-full">
          <Editable
            label="What happens"
            value={plan.text}
            onSave={text => text && set({ text })}
            className={cn('text-md', plan.status === 'rejected' && 'text-ink-3 line-through')}
          />
          <p className="tnum text-sm text-ink-3">
            {[
              plan.chapter ? `Chapter ${plan.chapter}` : 'No chapter yet',
              plan.kind !== 'secret' && kinds.find(k => k.id === plan.kind)?.name,
              hidden,
            ].filter(Boolean).join('. ')}
          </p>
        </div>
        <Standings label={plan.text} value={plan.status} onChange={status => set({ status })} />
        <button
          type="button"
          aria-expanded={open}
          aria-label={`More about ${plan.text}`}
          onClick={() => setOpen(o => !o)}
          className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
        >
          <ChevronDown className={cn('h-[18px] w-[18px] transition-transform', open && 'rotate-180')} />
        </button>
        <button
          type="button"
          aria-label={`Remove ${plan.text}`}
          onClick={() => {
            app(library.planRemoved({ ...at, id: plan.id }))
            notify('Removed from your plan', () => app(library.planPut({ ...at, plan })))
          }}
          className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>

      {open && (
        <div className="pop-in mt-3 space-y-4 rounded-lg bg-desk-soft p-4">
          <div className="flex flex-wrap gap-3">
            <label className="text-sm font-semibold">
              What is it?
              <select
                className="field mt-1 block w-52 font-normal"
                value={plan.kind ?? 'event'}
                onChange={e => set({ kind: e.target.value as PlanKind })}
              >
                {kinds.map(k => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Happens in chapter
              <input
                type="number"
                min={1}
                className="field tnum mt-1 block w-36 font-normal"
                value={plan.chapter ?? ''}
                placeholder="Not sure"
                onChange={e => set({ chapter: numberIn(e.target.value, 1) })}
              />
            </label>
            <label className="text-sm font-semibold">
              Readers find out in
              <input
                type="number"
                min={0}
                className="field tnum mt-1 block w-44 font-normal"
                value={plan.reveal ?? ''}
                placeholder={plan.kind === 'secret' ? 'Never' : 'When it happens'}
                onChange={e => set({ reveal: numberIn(e.target.value, 0) })}
              />
            </label>
          </div>
          <p className="flex items-center gap-2 text-sm text-ink-3">
            <EyeOff className="h-4 w-4 shrink-0" />
            Before then, HalfWriter writes as if it didn’t know. Use 0 for never.
          </p>

          {people.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Who is it about?</p>
              <div className="flex flex-wrap gap-1.5">
                {people.map(p => {
                  const on = plan.who?.includes(p.id)
                  return (
                    <Pick key={p.id} on={Boolean(on)} onClick={() =>
                      set({ who: on ? plan.who!.filter(id => id !== p.id) : [...(plan.who ?? []), p.id] })}>
                      {firstName(p.name)}
                    </Pick>
                  )
                })}
              </div>
            </div>
          )}

          {people.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Who in the story knows?</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {people.map(p => {
                  const known = knows.find(k => k.who === p.id)
                  return (
                    <span key={p.id} className="flex items-center gap-1">
                      <Pick on={Boolean(known)} onClick={() =>
                        set({ knows: known ? knows.filter(k => k !== known) : [...knows, { who: p.id }] })}>
                        {firstName(p.name)}
                      </Pick>
                      {known && (
                        <input
                          type="number"
                          min={1}
                          aria-label={`${firstName(p.name)} finds out in chapter`}
                          className="field tnum h-8 w-36 text-sm"
                          placeholder="From the start"
                          value={known.from ?? ''}
                          onChange={e =>
                            set({
                              knows: knows.map(k =>
                                k === known ? { who: p.id, ...(numberIn(e.target.value, 1) && { from: numberIn(e.target.value, 1) }) } : k,
                              ),
                            })
                          }
                        />
                      )}
                    </span>
                  )
                })}
              </div>
            </div>
          )}

          <div>
            <p className="text-sm font-semibold">Why?</p>
            <Editable label="Why" placeholder="Only you and HalfWriter see this" value={plan.why ?? ''} onSave={why => set({ why })} />
          </div>
          <Origins project={project} id={plan.id} />
        </div>
      )}
    </li>
  )
}

const Pick = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cn(
      'flex h-8 items-center gap-1 rounded-full px-3 text-sm coarse:h-11 coarse:px-4 font-semibold transition-colors',
      on ? 'bg-key text-key-ink' : 'bg-ink/[0.06] text-ink-2 hover:bg-ink/10 hover:text-ink',
    )}
  >
    {on && <Check className="h-3.5 w-3.5" />}
    {children}
  </button>
)

/** Adds to the plan. The rest can be filled in on the line it becomes. */
export function AddPlan({ onAdd, secret }: { onAdd: (plan: Omit<Plan, 'id'>) => void; secret?: boolean }) {
  const [text, setText] = useState('')
  const [kind, setKind] = useState<PlanKind>(secret ? 'secret' : 'event')
  const [chapter, setChapter] = useState('')
  const ask = secret ? 'What do you know that readers don’t?' : 'What will happen?'
  return (
    <form
      className="mt-4 flex flex-wrap gap-2"
      onSubmit={e => {
        e.preventDefault()
        if (!text.trim()) return
        const at = numberIn(chapter, 1)
        onAdd({ text: text.trim(), kind, ...(at && (secret ? { reveal: at } : { chapter: at })) })
        setText('')
        setChapter('')
      }}
    >
      <input
        className="field min-w-0 flex-1 basis-64"
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={ask}
        aria-label={ask}
      />
      {!secret && (
        <select className="field w-52" aria-label="What is it?" value={kind} onChange={e => setKind(e.target.value as PlanKind)}>
          {kinds.filter(k => k.id !== 'secret').map(k => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      )}
      <input
        className="field tnum w-36"
        type="number"
        min={1}
        value={chapter}
        onChange={e => setChapter(e.target.value)}
        placeholder={secret ? 'Until chapter' : 'Chapter'}
        aria-label={secret ? 'Until chapter' : 'Chapter'}
      />
      <Button type="submit" disabled={!text.trim()} className="h-11">
        <Plus className="h-[18px] w-[18px]" />
        Add
      </Button>
    </form>
  )
}
