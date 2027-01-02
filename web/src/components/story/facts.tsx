'use client'

import { Ellipsis, Plus } from 'lucide-react'
import { useState } from 'react'
import { StatusTag } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Menu } from '@/components/ui/overlay'
import { notify, notifyDone } from '@/components/ui/toast'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { cn, uid } from '@/utils/text'
import type { Fact, FactStatus, Project } from '@/utils/types'
import { Editable } from './editable'
import { Source } from './source'

/** Things to remember about someone or something. Each can show where it was written. */
export function Facts({
  project,
  entity,
}: {
  project: Project
  entity: string
}) {
  const app = useApp()
  const [text, setText] = useState('')
  const facts = project.facts.filter(f => f.entity === entity)
  return (
    <>
      <ul>
        {facts.map(f => (
          <Row key={f.id} project={project} fact={f} />
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={e => {
          e.preventDefault()
          if (!text.trim()) return
          app(
            library.factPut({
              project: project.id,
              fact: {
                id: uid('fact'),
                entity,
                text: text.trim(),
                status: 'canon',
                scene: project.current,
                quote: '',
                confidence: 1,
              },
            }),
          )
          setText('')
        }}
      >
        <input
          className="field"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Add something to remember"
          aria-label="Add something to remember"
        />
        <Button type="submit" disabled={!text.trim()} className="h-11">
          <Plus className="h-[18px] w-[18px]" /> Add
        </Button>
      </form>
    </>
  )
}

function Row({ project, fact }: { project: Project; fact: Fact }) {
  const app = useApp()
  const put = (change: Partial<Fact>) =>
    app(library.factPut({ project: project.id, fact: { ...fact, ...change } }))
  const set = (status: FactStatus, said: string) => {
    put({ status })
    const say = status === 'canon' ? notifyDone : notify
    say(said, () => put({ status: fact.status }))
  }
  const remove = () => {
    app(library.factRemoved({ project: project.id, id: fact.id }))
    notify('Deleted', () => app(library.factPut({ project: project.id, fact })))
  }
  return (
    <li className="flex items-center gap-3 border-b border-line py-2.5">
      <div className="min-w-0 flex-1">
        {fact.rumour && <p className="text-sm text-ink-3">Only a rumour in the story</p>}
        <Editable
          label="Something to remember"
          value={fact.text}
          onSave={text => (text ? put({ text }) : remove())}
          className={cn(
            'py-1 text-md',
            fact.status === 'retconned' && 'text-ink-3 line-through',
          )}
        />
      </div>
      {fact.status !== 'canon' && <StatusTag status={fact.status} />}
      {fact.quote && (
        <Source
          project={project}
          scene={fact.scene}
          text={fact.quote}
          className="max-sm:hidden"
        />
      )}
      <Menu
        label="Options"
        items={[
          ...(fact.status !== 'canon'
            ? [
                {
                  label: 'This is true',
                  onSelect: () => set('canon', 'Saved to your story'),
                },
              ]
            : []),
          ...(fact.status !== 'draft'
            ? [
                {
                  label: 'Not sure yet',
                  onSelect: () => set('draft', 'Marked as not sure yet'),
                },
              ]
            : []),
          ...(fact.status !== 'retconned'
            ? [
                {
                  label: 'No longer true',
                  onSelect: () => set('retconned', 'Marked as no longer true'),
                },
              ]
            : []),
          'divider' as const,
          { label: 'Delete', danger: true, onSelect: remove },
        ]}
        trigger={
          <button
            type="button"
            aria-label="Options"
            className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
          >
            <Ellipsis className="h-[18px] w-[18px]" />
          </button>
        }
      />
    </li>
  )
}
