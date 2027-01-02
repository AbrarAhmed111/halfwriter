'use client'

import { Plus } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Connect, standingOf } from '@/components/story/connect'
import { Entry } from '@/components/story/entry'
import { Noticed } from '@/components/story/noticed'
import { PersonCard } from '@/components/story/person-card'
import { StoryPage } from '@/components/story/story-page'
import { Updates } from '@/components/story/updates'
import { Empty, Segmented } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Menu } from '@/components/ui/overlay'
import { useApp, useProject } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { uid, writtenChapters } from '@/utils/text'
import { tiesOf } from '@/utils/ties'
import type { Entity, EntityKind } from '@/utils/types'

// Only asked for by those who look at it.
const TieMap = dynamic(() => import('@/components/story/tie-map').then(m => m.TieMap))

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
  const ties = useMemo(() => tiesOf(project.entities), [project.entities])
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
                <List list={list} all={project.entities} onOpen={open} />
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
  const map = ties.length > 0 && params.get('view') === 'ties'
  const tied = new Set(ties.flatMap(t => [t.from.id, t.to.id]))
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
      {ties.length > 0 && (
        <Segmented
          label="How to show them"
          className="mb-6 w-max"
          value={map ? 'ties' : 'people'}
          onChange={v => router.push(v === 'ties' ? `${base}?view=ties` : base)}
          options={[{ id: 'people', label: 'Everyone' }, { id: 'ties', label: 'How they’re tied' }]}
        />
      )}
      {map ? (
        <TieMap ties={ties} alone={people.filter(p => !tied.has(p.id))} onOpen={open} />
      ) : (
        <List list={people} all={project.entities} onOpen={open} talk={writtenChapters(project) > 0 ? id => `/projects/${project.id}/meet?who=${id}` : undefined} />
      )}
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
  all,
  onOpen,
  talk,
}: {
  list: Entity[]
  /** Everyone in the story, to say who someone is tied to. */
  all: Entity[]
  /** Where to talk to them, for people. */
  talk?: (id: string) => string
  onOpen: (id: string) => void
}) => (
  <ul className="grid gap-3 md:grid-cols-2">
    {list.map(e => (
      <PersonCard key={e.id} entity={e} all={all} onOpen={onOpen} talk={talk?.(e.id)} />
    ))}
  </ul>
)
