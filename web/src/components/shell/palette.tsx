'use client'

import {
  BookOpen,
  CornerDownLeft,
  FileText,
  Replace,
  Search,
  Settings,
  Tag,
} from 'lucide-react'
import { useParams, usePathname } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Keys, mac } from '@/components/ui/bits'
import { desk } from '@/store/deskSlice'
import { onShelf } from '@/store/bin'
import { useApp, useStore } from '@/store/hooks'
import { openSample } from '@/sample/open'
import { SAMPLE } from '@/utils/storage'
import { clip, findScenes } from '@/utils/cowriter'
import { chaptersOf, cn, locate, toParagraphs, wordAt } from '@/utils/text'
import type { Project } from '@/utils/types'
import { useRouter } from './nav'
import { useGo } from './useGo'

interface Hit {
  id: string
  group: string
  icon: ReactNode
  title: ReactNode
  detail?: ReactNode
  run: () => void
}

/** A passage trimmed around the first match, with the match marked. */
function Snippet({ text, term }: { text: string; term: string }) {
  const at = wordAt(text, term)
  if (at < 0) return <>{clip(text, 130)}</>
  const start = at > 50 ? text.indexOf(' ', at - 45) + 1 : 0
  return (
    <>
      {start > 0 && '…'}
      {text.slice(start, at)}
      <mark className="rounded-sm bg-key-wash px-0.5 text-key">
        {text.slice(at, at + term.length)}
      </mark>
      {clip(text.slice(at + term.length), 80)}
    </>
  )
}

export function Palette() {
  const app = useApp()
  const router = useRouter()
  const open = useStore(s => s.desk.palette)
  const { id } = useParams<{ id?: string }>()
  const projects = useStore(s => s.library.projects)
  const project = id ? projects[id] : undefined
  const writing = usePathname() === `/projects/${id}/write`

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        app(desk.paletteSet(true))
      }
      // Only where there is a page to search. From inside the panel, the browser’s own search opens.
      if (
        writing &&
        (mac ? e.metaKey : e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'f' &&
        !document.querySelector('dialog[open]') &&
        !(e.target as Element).closest?.('[data-find]')
      ) {
        e.preventDefault()
        app(desk.findSet(true))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [app, writing])

  if (!open) return null
  return (
    <Finder
      key={id}
      project={project}
      projects={onShelf(projects)}
      go={path => router.push(path)}
      close={() => app(desk.paletteSet(false))}
    />
  )
}

function Finder({
  project,
  projects,
  go,
  close,
}: {
  project?: Project
  projects: Project[]
  go: (path: string) => void
  close: () => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const app = useApp()
  const open = useGo(project?.id ?? '')

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const hits = useMemo<Hit[]>(() => {
    const q = query.trim().toLowerCase()
    const out: Hit[] = []
    if (project && q.length > 1) {
        chaptersOf(project)
          .flatMap(c => c.scenes)
          .flatMap(s =>
            toParagraphs(s.html).map(text => ({ scene: s.id, text })),
          )
          .filter(p => wordAt(p.text, q) >= 0)
          .slice(0, 7)
          .forEach((p, i) => {
            const at = locate(project, p.scene)!
            out.push({
              id: `p${i}`,
              group: 'In your story',
              icon: <FileText />,
              title: <Snippet text={p.text} term={query.trim()} />,
              detail: `Chapter ${at.chapterNo}`,
              run: () => open(p.scene, p.text.slice(0, 60)),
            })
          })
      const found = new Set(out.map(h => h.id))
      // Few exact matches: add chapters that are about the same thing.
      if (found.size < 3 && q.length > 3)
        findScenes(project, q, 4).forEach((p, i) => {
          const at = locate(project, p.scene)!
          out.push({
            id: `m${i}`,
            group: 'Sounds like this',
            icon: <FileText />,
            title: clip(p.paragraph, 130),
            detail: `Chapter ${at.chapterNo}`,
            run: () => open(p.scene, p.paragraph.slice(0, 60)),
          })
        })
    }
    if (project) {
      project.entities
        .filter(
          e =>
            q &&
            [e.name, ...e.aliases, e.role].join(' ').toLowerCase().includes(q),
        )
        .slice(0, 5)
        .forEach(e =>
          out.push({
            id: e.id,
            group: 'People and world',
            icon: <Tag />,
            title: e.name,
            detail: e.role,
            run: () => go(`/projects/${project.id}/bible?entry=${e.id}`),
          }),
        )
      chaptersOf(project).forEach((c, i) => {
        if (
          q &&
          (c.title.toLowerCase().includes(q) || `chapter ${i + 1}` === q)
        )
          out.push({
            id: c.id,
            group: 'Chapters',
            icon: <BookOpen />,
            title: c.title,
            detail: `Chapter ${i + 1}`,
            run: () => open(c.scenes[0].id),
          })
      })
      ;[
        ['Home', 'home'],
        ['Write', 'write'],
        ['Edit', 'edit'],
        ['People', 'bible'],
        ['World', 'bible?view=world'],
        ['Plan', 'plan'],
        ['HalfWriter', 'talk'],
        ['Talk to a character', 'meet'],
        ['Timeline', 'timeline'],
        ['Plot', 'threads'],
        ['Check', 'continuity'],
        ['Style', 'voice'],
        ['Memory', 'memory'],
        ['Older versions', 'history'],
        ['Download', 'export'],
      ].forEach(([label, slug]) => {
        if (!q || label.toLowerCase().includes(q))
          out.push({
            id: slug,
            group: 'Go to',
            icon: <CornerDownLeft />,
            title: label,
            run: () => go(`/projects/${project.id}/${slug}`),
          })
      })
      if (!q || 'find and replace'.includes(q))
        out.push({
          id: 'find',
          group: 'Go to',
          icon: <Replace />,
          title: 'Find and replace',
          run: () => {
            app(desk.findSet(true))
            go(`/projects/${project.id}/write`)
          },
        })
    }
    projects.forEach(p => {
      if (p.id !== project?.id && p.id !== SAMPLE && (!q || p.title.toLowerCase().includes(q)))
        out.push({
          id: p.id,
          group: 'Your stories',
          icon: <BookOpen />,
          title: p.title,
          detail: p.genre,
          run: () => go(`/projects/${p.id}/write`),
        })
    })
    if (!q || 'sample story'.includes(q))
      out.push({
        id: 'sample',
        group: 'Your stories',
        icon: <BookOpen />,
        title: 'Sample story',
        run: () => void openSample().then(go),
      })
    if (!q || 'settings'.includes(q))
      out.push({
        id: 'settings',
        group: 'Your stories',
        icon: <Settings />,
        title: 'Settings',
        run: () => go('/settings'),
      })
    return out
  }, [app, query, project, projects, go, open])

  const choose = (hit?: Hit) => {
    if (!hit) return
    close()
    hit.run()
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Search the story"
      onClose={close}
      onClick={e => e.target === e.currentTarget && close()}
      className="pop-in mx-auto mb-auto mt-[12vh] w-[min(40rem,calc(100vw-1.5rem))] max-sm:mt-3 overflow-hidden rounded-xl bg-raised p-0 text-ink shadow-pop backdrop:bg-ink/25 dark:backdrop:bg-black/60"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="h-4 w-4 shrink-0 text-ink-3" />
        <input
          autoFocus
          value={query}
          onChange={e => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setIndex(i => Math.min(i + 1, hits.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex(i => Math.max(i - 1, 0))
            } else if (e.key === 'Enter') choose(hits[index])
          }}
          role="combobox"
          aria-expanded
          aria-controls="palette-hits"
          aria-activedescendant={
            hits[index] ? `hit-${hits[index].id}` : undefined
          }
          placeholder={
            project ? 'Search your story' : 'Find a story'
          }
          className="h-12 flex-1 bg-transparent text-md placeholder:text-ink-3 focus:outline-none"
        />
      </div>
      <div
        id="palette-hits"
        role="listbox"
        aria-label="Results"
        className="max-h-[52vh] overflow-y-auto overscroll-contain p-1.5"
      >
        {hits.map((hit, i) => (
          <div key={hit.group + hit.id}>
            {hits[i - 1]?.group !== hit.group && (
              <p className="px-2.5 pb-1 pt-2.5 text-xs font-medium text-ink-3">
                {hit.group}
              </p>
            )}
            <button
              type="button"
              id={`hit-${hit.id}`}
              role="option"
              aria-selected={i === index}
              tabIndex={-1}
              ref={el => {
                if (i === index) el?.scrollIntoView({ block: 'nearest' })
              }}
              onPointerMove={() => i !== index && setIndex(i)}
              onClick={() => choose(hit)}
              className={cn(
                'flex w-full items-start gap-3 rounded px-2.5 py-2 text-left [&_svg]:mt-0.5 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:text-ink-3',
                i === index && 'bg-desk-soft',
              )}
            >
              {hit.icon}
              <span className="min-w-0 flex-1">{hit.title}</span>
              {hit.detail && (
                <span className="tnum shrink-0 text-sm text-ink-3">
                  {hit.detail}
                </span>
              )}
            </button>
          </div>
        ))}
        {!hits.length && (
          <p className="px-4 py-10 text-center text-ink-2">
            Nothing matches “{query}”.
          </p>
        )}
      </div>
      <div className="flex gap-4 border-t border-line bg-desk-soft px-4 py-2 text-xs text-ink-3 coarse:hidden">
        <span className="flex items-center gap-1.5">
          <Keys keys="↑ ↓" /> to move
        </span>
        <span className="flex items-center gap-1.5">
          <Keys keys="Enter" /> to open
        </span>
        <span className="flex items-center gap-1.5">
          <Keys keys="Esc" /> to close
        </span>
      </div>
    </dialog>
  )
}
