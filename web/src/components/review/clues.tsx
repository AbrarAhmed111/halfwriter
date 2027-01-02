'use client'

import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Source } from '@/components/story/source'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { notify, notifyDone } from '@/components/ui/toast'
import { linksOf, newClue, spotFor, withoutSpot, withSpot, type Role } from '@/review/clues'
import { examplesFor } from '@/utils/examples'
import { chaptersOf } from '@/utils/text'
import type { Project, Spot, Thread } from '@/utils/types'
import { useThread } from './useThread'

const roles: Record<Role, string> = { planted: 'Planted', touched: 'Comes up again', paid: 'Paid off' }

/** Where a clue is planted, comes up again and is paid off. */
export function ClueLinks({ project, thread }: { project: Project; thread: Thread }) {
  const put = useThread(project.id)
  const [role, setRole] = useState<Role | null>(null)
  const links = linksOf(project, thread)
  const open = (['planted', 'touched', 'paid'] as const).filter(r => r === 'touched' || !thread[r])

  return (
    <div className="mt-4">
      {links.length > 0 && (
        <ul>
          {links.map((link, i) => (
            <li key={`${link.role}-${link.spot.scene}-${i}`} className="flex flex-wrap items-center gap-x-3 border-t border-line py-2 sm:flex-nowrap">
              <span className="flex-1 font-semibold sm:w-32 sm:flex-none">{roles[link.role]}</span>
              <span className="min-w-0 text-ink-2 max-sm:order-last max-sm:basis-full sm:flex-1">
                {link.spot.quote && `“${link.spot.quote.replace(/^[“"]|[”"]$/g, '')}”`}
                {link.lost && link.chapter && <span className="block text-sm text-draft">These words aren’t there anymore</span>}
              </span>
              <Source project={project} scene={link.spot.scene} text={link.lost ? undefined : link.spot.quote} />
              <IconButton
                label={`Remove where it is ${link.role}`}
                onClick={() => notify('Removed that place', put(withoutSpot(thread, link), thread))}
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {role ? (
        <PlaceForm
          key={role}
          project={project}
          label={roles[role]}
          onCancel={() => setRole(null)}
          onPick={spot => {
            const back = put(withSpot(thread, role, spot), thread)
            setRole(null)
            if (role === 'paid') notifyDone('Paid off, so it’s answered now', back)
          }}
        />
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-3">Link a place:</span>
          {open.map(r => <Button key={r} size="sm" onClick={() => setRole(r)}><Plus className="h-4 w-4" /> {roles[r]}</Button>)}
        </div>
      )}
    </div>
  )
}

/** Picks a scene, and some words from it when the author wants to be exact. */
function PlaceForm({ project, label, onPick, onCancel }: { project: Project; label: string; onPick: (spot: Spot) => void; onCancel?: () => void }) {
  const [scene, setScene] = useState(project.current)
  const [words, setWords] = useState('')
  const [missed, setMissed] = useState(false)
  return (
    <form
      className="pop-in mt-3 space-y-3 rounded-lg bg-desk-soft p-4"
      onSubmit={e => {
        e.preventDefault()
        const spot = spotFor(project, scene, words)
        if (spot) onPick(spot)
        else setMissed(true)
      }}
    >
      <div className="flex flex-wrap gap-3">
        <SceneSelect project={project} label={label} value={scene} onChange={id => (setScene(id), setMissed(false))} />
        <Words value={words} missed={missed} onChange={text => (setWords(text), setMissed(false))} />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" look="primary">Link it</Button>
        {onCancel && <Button size="sm" look="quiet" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  )
}

const SceneSelect = ({ project, label, value, onChange }: { project: Project; label: string; value: string; onChange: (id: string) => void }) => (
  <label className="text-sm font-semibold">
    {label} in
    <select className="field mt-1 block w-60 font-normal" value={value} onChange={e => onChange(e.target.value)}>
      {chaptersOf(project).map((c, i) => (
        <optgroup key={c.id} label={`Chapter ${i + 1}: ${c.title}`}>
          {c.scenes.map(s => <option key={s.id} value={s.id}>{c.scenes.length > 1 ? `${i + 1}. ${s.title}` : `Chapter ${i + 1}`}</option>)}
        </optgroup>
      ))}
    </select>
  </label>
)

const Words = ({ value, missed, onChange }: { value: string; missed: boolean; onChange: (text: string) => void }) => (
  <label className="min-w-0 flex-1 basis-64 text-sm font-semibold">
    A few words from there <span className="font-normal text-ink-3">If you like</span>
    <input className="field mt-1 block w-full font-normal" value={value} maxLength={300} aria-invalid={missed} onChange={e => onChange(e.target.value)} />
    {missed && <span role="alert" className="mt-1 block font-normal text-proof">I can’t find these words in that scene. Copy them from the page.</span>}
  </label>
)

/** Starts following something that is planted now and has to pay off later. */
export function AddClue({ project }: { project: Project }) {
  const put = useThread(project.id)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [scene, setScene] = useState(project.current)
  const [words, setWords] = useState('')
  const [missed, setMissed] = useState(false)
  if (!open) return <Button onClick={() => (setScene(project.current), setOpen(true))}><Plus className="h-[18px] w-[18px]" /> Follow a clue</Button>
  return (
    <form
      className="pop-in w-full space-y-3 rounded-lg bg-desk-soft p-4 text-left"
      onSubmit={e => {
        e.preventDefault()
        const spot = spotFor(project, scene, words)
        if (!name.trim()) return
        if (!spot) return setMissed(true)
        notifyDone('I’ll keep track of it here', put(newClue(name.trim(), spot)))
        setOpen(false)
        setName('')
        setWords('')
      }}
    >
      <label className="block text-sm font-semibold">
        What do you plant?
        <input autoFocus className="field mt-1 block w-full font-normal" value={name} maxLength={80} placeholder={examplesFor(project).clue} onChange={e => setName(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-3">
        <SceneSelect project={project} label="Planted" value={scene} onChange={id => (setScene(id), setMissed(false))} />
        <Words value={words} missed={missed} onChange={text => (setWords(text), setMissed(false))} />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" look="primary" disabled={!name.trim()}>Follow it</Button>
        <Button size="sm" look="quiet" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  )
}
