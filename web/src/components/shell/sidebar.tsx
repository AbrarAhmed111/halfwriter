'use client'

import {
  BookOpen,
  Check,
  ChevronDown,
  CircleCheckBig,
  Download,
  House,
  LibraryBig,
  MessageCircle,
  PanelLeft,
  PenLine,
  Search,
  Settings2,
} from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { storyPages } from '@/components/story/story-pages'
import { StorySettings } from '@/components/story/story-settings'
import { Progress } from '@/components/ui/bits'
import { Bump, Tick, useLinger } from '@/components/ui/done'
import { Menu } from '@/components/ui/overlay'
import { IconButton } from '@/components/ui/tip'
import { desk } from '@/store/deskSlice'
import { onShelf } from '@/store/bin'
import { useApp, usePrefs, useStore } from '@/store/hooks'
import { wordsOn } from '@/utils/days'
import { cn, num } from '@/utils/text'
import type { Project } from '@/utils/types'
import { AccountMenu } from './account'
import { Chapters } from './chapters'
import { Mark } from './logo'
import { usePlace, useRouter } from './nav'
import { useToday } from './useToday'
import { WritingDays } from './writing-days'

/** Small screens slide the sidebar over the page. Large ones make room for it. */
const wide = () => window.innerWidth >= 1024

export function SidebarButton({ className }: { className?: string }) {
  const app = useApp()
  const { sidebar } = usePrefs()
  return (
    <IconButton
      label="Show menu"
      keys="Ctrl \"
      onClick={() =>
        app(wide() ? desk.prefsSet({ sidebar: true }) : desk.drawerSet(true))
      }
      className={cn(sidebar && 'lg:hidden', className)}
    >
      <PanelLeft />
    </IconButton>
  )
}

export function Sidebar({ project }: { project: Project }) {
  const app = useApp()
  const { sidebar } = usePrefs()
  const drawer = useStore(s => s.desk.drawer)
  const path = usePlace()
  const [editing, setEditing] = useState(false)
  const [counting, setCounting] = useState(false)
  const today = useToday()
  const settings = () => {
    app(desk.drawerSet(false))
    setEditing(true)
  }
  const days = () => {
    app(desk.drawerSet(false))
    setCounting(true)
  }

  useEffect(() => {
    app(desk.drawerSet(false))
  }, [app, path])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') app(desk.drawerSet(false))
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault()
        app(desk.prefsSet({ sidebar: !sidebar }))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [app, sidebar])

  return (
    <>
      <aside
        aria-label="Story menu"
        className={cn(
          'shrink-0 overflow-hidden transition-[width,visibility] duration-300 ease-out max-lg:hidden',
          sidebar ? 'visible w-[18rem]' : 'invisible w-2',
        )}
      >
        <Contents project={project} onSettings={settings} onDays={days} />
      </aside>
      {drawer && (
        <Drawer project={project} onSettings={settings} onDays={days} onClose={() => app(desk.drawerSet(false))} />
      )}
      <StorySettings project={editing ? project : null} onClose={() => setEditing(false)} />
      <WritingDays project={project} today={today} open={counting} onClose={() => setCounting(false)} />
    </>
  )
}

/** The menu over the page. It keeps the keyboard inside and gives it back on closing. */
function Drawer({
  project,
  onSettings,
  onDays,
  onClose,
}: {
  project: Project
  onSettings: () => void
  onDays: () => void
  onClose: () => void
}) {
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => opener?.focus({ preventScroll: true })
  }, [])

  const stay = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return
    const all = [
      ...box.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input'),
    ]
    const at = document.activeElement
    const end = e.shiftKey ? all[0] : all[all.length - 1]
    if (at !== end && !(e.shiftKey && at === box.current)) return
    e.preventDefault()
    ;(e.shiftKey ? all[all.length - 1] : all[0])?.focus()
  }

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div aria-hidden onClick={onClose} className="fade-in absolute inset-0 bg-black/35 dark:bg-black/60" />
      <aside
        ref={box}
        role="dialog"
        aria-modal
        aria-label="Story menu"
        tabIndex={-1}
        onKeyDown={stay}
        className="slide-in absolute inset-y-0 left-0 max-w-[calc(100vw-3rem)] overflow-hidden bg-desk shadow-pop outline-none"
      >
        <Contents project={project} onSettings={onSettings} onDays={onDays} />
      </aside>
    </div>
  )
}

function Contents({
  project,
  onSettings,
  onDays,
}: {
  project: Project
  onSettings: () => void
  onDays: () => void
}) {
  const app = useApp()
  const router = useRouter()
  const path = usePlace()
  const projects = useStore(s => s.library.projects)
  const base = `/projects/${project.id}`
  const here = path.slice(base.length + 1)
  const places = [
    {
      label: 'Home',
      slug: 'home',
      icon: House,
      on: ['home'],
    },
    {
      label: 'Write',
      slug: 'write',
      icon: PenLine,
      on: ['write', 'edit', 'history', 'export'],
    },
    {
      label: 'Story',
      slug: 'bible',
      icon: BookOpen,
      on: ['bible', 'plan', 'meet', 'timeline', 'threads', 'import'],
      count: project.facts.filter(f => f.status === 'proposed').length,
      means: 'new things noticed',
      look: 'bg-pencil-wash text-pencil',
    },
    {
      label: 'HalfWriter',
      slug: 'talk',
      icon: MessageCircle,
      on: ['talk', 'voice', 'memory'],
    },
    {
      label: 'Check',
      slug: 'continuity',
      icon: CircleCheckBig,
      on: ['continuity'],
      count: project.issues.filter(i => i.status === 'open').length,
      means: 'things to look at',
      look: 'bg-draft-wash text-draft',
    },
  ]
  const params = useSearchParams()
  const entry = here === 'bible' && project.entities.find(e => e.id === params.get('entry'))
  const inWorld = entry ? entry.kind !== 'character' : params.get('view') === 'world'
  /** The page of the story that is open. A talk with someone belongs to people. */
  const open = here === 'bible' ? (inWorld ? 'world' : 'people') : here === 'meet' ? 'people' : storyPages.find(p => p.path === here)?.id
  const today = wordsOn(project, useToday())
  const met = today >= project.dailyGoal
  const issues = places.find(p => p.slug === 'continuity')!.count
  const cleared = useLinger(Boolean(issues), 2400) && !issues

  return (
    <div className="flex h-full w-[18rem] max-w-full flex-col">
      <div className="flex items-center gap-0.5 px-3 pb-3 pt-3.5">
        <Menu
          label="Switch story"
          align="start"
          items={[
            ...onShelf(projects).map(p => ({
              label: p.title,
              icon:
                p.id === project.id ? <Check /> : <span className="w-[18px]" />,
              checked: p.id === project.id,
              onSelect: () => router.push(`/projects/${p.id}/write`),
            })),
            'divider' as const,
            {
              label: 'Story settings',
              icon: <Settings2 />,
              onSelect: onSettings,
            },
            {
              label: 'All stories',
              icon: <LibraryBig />,
              onSelect: () => router.push('/projects'),
            },
            {
              label: 'Download this story',
              icon: <Download />,
              onSelect: () => router.push(`${base}/export`),
            },
          ]}
          trigger={
            <button
              type="button"
              className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded px-2 text-left transition-colors hover:bg-ink/[0.05]"
            >
              <Mark className="h-[22px] w-[22px] shrink-0" />
              <span className="truncate text-base font-bold tracking-tight">
                {project.title}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-ink-3" />
            </button>
          }
        />
        <IconButton
          label="Search"
          keys="Ctrl K"
          onClick={() => app(desk.paletteSet(true))}
        >
          <Search />
        </IconButton>
        <IconButton
          label="Hide menu"
          keys="Ctrl \"
          onClick={() =>
            app(
              wide()
                ? desk.prefsSet({ sidebar: false })
                : desk.drawerSet(false),
            )
          }
        >
          <PanelLeft />
        </IconButton>
      </div>

      {/* On a short screen the pages and the chapters scroll as one, so neither squeezes the other out. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <nav aria-label="Story" className="shrink-0 space-y-0.5 px-3 pt-0.5">
        {places.map(p => {
          const on = p.on.includes(here)
          const inside = p.slug === 'bible' && on
          return (
            <div key={p.slug}>
            <Link
              href={`${base}/${p.slug}`}
              // With its pages listed below, one of those is the page.
              aria-current={on ? (inside ? 'true' : 'page') : undefined}
              className={cn(
                'flex h-10 items-center gap-3 rounded px-3 text-md font-semibold text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink coarse:h-11',
                on && 'bg-paper text-ink shadow-sheet hover:bg-paper',
              )}
            >
              <p.icon className="h-[19px] w-[19px]" />
              <span className="flex-1">{p.label}</span>
              {Boolean(p.count) && (
                <Bump
                  value={p.count!}
                  className={cn(
                    'tnum grid h-[22px] min-w-[22px] place-items-center rounded-full px-1.5 text-xs font-bold',
                    p.look,
                  )}
                >
                  <span className="sr-only">{p.means}: </span>
                  {p.count}
                </Bump>
              )}
              {p.slug === 'continuity' && cleared && (
                <Tick className="h-[18px] w-[18px] text-good" />
              )}
            </Link>
            {inside && (
              <ul className="my-1 ml-[1.35rem] border-l border-line-strong/70 pl-2.5">
                {storyPages.map(s => (
                  <li key={s.id}>
                    <Link
                      href={`${base}/${s.path}`}
                      aria-current={s.id === open ? 'page' : undefined}
                      className={cn(
                        'flex h-8 items-center rounded-[10px] px-2.5 font-medium text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink coarse:h-11',
                        s.id === open && 'bg-ink/[0.07] font-semibold text-ink',
                      )}
                    >
                      {s.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            </div>
          )
        })}
      </nav>

      <Chapters project={project} />
      </div>

      <div className="shrink-0 space-y-2 p-3">
        <button
          type="button"
          data-goal
          aria-haspopup="dialog"
          onClick={onDays}
          className="block w-full rounded px-3 pb-2 pt-1.5 text-left transition-colors hover:bg-ink/[0.05]"
        >
          <span className="tnum mb-2 block text-sm font-medium text-ink-2">
            {met ? (
              <span className="flex items-center gap-1.5 font-semibold text-good">
                <Tick /> Today’s goal is done
              </span>
            ) : (
              <>
                <span className="font-bold text-ink">{num(today)}</span>{' '}
                of {num(project.dailyGoal)} words today
              </>
            )}
          </span>
          <Progress
            value={today / project.dailyGoal}
            label="Words written today"
          />
        </button>
        <AccountMenu wide />
      </div>
    </div>
  )
}
