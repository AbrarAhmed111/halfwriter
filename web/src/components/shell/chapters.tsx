'use client'

import {
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CircleDashed,
  Ellipsis,
  FilePlus2,
  History,
  Pencil as PencilIcon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Menu, type MenuItem } from '@/components/ui/overlay'
import { notify } from '@/components/ui/toast'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { goesBothWays, isPast } from '@/store/series'
import store from '@/store/store'
import { FOLDED_KEY, readSaved, writeSaved } from '@/utils/storage'
import { chaptersOf, cn } from '@/utils/text'
import type { Chapter, Part, Project, Scene } from '@/utils/types'
import { usePlace } from './nav'
import { useGo } from './useGo'

type Drag = { type: 'chapter' | 'scene'; id: string }
type Drop = { id: string; after: boolean }

/** Chapters after which finding one by eye takes a while. */
const MANY = 8

/** Whether somebody called every scene of it done. */
export const isDone = (chapter: Chapter) => chapter.scenes.length > 0 && chapter.scenes.every(s => s.status === 'done')

/** Whether a chapter is one the writer looks for, by its name or its number. */
export const isSought = (chapter: Chapter, no: number, query: string) => {
  const q = query.trim().toLowerCase().replace(/^chapter (?=\d)/, '')
  return !q || (/^\d+$/.test(q) && String(no) === q) || chapter.title.toLowerCase().includes(q)
}

/** Every chapter in order. The open one also lists its scenes when it has several. */
export function Chapters({ project }: { project: Project }) {
  const app = useApp()
  const go = useGo(project.id)
  const writing = usePlace().endsWith('/write')
  const at = { project: project.id }
  const numbers = new Map(chaptersOf(project).map((c, i) => [c.id, i + 1]))
  const currentChapter = chaptersOf(project).find(c =>
    c.scenes.some(s => s.id === project.current),
  )?.id
  const troubled = new Set(
    project.issues.filter(i => i.status === 'open').map(i => i.now.scene),
  )

  const [editing, setEditing] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [undone, setUndone] = useState(false)
  const all = chaptersOf(project)
  const many = all.length > MANY
  const filtering = many && (Boolean(query.trim()) || undone)
  const shows = (c: Chapter) => !filtering || (isSought(c, numbers.get(c.id)!, query) && !(undone && isDone(c)))
  const found = filtering ? all.filter(shows).length : all.length

  const [folded, setFolded] = useState<string[]>(() => readSaved<Record<string, string[]>>(FOLDED_KEY)?.[project.id] ?? [])
  const fold = (next: string[]) => {
    setFolded(next)
    writeSaved(FOLDED_KEY, { ...readSaved<Record<string, string[]>>(FOLDED_KEY), [project.id]: next })
  }

  // Centre the open scene on arrival, then only nudge it into view as it changes.
  const arrived = useRef(false)
  const openScene = project.current
  // A scene opened from somewhere else shows itself, also in a part that was folded.
  const seen = useRef(openScene)
  const home = project.parts.find(p => p.chapters.some(c => c.id === currentChapter))?.id
  useEffect(() => {
    if (seen.current === openScene) return
    seen.current = openScene
    if (home && folded.includes(home)) fold(folded.filter(id => id !== home))
  })
  useEffect(() => {
    const box = list.current
    const row = box?.querySelector('[data-open=true]')
    if (box && row) {
      // Only the list moves. Everything around it would come along with scrollIntoView.
      const at = row.getBoundingClientRect()
      const view = box.getBoundingClientRect()
      const middle = at.top - view.top - (view.height - at.height) / 2
      if (!arrived.current) box.scrollTop += middle
      else if (at.top < view.top) box.scrollTop -= view.top - at.top
      else if (at.bottom > view.bottom) box.scrollTop += at.bottom - view.bottom
    }
    arrived.current = true
  }, [openScene])

  const finish = (part: Part, chapter: Chapter, scene?: Scene) => {
    if (!drag || !drop) return
    if (drag.type === 'chapter' && drag.id !== chapter.id) {
      const index =
        part.chapters.findIndex(c => c.id === chapter.id) + (drop.after ? 1 : 0)
      app(
        library.chapterMoved({ ...at, chapter: drag.id, part: part.id, index }),
      )
    }
    if (drag.type === 'scene' && drag.id !== scene?.id) {
      const index = scene
        ? chapter.scenes.findIndex(s => s.id === scene.id) +
          (drop.after ? 1 : 0)
        : chapter.scenes.length
      app(
        library.sceneMoved({
          ...at,
          scene: drag.id,
          chapter: chapter.id,
          index,
        }),
      )
    }
    setDrag(null)
    setDrop(null)
  }

  const dragProps = (part: Part, chapter: Chapter, scene?: Scene) => {
    const id = scene?.id ?? chapter.id
    const type = scene ? ('scene' as const) : ('chapter' as const)
    return {
      draggable: editing !== id,
      onDragStart: (e: React.DragEvent) => {
        e.stopPropagation()
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', id)
        setDrag({ type, id })
      },
      onDragOver: (e: React.DragEvent) => {
        if (!drag || (drag.type === 'chapter' && scene)) return
        e.preventDefault()
        e.stopPropagation()
        const box = e.currentTarget.getBoundingClientRect()
        const after =
          drag.type === 'scene' && !scene
            ? true
            : e.clientY > box.top + box.height / 2
        if (drop?.id !== id || drop.after !== after) setDrop({ id, after })
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        finish(part, chapter, scene)
      },
      onDragEnd: () => {
        setDrag(null)
        setDrop(null)
      },
    }
  }

  const line = (id: string) =>
    drop?.id === id && drag?.id !== id
      ? cn(
          'after:pointer-events-none after:absolute after:inset-x-1 after:h-0.5 after:rounded-full after:bg-pencil',
          drop.after ? 'after:-bottom-px' : 'after:-top-px',
        )
      : ''

  const chapterMenu = (
    part: Part,
    chapter: Chapter,
  ): (MenuItem | 'divider')[] => {
    const shown = part.chapters.filter(c => !c.archived)
    const index = shown.indexOf(chapter)
    const move = (to: number) =>
      app(
        library.chapterMoved({
          ...at,
          chapter: chapter.id,
          part: part.id,
          index: to,
        }),
      )
    return [
      {
        label: 'Rename',
        icon: <PencilIcon />,
        onSelect: () => setEditing(chapter.id),
      },
      {
        label: 'Add a scene',
        icon: <FilePlus2 />,
        onSelect: () => {
          app(library.sceneAdded({ ...at, chapter: chapter.id }))
          go(store.getState().library.projects[project.id].current)
        },
      },
      {
        label: 'Move up',
        icon: <ArrowUp />,
        disabled: index === 0,
        onSelect: () => move(part.chapters.indexOf(shown[index - 1])),
      },
      {
        label: 'Move down',
        icon: <ArrowDown />,
        disabled: index === shown.length - 1,
        onSelect: () => move(part.chapters.indexOf(shown[index + 1]) + 1),
      },
      ...(goesBothWays(project.follows)
        ? [
            {
              label: chapter.past ? 'Not set in the past' : `Set before “${project.follows!.title}”`,
              icon: <History />,
              onSelect: () =>
                app(library.chapterEdited({ ...at, chapter: chapter.id, change: { past: !chapter.past } })),
            },
          ]
        : []),
      {
        label: isDone(chapter) ? 'Not done yet' : 'Mark as done',
        icon: isDone(chapter) ? <CircleDashed /> : <Check />,
        onSelect: () => {
          const status = isDone(chapter) ? ('drafting' as const) : ('done' as const)
          chapter.scenes.forEach(s => app(library.sceneEdited({ ...at, scene: s.id, change: { status } })))
        },
      },
      'divider',
      {
        label: 'Remove chapter',
        icon: <Archive />,
        danger: true,
        disabled: chaptersOf(project).length < 2,
        onSelect: () => {
          app(
            library.chapterEdited({
              ...at,
              chapter: chapter.id,
              change: { archived: true },
            }),
          )
          notify(`Removed “${chapter.title}”`, () =>
            app(
              library.chapterEdited({
                ...at,
                chapter: chapter.id,
                change: { archived: false },
              }),
            ),
          )
        },
      },
    ]
  }

  const sceneMenu = (
    chapter: Chapter,
    scene: Scene,
  ): (MenuItem | 'divider')[] => {
    const index = chapter.scenes.indexOf(scene)
    return [
      {
        label: 'Rename',
        icon: <PencilIcon />,
        onSelect: () => setEditing(scene.id),
      },
      {
        label: 'Move up',
        icon: <ArrowUp />,
        disabled: index === 0,
        onSelect: () =>
          app(
            library.sceneMoved({
              ...at,
              scene: scene.id,
              chapter: chapter.id,
              index: index - 1,
            }),
          ),
      },
      {
        label: 'Move down',
        icon: <ArrowDown />,
        disabled: index === chapter.scenes.length - 1,
        onSelect: () =>
          app(
            library.sceneMoved({
              ...at,
              scene: scene.id,
              chapter: chapter.id,
              index: index + 2,
            }),
          ),
      },
      'divider',
      {
        label: 'Delete scene',
        icon: <Trash2 />,
        danger: true,
        disabled: chapter.scenes.length < 2,
        onSelect: () => {
          app(library.sceneRemoved({ ...at, scene: scene.id }))
          notify(`Deleted “${scene.title}”`, () =>
            app(library.scenePut({ ...at, chapter: chapter.id, index, scene })),
          )
        },
      },
    ]
  }

  const add = () => {
    const part = project.parts.find(p =>
      p.chapters.some(c => c.id === currentChapter),
    )
    app(library.chapterAdded({ ...at, part: part?.id ?? project.parts[0].id }))
    go(store.getState().library.projects[project.id].current)
  }

  const row =
    'group relative flex h-9 items-center rounded-[10px] pr-1 transition-colors hover:bg-ink/[0.05] coarse:h-11'
  const tools =
    'opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100'

  return (
    <div className="mt-6 flex min-h-[17rem] flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between px-3 pb-1 pl-6">
        <h2 className="text-sm font-semibold text-ink-3">Chapters</h2>
        <button
          type="button"
          onClick={add}
          className="flex h-8 items-center gap-1 rounded-full pl-2 pr-3 text-sm font-semibold text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink"
        >
          <Plus className="h-4 w-4" /> New
        </button>
      </div>

      {many && (
        <div className="shrink-0 px-3 pb-2">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Escape' || !query) return
                e.stopPropagation()
                setQuery('')
              }}
              aria-label="Find a chapter"
              placeholder="Name or number"
              className="h-9 w-full rounded-[10px] border border-transparent bg-ink/[0.05] pl-9 pr-9 placeholder:text-ink-2 focus:border-pencil focus:outline-none coarse:h-11"
            />
            {query && (
              <button
                type="button"
                aria-label="Show every chapter"
                onClick={() => setQuery('')}
                className="absolute right-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:text-ink coarse:h-10 coarse:w-10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {all.some(isDone) && (
            <button
              type="button"
              aria-pressed={undone}
              onClick={() => setUndone(!undone)}
              className={cn(
                'mt-1.5 flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10',
                undone && 'bg-key-wash text-ink hover:bg-key-wash',
              )}
            >
              <CircleDashed aria-hidden className="h-3.5 w-3.5" /> Only what isn’t done
            </button>
          )}
          <p role="status" className="sr-only">
            {filtering ? `${found} of ${all.length} chapters shown` : ''}
          </p>
        </div>
      )}

      <div
        ref={list}
        className="fade-ends min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-0.5"
      >
        {!found && <p className="px-3 py-2 text-ink-2">No chapter like that.</p>}
        {project.parts.map((part, p) => {
          const inside = part.chapters.filter(c => !c.archived && shows(c))
          if (filtering && !inside.length) return null
          const shut = !filtering && project.parts.length > 1 && folded.includes(part.id)
          return (
          <section key={part.id} aria-label={part.title}>
            {project.parts.length > 1 && (
              <h3 className={cn('pb-0.5', p > 0 && 'pt-3')}>
                <button
                  type="button"
                  aria-expanded={!shut}
                  disabled={filtering}
                  onClick={() => fold(shut ? folded.filter(id => id !== part.id) : [...folded, part.id])}
                  className="flex h-8 w-full items-center gap-2 rounded-[10px] px-3 text-left text-sm font-medium text-ink-2 transition-colors enabled:hover:bg-ink/[0.05] enabled:hover:text-ink coarse:h-11"
                >
                  <span className="truncate">{part.title}</span>
                  {shut && <span className="tnum text-ink-3">{inside.length}</span>}
                  <ChevronDown aria-hidden className={cn('ml-auto h-4 w-4 shrink-0 text-ink-3 transition-transform duration-200', shut && '-rotate-90')} />
                </button>
              </h3>
            )}
            {!shut && inside.map(chapter => {
                const active = chapter.id === currentChapter
                const several = active && chapter.scenes.length > 1
                const here = active && !several && writing
                return (
                  <div key={chapter.id}>
                    <div
                      {...dragProps(part, chapter)}
                      className={cn(
                        row,
                        here && 'bg-ink/[0.07] hover:bg-ink/[0.07]',
                        drag?.id === chapter.id && 'opacity-40',
                        line(chapter.id),
                      )}
                    >
                      {editing === chapter.id ? (
                        <Rename
                          value={chapter.title}
                          onDone={title => {
                            setEditing(null)
                            if (title)
                              app(
                                library.chapterEdited({
                                  ...at,
                                  chapter: chapter.id,
                                  change: { title },
                                }),
                              )
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          aria-current={here || undefined}
                          data-open={(active && !several) || undefined}
                          onClick={() => go(chapter.scenes[0].id)}
                          onDoubleClick={() => setEditing(chapter.id)}
                          className={cn(
                            'flex h-full min-w-0 flex-1 items-center gap-2.5 pl-3 text-left',
                            active ? 'font-semibold text-ink' : 'text-ink-2',
                          )}
                        >
                          <span className="flex min-w-0 items-baseline gap-2.5">
                            <span className="w-5 shrink-0 text-sm font-medium tabular-nums text-ink-3">
                              {numbers.get(chapter.id)}
                            </span>
                            <span className="truncate">{chapter.title}</span>
                          </span>
                          {isPast(project, chapter) && (
                            <span title="Set in the past" className="shrink-0 text-ink-3">
                              <History aria-hidden className="h-3.5 w-3.5" />
                              <span className="sr-only">Set in the past</span>
                            </span>
                          )}
                          {chapter.scenes.some(s => troubled.has(s.id)) && (
                            <span
                              title="Something here doesn’t match"
                              className="h-[7px] w-[7px] shrink-0 rounded-full bg-flag"
                            >
                              <span className="sr-only">
                                Something here doesn’t match
                              </span>
                            </span>
                          )}
                          {isDone(chapter) && (
                            <span title="Done" className="shrink-0 text-good">
                              <Check aria-hidden className="h-3.5 w-3.5" />
                              <span className="sr-only">Done</span>
                            </span>
                          )}
                        </button>
                      )}
                      {editing !== chapter.id && (
                        <span className={tools}>
                          <RowMenu
                            label={chapter.title}
                            items={chapterMenu(part, chapter)}
                          />
                        </span>
                      )}
                    </div>
                    {several &&
                      chapter.scenes.map(scene => {
                        const on = scene.id === project.current && writing
                        return (
                          <div
                            key={scene.id}
                            {...dragProps(part, chapter, scene)}
                            className={cn(
                              row,
                              'ml-8 h-8 coarse:h-10',
                              on && 'bg-ink/[0.07] hover:bg-ink/[0.07]',
                              drag?.id === scene.id && 'opacity-40',
                              line(scene.id),
                            )}
                          >
                            {editing === scene.id ? (
                              <Rename
                                value={scene.title}
                                onDone={title => {
                                  setEditing(null)
                                  if (title)
                                    app(
                                      library.sceneEdited({
                                        ...at,
                                        scene: scene.id,
                                        change: { title },
                                      }),
                                    )
                                }}
                              />
                            ) : (
                              <button
                                type="button"
                                aria-current={on || undefined}
                                data-open={
                                  scene.id === project.current || undefined
                                }
                                onClick={() => go(scene.id)}
                                onDoubleClick={() => setEditing(scene.id)}
                                className={cn(
                                  'h-full min-w-0 flex-1 truncate px-2.5 text-left',
                                  on ? 'font-semibold text-ink' : 'text-ink-2',
                                )}
                              >
                                {scene.title}
                              </button>
                            )}
                            <span className={tools}>
                              <RowMenu
                                label={scene.title}
                                items={sceneMenu(chapter, scene)}
                              />
                            </span>
                          </div>
                        )
                      })}
                  </div>
                )
              })}
          </section>
          )
        })}
      </div>
    </div>
  )
}

const RowMenu = ({
  label,
  items,
}: {
  label: string
  items: (MenuItem | 'divider')[]
}) => (
  <Menu
    label={label}
    items={items}
    align="start"
    trigger={
      <button
        type="button"
        aria-label={`Options for ${label}`}
        className="grid h-7 w-7 place-items-center rounded-full text-ink-3 transition-colors hover:bg-ink/[0.08] hover:text-ink coarse:h-10 coarse:w-10"
      >
        <Ellipsis className="h-4 w-4" />
      </button>
    }
  />
)

function Rename({
  value,
  onDone,
}: {
  value: string
  onDone: (title: string | null) => void
}) {
  const [text, setText] = useState(value)
  const cancelled = useRef(false)
  return (
    <input
      autoFocus
      aria-label="New name"
      value={text}
      onFocus={e => e.target.select()}
      onChange={e => setText(e.target.value)}
      onBlur={() => onDone(cancelled.current ? null : text.trim() || null)}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          e.currentTarget.blur()
        }
      }}
      className="ml-2 h-8 min-w-0 flex-1 rounded-sm border border-pencil bg-raised px-2 text-base focus:outline-none"
    />
  )
}
