'use client'

import { MessageCircle, Plus } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Connect, standingOf } from '@/components/story/connect'
import { Entry } from '@/components/story/entry'
import { Noticed } from '@/components/story/noticed'
import { StoryPage } from '@/components/story/story-page'
import { Updates } from '@/components/story/updates'
import { Avatar } from '@/components/ui/avatar'
import { Empty } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Menu } from '@/components/ui/overlay'
import { useApp, useProject } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { firstName, uid, writtenChapters } from '@/utils/text'
import type { Entity, EntityKind } from '@/utils/types'

const world: { kind: EntityKind; many: string; one: string }[] = [
  { kind: 'location', many: 'Places', one: 'place' },
  { kind: 'item', many: 'Things', one: 'thing' },
  { kind: 'faction', many: 'Groups', one: 'group' },
  { kind: 'lore', many: 'Rules of this world', one: 'rule' },
]

export default function PeopleAndWorldPage() {
  const project = useProject()!
  const app = useApp()
  const [connecting, setConnecting] = useState(false)
  const router = useRouter()
  const params = useSearchParams()
  const base = `/projects/${project.id}/bible`

  const picked = project.entities.find(e => e.id === params.get('entry'))
  const inWorld = params.get('view') === 'world'
  const open = (id: string) => router.push(`${base}?entry=${id}`)
  const add = (kind: EntityKind, name: string) => {
    const id = uid(kind)
    app(
      library.entityPut({
        project: project.id,
        entity: {
          id,
          kind,
          name,
          aliases: [],
          role: '',
          summary: '',
          traits: [],
          appears: [],
        },
      }),
    )
    open(id)
  }

  if (picked)
    return (
      <Entry
        key={picked.id}
        project={project}
        entity={picked}
        onOpen={open}
        onBack={() =>
          router.push(picked.kind === 'character' ? base : `${base}?view=world`)
        }
      />
    )

  if (inWorld)
    return (
      <StoryPage
        project={project}
        tab="world"
        actions={
          <Menu
            label="What do you want to add?"
            items={world.map(w => ({
              label: `Add a ${w.one}`,
              onSelect: () => add(w.kind, `New ${w.one}`),
            }))}
            trigger={
              <Button look="primary">
                <Plus className="h-[18px] w-[18px]" /> Add
              </Button>
            }
          />
        }
      >
        {world.map(w => {
          const list = project.entities.filter(e => e.kind === w.kind)
          return (
            list.length > 0 && (
              <section key={w.kind} className="mb-10">
                <h2 className="mb-2 text-lg font-bold tracking-tight">
                  {w.many}
                </h2>
                <List list={list} onOpen={open} />
              </section>
            )
          )
        })}
        {!project.entities.some(e => e.kind !== 'character') && (
          <Empty title="Your world starts here">
            Places, objects and rules show up as you write. You can add your own
            too.
          </Empty>
        )}
      </StoryPage>
    )

  const people = project.entities.filter(e => e.kind === 'character')
  return (
    <StoryPage
      project={project}
      tab="people"
      actions={
        <Button look="primary" onClick={() => add('character', 'New person')}>
          <Plus className="h-[18px] w-[18px]" /> Add a person
        </Button>
      }
    >
      <Noticed project={project} />
      <Updates project={project} />
      {project.follows && (
        <p className="mb-6 text-ink-2">
          {standingOf(project.follows)}. People from there join when you mention them.{' '}
          <button type="button" onClick={() => setConnecting(true)} className="font-semibold text-pencil hover:underline">
            Change
          </button>
        </p>
      )}
      <Connect project={connecting ? project : null} onClose={() => setConnecting(false)} />
      <List list={people} onOpen={open} talk={writtenChapters(project) > 0 ? id => `/projects/${project.id}/meet?who=${id}` : undefined} />
      {!people.length && (
        <Empty title="Nobody here yet">
          Just write. When someone new turns up in your story, they’ll show up
          here for you to approve.
        </Empty>
      )}
    </StoryPage>
  )
}

const List = ({
  list,
  onOpen,
  talk,
}: {
  list: Entity[]
  /** Where to talk to them, for people. */
  talk?: (id: string) => string
  onOpen: (id: string) => void
}) => (
  <ul className="-mx-3 grid sm:grid-cols-2">
    {list.map(e => (
      <li key={e.id} className="group flex items-center rounded-lg transition-colors hover:bg-desk-soft">
        <button
          type="button"
          onClick={() => onOpen(e.id)}
          className="flex min-w-0 flex-1 items-center gap-4 rounded-lg p-3 text-left"
        >
          <Avatar entity={e} />
          <span className="min-w-0">
            <span className="block truncate text-md font-semibold">
              {e.name}
            </span>
            <span className="block truncate text-ink-2">
              {e.role || (e.from ? e.from[0].role || `From “${e.from[0].title}”` : 'Tap to describe')}
            </span>
          </span>
        </button>
        {talk && (
          <Link
            href={talk(e.id)}
            aria-label={`Talk to ${firstName(e.name)}`}
            title={`Talk to ${firstName(e.name)}`}
            className="mr-3 grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
          >
            <MessageCircle aria-hidden className="h-[18px] w-[18px]" />
          </Link>
        )}
      </li>
    ))}
  </ul>
)
