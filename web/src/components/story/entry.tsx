'use client'

import { ArrowLeft, BookOpen, Camera, Check, Ellipsis, ImageOff, Lock, MessageCircle, Plus, Trash2, Unlink, X } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useRef, useState, type ReactNode } from 'react'
import { SidebarButton } from '@/components/shell/sidebar'
import { AiMark } from '@/components/ui/ai-mark'
import { Avatar } from '@/components/ui/avatar'
import { Segmented } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { Menu } from '@/components/ui/overlay'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { NATURE } from '@/utils/nature'
import { cn, firstName, writtenChapters } from '@/utils/text'
import type { Entity, Learned, Project, Relationship } from '@/utils/types'
import { ChapterStrip } from './chapter-strip'
import { Chips, Editable } from './editable'
import { Facts } from './facts'
import { Layers, MatchByHand } from './layers'
import { Origins } from './origins'
import { AddLine } from './parts'
import { StateTrackChart } from './state-track'

// Only the tabs that show them need these.
const KnowsFromPages = dynamic(() => import('./from-pages').then(m => m.KnowsFromPages))
const FeelsFromPages = dynamic(() => import('./from-pages').then(m => m.FeelsFromPages))

type Tab = 'about' | 'bonds' | 'journey' | 'knows'

const inside = [
  { id: 'past', label: 'Before the story', hint: 'What happened to them before page one?' },
  { id: 'wants', label: 'What they want', hint: 'What drives them, and what are they afraid of?' },
  { id: 'speech', label: 'How they talk', hint: 'Short sentences? Never answers a question?' },
] as const

/** One person, place or thing. The basics first, the rest a tap away. */
export function Entry({
  project,
  entity,
  onBack,
  onOpen,
}: {
  project: Project
  entity: Entity
  onBack: () => void
  onOpen: (id: string) => void
}) {
  const app = useApp()
  const [tab, setTab] = useState<Tab>('about')
  const set = (change: Partial<Entity>) =>
    app(
      library.entityPut({
        project: project.id,
        entity: { ...entity, ...change },
      }),
    )
  const person = entity.kind === 'character'
  const input = useRef<HTMLInputElement>(null)
  const picture = async (file?: File) => {
    if (!file) return
    const { portraitOf } = await import('@/utils/cover')
    const portrait = await portraitOf(file)
    if (!portrait) return notifyOops('That picture can’t be opened. Try a JPG or PNG.')
    set({ portrait })
    notifyDone('Picture added', () => set({ portrait: entity.portrait }))
  }
  const first = person ? firstName(entity.name) : entity.name
  const chapters = writtenChapters(project)
  const bonds = [
    ...(entity.relationships ?? []).map(r => ({
      ...r,
      other: r.to,
      mine: true,
    })),
    ...project.entities.flatMap(e =>
      (e.relationships ?? [])
        .filter(r => r.to === entity.id)
        .map(r => ({ ...r, other: e.id, mine: false })),
    ),
  ]
  const tabs = [
    { id: 'about' as const, label: 'About' },
    ...(bonds.length || person ? [{ id: 'bonds' as const, label: 'Relationships' }] : []),
    ...(entity.arc || entity.tracks || (person && project.reading === 'auto')
      ? [{ id: 'journey' as const, label: 'Journey' }]
      : []),
    ...(entity.knows || entity.unaware || entity.learns || person
      ? [{ id: 'knows' as const, label: `What ${first} knows` }]
      : []),
  ]

  return (
    <main className="h-full overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
      <article className="mx-auto max-w-3xl px-5 pb-28 pt-4 sm:px-10 sm:pt-8">
        <div className="mb-6 flex items-center justify-between">
          <div className="-ml-2 flex items-center gap-1">
            <SidebarButton />
            <button
              type="button"
              onClick={onBack}
              className="flex h-9 items-center gap-2 rounded-full pl-2.5 pr-4 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10"
            >
              <ArrowLeft className="h-[18px] w-[18px]" />{' '}
              {person ? 'People' : 'World'}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
          {person && chapters > 0 && (
            <LinkButton href={`/projects/${project.id}/meet?who=${entity.id}`}>
              <MessageCircle className="h-[18px] w-[18px]" /> Talk to {first}
            </LinkButton>
          )}
          <Menu
            label="Options"
            items={[
              ...(entity.from
                ? [
                    {
                      label: person ? `Not the ${first} of the other book` : 'Not the one of the other book',
                      icon: <Unlink />,
                      onSelect: () => {
                        app(library.entityParted({ project: project.id, id: entity.id }))
                        notify('They are two different ones now', () =>
                          app(library.entityPut({ project: project.id, entity })),
                        )
                      },
                    },
                  ]
                : []),
              {
                label: entity.portrait ? 'Change picture' : 'Add a picture',
                icon: <Camera />,
                onSelect: () => input.current?.click(),
              },
              ...(entity.portrait
                ? [
                    {
                      label: 'Remove picture',
                      icon: <ImageOff />,
                      onSelect: () => {
                        set({ portrait: undefined })
                        notify('Picture removed', () => set({ portrait: entity.portrait }))
                      },
                    },
                  ]
                : []),
              {
                label: 'Delete',
                icon: <Trash2 />,
                danger: true,
                onSelect: () => {
                  onBack()
                  app(
                    library.entityRemoved({
                      project: project.id,
                      id: entity.id,
                    }),
                  )
                  notify(`Deleted ${entity.name}`, () =>
                    app(library.entityPut({ project: project.id, entity })),
                  )
                },
              },
            ]}
            trigger={
              <button
                type="button"
                aria-label="Options"
                className="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10 coarse:w-10"
              >
                <Ellipsis className="h-[18px] w-[18px]" />
              </button>
            }
          />
          </div>
        </div>

        <header className="flex items-start gap-5">
          <button
            type="button"
            aria-label={entity.portrait ? 'Change picture' : 'Add a picture'}
            title={entity.portrait ? 'Change picture' : 'Add a picture'}
            onClick={() => input.current?.click()}
            className="group relative shrink-0 rounded-full"
          >
            <Avatar entity={entity} size="lg" />
            <span
              aria-hidden
              className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full bg-raised text-ink-2 shadow-pop transition-colors group-hover:text-ink"
            >
              <Camera className="h-3.5 w-3.5" />
            </span>
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            aria-label={`Picture of ${entity.name}`}
            className="sr-only"
            tabIndex={-1}
            onChange={e => {
              void picture(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <div className="min-w-0 flex-1">
            <h1>
            <Editable
              label="Name"
              value={entity.name}
              onSave={name => name && set({ name })}
              className="text-2xl font-bold tracking-tight sm:text-3xl"
            />
            </h1>
            <Editable
              label={person ? 'Who they are' : 'What it is'}
              placeholder={
                entity.from
                  ? 'What’s different in this book?'
                  : person
                    ? 'Who are they in the story?'
                    : 'What is it?'
              }
              value={entity.role}
              onSave={role => set({ role })}
              className="mt-0.5 text-md text-ink-2"
            />
          </div>
        </header>
        <Editable
          label="Description"
          placeholder={entity.from ? 'What’s new about them in this book?' : 'Describe them in a sentence or two'}
          value={entity.summary}
          onSave={summary => set({ summary })}
          className="mt-5 text-lg"
        />
        <AiMark made={entity.ai} named says="Noticed by" className="mt-2" />
        <Origins project={project} id={entity.id} className="mt-2" />
        <div className="mt-4">
          <Chips
            items={entity.traits}
            onChange={traits => set({ traits })}
            add={person ? 'Add a trait' : 'Add a detail'}
          />
        </div>
        <Layers entity={entity} />
        <MatchByHand project={project} entity={entity} />

        {tabs.length > 1 && (
          <div className="no-scroll -mx-5 mt-8 overflow-x-auto px-5 py-1 sm:mx-0 sm:px-0">
            <Segmented
              label={`More about ${entity.name}`}
              value={tab}
              onChange={setTab}
              options={tabs}
              className="w-max"
            />
          </div>
        )}

        {tab === 'about' && (
          <>
            {person && (
              <Block title="Who they are inside">
                <Inside entity={entity} onSave={set} />
              </Block>
            )}
            <Block title="Things to remember">
              <Facts project={project} entity={entity.id} />
            </Block>
            {entity.appears.length > 0 && (
              <Block
                title={`In ${entity.appears.length} ${entity.appears.length === 1 ? 'chapter' : 'chapters'}`}
              >
                <ChapterStrip
                  project={project}
                  on={entity.appears}
                  label={`Chapters with ${entity.name}`}
                />
              </Block>
            )}
          </>
        )}

        {tab === 'bonds' && (
          <AddBond
            first={first}
            others={project.entities.filter(e => e.kind === 'character' && e.id !== entity.id)}
            onAdd={bond => set({ relationships: [...(entity.relationships ?? []), bond] })}
          />
        )}
        {tab === 'bonds' && (
          <ul className="-mx-3 mt-6">
            {bonds.map(b => {
              const other = project.entities.find(e => e.id === b.other)
              if (!other) return null
              return (
                <li key={`${b.other}-${b.verb}-${b.mine}`} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => onOpen(other.id)}
                    className="flex w-full items-center gap-4 rounded-lg p-3 text-left transition-colors hover:bg-desk-soft"
                  >
                    <Avatar entity={other} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-md font-semibold">
                        {other.name}
                      </span>
                      <span className="block text-ink-2">
                        {b.mine
                          ? `${first} ${b.verb} ${firstName(other.name)}`
                          : `${firstName(other.name)} ${b.verb} ${first}`}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm text-ink-3">
                      {/^Chapter/.test(b.since)
                        ? `Since ${b.since.toLowerCase()}`
                        : b.since}
                    </span>
                  </button>
                  {b.mine && (
                    <Remove
                      label={`${b.verb} ${other.name}`}
                      onClick={() =>
                        set({ relationships: entity.relationships?.filter(r => !(r.to === b.to && r.verb === b.verb)) })
                      }
                    />
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {tab === 'journey' && (
          <>
            {entity.arc && (
              <Block title={`How ${first} changes`}>
                <ol>
                  {entity.arc.map((a, i) => {
                    const past = a.chapter <= chapters
                    return (
                      <li
                        key={a.stage}
                        className="relative flex gap-4 pb-6 last:pb-0"
                      >
                        {i < entity.arc!.length - 1 && (
                          <span
                            aria-hidden
                            className="absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-0.5 bg-line"
                          />
                        )}
                        <span
                          aria-hidden
                          className={cn(
                            'grid h-7 w-7 shrink-0 place-items-center rounded-full',
                            past
                              ? 'bg-key text-key-ink'
                              : 'border-2 border-line-strong',
                          )}
                        >
                          {past && <Check className="h-4 w-4" />}
                        </span>
                        <div>
                          <p
                            className={cn(
                              'text-md font-semibold',
                              !past && 'text-ink-2',
                            )}
                          >
                            {a.text}
                          </p>
                          <p className="tnum text-sm text-ink-3">
                            {past
                              ? `Chapter ${a.chapter}`
                              : `Planned for chapter ${a.chapter}`}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </Block>
            )}
            {entity.tracks?.map(t => (
              <Block key={t.label} title={t.label}>
                <StateTrackChart track={t} chapters={chapters} />
              </Block>
            ))}
            {person && <FeelsFromPages project={project} person={entity} />}
          </>
        )}

        {tab === 'knows' && (
          <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            <Known
              title={`${first} knows`}
              items={entity.knows ?? []}
              onChange={knows => set({ knows })}
              icon={<Check className="text-good" />}
            />
            <Known
              title={`${first} doesn’t know`}
              items={entity.unaware ?? []}
              onChange={unaware => set({ unaware })}
              icon={<Lock className="text-ink-3" />}
              note={`HalfWriter won’t let ${first} mention these.`}
            />
            <FindsOut
              first={first}
              items={entity.learns ?? []}
              chapter={Math.max(1, chapters)}
              onChange={learns => set({ learns })}
            />
          </div>
        )}
        {tab === 'knows' && person && <KnowsFromPages project={project} person={entity} />}
      </article>
    </main>
  )
}

/** What is known of someone's inner life. What isn't known yet waits as a button, so no empty questions are in the way. */
function Inside({ entity, onSave }: { entity: Entity; onSave: (change: Partial<Entity>) => void }) {
  /** What the writer asked for here. The last one has the cursor. */
  const [asked, setAsked] = useState<string[]>([])
  const fields = [...inside, ...NATURE]
  const shown = fields.filter(f => entity[f.id] || asked.includes(f.id))
  const waiting = inside.filter(f => !shown.includes(f))
  const rest = NATURE.filter(f => !shown.includes(f))
  const add = (ids: string[]) => setAsked(was => [...was, ...ids.slice(1), ids[0]])
  return (
    <div className="space-y-4">
      {shown.map(f => (
        <div key={f.id}>
          <p className="text-sm font-semibold text-ink-2">{f.label}</p>
          <Editable
            label={f.label}
            placeholder={f.hint}
            value={entity[f.id] ?? ''}
            onSave={text => onSave({ [f.id]: text })}
            autoFocus={f.id === asked.at(-1)}
            className="text-md"
          />
        </div>
      ))}
      {waiting.length + rest.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {waiting.map(f => <Ask key={f.id} onClick={() => add([f.id])}>{f.label}</Ask>)}
          {rest.length > 0 && <Ask onClick={() => add(rest.map(f => f.id))}>Fears, values and more</Ask>}
        </div>
      )}
    </div>
  )
}

const Ask = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex h-9 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 font-medium text-ink-2 hover:border-ink-3 hover:text-ink coarse:h-11"
  >
    <Plus aria-hidden className="h-3.5 w-3.5" />
    <span className="sr-only">Add</span> {children}
  </button>
)

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-9">
    <h2 className="mb-3 text-lg font-bold tracking-tight">{title}</h2>
    {children}
  </section>
)

const Remove = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button
    type="button"
    aria-label={`Remove ${label}`}
    onClick={onClick}
    className="tap grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
  >
    <X className="h-[18px] w-[18px]" />
  </button>
)

function AddBond({
  first,
  others,
  onAdd,
}: {
  first: string
  others: Entity[]
  onAdd: (bond: Relationship) => void
}) {
  const [verb, setVerb] = useState('')
  const [to, setTo] = useState('')
  const [since, setSince] = useState('')
  if (!others.length) return <p className="mt-6 text-ink-2">Add someone else first.</p>
  const other = to || others[0].id
  return (
    <form
      className="mt-6 flex flex-wrap items-center gap-2"
      onSubmit={e => {
        e.preventDefault()
        if (!verb.trim()) return
        onAdd({ to: other, verb: verb.trim(), since: Number(since) > 0 ? `Chapter ${Math.round(Number(since))}` : '' })
        setVerb('')
        setSince('')
      }}
    >
      <span className="font-semibold">{first}</span>
      <input
        className="field min-w-0 flex-1 basis-40"
        value={verb}
        onChange={e => setVerb(e.target.value)}
        placeholder="is in love with"
        aria-label={`How does ${first} relate to them?`}
      />
      <select className="field w-44" aria-label="Who?" value={other} onChange={e => setTo(e.target.value)}>
        {others.map(o => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <label className="tnum flex items-center gap-2 text-sm text-ink-2">
        since chapter
        <input type="number" min={1} max={999} className="field w-20 px-3" value={since} onChange={e => setSince(e.target.value)} placeholder="–" />
      </label>
      <Button type="submit" disabled={!verb.trim()} className="h-11">
        Add
      </Button>
    </form>
  )
}

/** What someone learns on the way. Before that chapter they don't know it, and from then on they do. */
function FindsOut({ first, items, chapter, onChange }: { first: string; items: Learned[]; chapter: number; onChange: (items: Learned[]) => void }) {
  const sorted = [...items].sort((a, b) => a.chapter - b.chapter)
  return (
    <section className="sm:col-span-2">
      <h2 className="mb-3 text-lg font-bold tracking-tight">{first} finds out on the way</h2>
      <ul className="space-y-2.5">
        {sorted.map(item => (
          <li key={`${item.chapter} ${item.text}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-md">
            <BookOpen className="h-4 w-4 shrink-0 text-ink-3" />
            <span className="min-w-0 flex-1 basis-48">
              {item.text}
              {(item.wrong || item.belief) && <span className="text-sm text-ink-3"> ({item.wrong ? 'believes this, but it isn’t true' : 'only believes this'})</span>}
            </span>
            <label className="tnum flex items-center gap-2 text-sm text-ink-2">
              in chapter
              <input
                type="number"
                min={1}
                max={999}
                defaultValue={item.chapter}
                className="field h-9 w-20 px-3"
                onBlur={e => {
                  const to = Math.round(Number(e.target.value))
                  if (to >= 1 && to <= 999 && to !== item.chapter) onChange(items.map(i => (i === item ? { ...i, chapter: to } : i)))
                  else e.target.value = String(item.chapter)
                }}
              />
            </label>
            <Remove label={item.text} onClick={() => onChange(items.filter(i => i !== item))} />
          </li>
        ))}
      </ul>
      <AddLine
        placeholder="Add something they find out"
        onAdd={text => !items.some(i => i.text === text) && onChange([...items, { text, chapter }])}
      />
      <p className="mt-4 text-sm text-ink-3">Until that chapter, HalfWriter treats it as something {first} doesn’t know.</p>
    </section>
  )
}

const Known = ({
  title,
  items,
  icon,
  note,
  onChange,
}: {
  title: string
  items: string[]
  onChange: (items: string[]) => void
  icon: ReactNode
  note?: string
}) => (
  <section>
    <h2 className="mb-3 text-lg font-bold tracking-tight">{title}</h2>
    <ul className="space-y-2.5">
      {items.map(i => (
        <li
          key={i}
          className="flex gap-3 text-md [&>svg]:mt-1 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0"
        >
          {icon}
          <span className="flex-1">{i}</span>
          <Remove label={i} onClick={() => onChange(items.filter(x => x !== i))} />
        </li>
      ))}
    </ul>
    <AddLine placeholder="Add something" onAdd={text => !items.includes(text) && onChange([...items, text])} />
    {note && <p className="mt-4 text-sm text-ink-3">{note}</p>}
  </section>
)
