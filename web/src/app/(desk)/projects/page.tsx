'use client'

import { m } from 'framer-motion'
import { Ellipsis, Library, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { SaveKeys } from '@/components/settings/save-keys'
import { DeskBar } from '@/components/shell/desk-bar'
import { BringStories } from '@/components/story/bring-stories'
import { Connect, standingOf } from '@/components/story/connect'
import { Cover } from '@/components/story/cover'
import { NewStory, useNewStory } from '@/components/story/new-story'
import { Progress } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { Tick } from '@/components/ui/done'
import { Dialog, Menu } from '@/components/ui/overlay'
import { notify } from '@/components/ui/toast'
import { recentDays } from '@/data'
import { personOf } from '@/lib/auth'
import { useUser } from '@/lib/useUser'
import { useApp, usePrefs, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { pageFont } from '@/utils/fonts'
import { FIRST_LINE } from '@/utils/storage'
import { ago, cn, ending, locate, num, projectWords, toParagraphs } from '@/utils/text'
import type { Project } from '@/utils/types'

export default function StoriesPage() {
  const projects = useStore(s => s.library.projects)
  const user = useUser()
  const create = useNewStory()
  const [creating, setCreating] = useState(false)
  const [renaming, setRenaming] = useState<Project | null>(null)
  const [connecting, setConnecting] = useState<Project | null>(null)
  const list = Object.values(projects).sort((a, b) => b.editedAt - a.editedAt)
  const [latest, ...rest] = list

  // A first sentence typed on the front page becomes a story of its own.
  const start = useRef(create)
  start.current = create
  useEffect(() => {
    document.title = 'Your stories | HalfWriter'
    const firstLine = sessionStorage.getItem(FIRST_LINE)
    if (!firstLine) return
    sessionStorage.removeItem(FIRST_LINE)
    start.current({ title: '', genre: 'Something else', target: 80_000, firstLine })
  }, [])

  return (
    <div className="min-h-dvh bg-desk">
      <DeskBar />
      <main className="mx-auto max-w-5xl px-5 pb-24 pt-6 sm:px-8 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {latest ? `Welcome back${user ? `, ${personOf(user).first}` : ''}` : 'Let’s start your first story'}
        </h1>
        {user && <BringStories />}
        {user && <SaveKeys className="mt-8 rounded-2xl bg-paper p-5 shadow-sheet sm:px-8" />}

        {latest ? (
          <Latest project={latest} onRename={setRenaming} onConnect={setConnecting} />
        ) : (
          <section className="mt-8 rounded-2xl bg-paper p-8 shadow-sheet sm:p-12">
            <p className="max-w-lg text-lg text-ink-2">
              You don’t need a plan. Pick what kind of story it is, write one sentence, and your
              co-writer helps from there.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              <Button look="primary" size="lg" onClick={() => setCreating(true)}>
                Start a story
              </Button>
              <LinkButton size="lg" href="/import">
                Bring in my writing
              </LinkButton>
            </div>
          </section>
        )}

        {latest && (
          <>
            <div className="mb-5 mt-14 flex items-center justify-between gap-4">
              <h2 className="text-xl font-bold tracking-tight">
                {rest.length ? 'Other stories' : 'Start another'}
              </h2>
              <LinkButton look="quiet" href="/import" className="-mr-3">
                <Upload className="h-[18px] w-[18px]" /> Bring in my writing
              </LinkButton>
            </div>
            <ul className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-4">
              <li>
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="group flex aspect-[2/3] w-full flex-col items-center justify-center gap-4 rounded-lg border-2 border-dashed border-line-strong text-md font-semibold transition-colors hover:border-ink-3 hover:bg-paper"
                >
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-ink/[0.07] transition-[background-color,color,transform] duration-200 ease-out group-hover:scale-105 group-hover:bg-key group-hover:text-key-ink">
                    <Plus className="h-6 w-6" />
                  </span>
                  New story
                </button>
              </li>
              {rest.map(p => (
                <li key={p.id} className="group relative">
                  <Cover
                    project={p}
                    className="w-full transition-transform duration-200 ease-out group-hover:-translate-y-1"
                  />
                  <div className="mt-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/projects/${p.id}/write`}
                        className="block truncate text-md font-semibold after:absolute after:inset-0"
                      >
                        {p.title}
                      </Link>
                      {p.author && <p className="truncate text-sm text-ink-2">{p.author}</p>}
                      {p.follows && <p className="truncate text-sm text-ink-2">{standingOf(p.follows)}</p>}
                      <p className="tnum text-sm text-ink-3">{num(projectWords(p))} words</p>
                    </div>
                    <div className="relative z-10 -mr-2 -mt-1.5">
                      <StoryMenu project={p} onRename={setRenaming} onConnect={setConnecting} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <Week project={latest} />
          </>
        )}
      </main>

      <NewStory open={creating} onClose={() => setCreating(false)} />
      <Rename project={renaming} onClose={() => setRenaming(null)} />
      <Connect project={connecting} onClose={() => setConnecting(null)} />
    </div>
  )
}

interface MenuProps {
  project: Project
  onRename: (p: Project) => void
  onConnect: (p: Project) => void
}

/** The story you left open, with the last thing you wrote. */
function Latest({ project, onRename, onConnect }: MenuProps) {
  const { font } = usePrefs()
  const place = locate(project, project.current)
  const lines = place ? ending(toParagraphs(place.scene.html)) : []
  const words = projectWords(project)
  return (
    <section className="mt-8 flex gap-8 rounded-2xl bg-paper p-5 shadow-sheet sm:p-8 md:gap-10">
      <Cover project={project} className="w-48 shrink-0 self-start max-md:hidden lg:w-56" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold tracking-tight">{project.title}</h2>
            {project.author && <p className="mt-1 text-ink-2">by {project.author}</p>}
            {project.follows && <p className="mt-1 text-ink-2">{standingOf(project.follows)}</p>}
            <p className="tnum mt-1 text-ink-3">
              Chapter {place?.chapterNo ?? 1}, {ago(project.editedAt)}
            </p>
          </div>
          <div className="-mr-2 -mt-1">
            <StoryMenu project={project} onRename={onRename} onConnect={onConnect} />
          </div>
        </div>
        {lines.length ? (
          // The foot of the open page, ending where the writer stopped.
          <div
            className="mt-6 max-w-[60ch] space-y-3 text-lg leading-[1.7]"
            style={{ fontFamily: `${pageFont[font]}, system-ui, sans-serif` }}
          >
            {lines.map((line, i) => (
              <p key={i} className={cn('break-words', i < lines.length - 1 && 'text-ink-2')}>
                {line}
                {i === lines.length - 1 && (
                  <span
                    aria-hidden
                    className="ml-0.5 inline-block h-[1.15em] w-0.5 rounded-full bg-ink align-[-0.2em]"
                  />
                )}
              </p>
            ))}
          </div>
        ) : (
          <p className="mt-5 text-lg text-ink-2">Your first page is waiting.</p>
        )}
        <div className="mt-auto pt-7">
          <LinkButton href={`/projects/${project.id}/write`} look="primary" size="lg">
            Continue writing
          </LinkButton>
          <div className="mt-7 max-w-md">
            <Progress value={words / project.target} label="How far along your story is" />
            <p className="tnum mt-2.5 text-sm text-ink-3">
              {num(words)} of about {num(project.target)} words
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

function StoryMenu({ project, onRename, onConnect }: MenuProps) {
  const app = useApp()
  return (
    <Menu
      label={`Options for ${project.title}`}
      items={[
        { label: 'Rename', icon: <Pencil />, onSelect: () => onRename(project) },
        { label: 'Part of a series', icon: <Library />, onSelect: () => onConnect(project) },
        'divider',
        {
          label: 'Delete',
          icon: <Trash2 />,
          danger: true,
          onSelect: () => {
            app(library.projectRemoved(project.id))
            notify(`Deleted “${project.title}”`, () => app(library.projectPut(project)))
          },
        },
      ]}
      trigger={
        <button
          type="button"
          aria-label={`Options for ${project.title}`}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10 coarse:w-10"
        >
          <Ellipsis className="h-[18px] w-[18px]" />
        </button>
      }
    />
  )
}

/** Words written on each of the last seven days. */
function Week({ project }: { project: Project }) {
  const days = [...recentDays, project.today].slice(-7)
  const max = Math.max(...days, project.dailyGoal)
  const total = days.reduce((sum, d) => sum + d, 0)
  const met = project.today >= project.dailyGoal
  return (
    <section className="mt-16 rounded-2xl bg-paper p-6 shadow-sheet sm:p-8">
      <h2 className="text-xl font-bold tracking-tight">
        You wrote <span className="tnum">{num(total)}</span> words this week
      </h2>
      <div className="tnum mt-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p
          className={cn(
            'flex items-center gap-1.5 text-ink-2',
            met && 'font-medium text-good',
          )}
        >
          {met && <Tick />}
          {met
            ? 'You reached your goal today.'
            : `${num(project.dailyGoal - project.today)} more to reach today’s goal.`}
        </p>
        <p className="flex items-center gap-2 text-sm text-ink-3">
          <span aria-hidden className="w-5 border-t border-dashed border-ink-3" />
          {num(project.dailyGoal)} a day
        </p>
      </div>
      <m.ol
        initial="low"
        whileInView="full"
        viewport={{ once: true, amount: 0.4 }}
        className="mt-7 flex gap-2 sm:gap-4"
      >
        {days.map((d, i) => {
          const date = new Date()
          date.setDate(date.getDate() - (days.length - 1 - i))
          const today = i === days.length - 1
          const name = today ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short' })
          return (
            <li key={i} className="flex min-w-0 flex-1 flex-col items-center gap-2 text-sm">
              <span className="tnum text-ink-2 max-sm:text-xs">{d ? num(d) : 'Rest'}</span>
              <span aria-hidden className="relative flex h-28 w-full items-end justify-center">
                {/* The day’s goal, drawn across the gaps so it reads as one line. */}
                <span
                  className="absolute -inset-x-1 border-t border-dashed border-ink-3/60 sm:-inset-x-2"
                  style={{ bottom: `${(project.dailyGoal / max) * 100}%` }}
                />
                <m.span
                  variants={{ low: { scaleY: 0 }, full: { scaleY: 1 } }}
                  transition={{
                    duration: 0.6,
                    delay: i * 0.05,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className={cn(
                    'relative w-full max-w-14 origin-bottom rounded-sm',
                    today ? 'bg-key' : 'bg-line-strong',
                  )}
                  style={{ height: `${(d / max) * 100}%` }}
                />
              </span>
              <span className={cn('text-ink-3', today && 'font-semibold text-ink')}>{name}</span>
            </li>
          )
        })}
      </m.ol>
    </section>
  )
}

function Rename({ project, onClose }: { project: Project | null; onClose: () => void }) {
  const app = useApp()
  return (
    <Dialog open={Boolean(project)} onClose={onClose} title="Rename your story">
      <form
        onSubmit={e => {
          e.preventDefault()
          const title = String(new FormData(e.currentTarget).get('title')).trim()
          if (project && title)
            app(library.projectEdited({ project: project.id, change: { title } }))
          onClose()
        }}
      >
        <input
          name="title"
          autoFocus
          aria-label="Name of your story"
          defaultValue={project?.title}
          className="field h-14 text-lg font-semibold"
        />
        <div className="mt-6 flex justify-end gap-2">
          <Button look="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button look="primary" type="submit">
            Rename
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
