'use client'

import {
  ALargeSmall,
  CloudOff,
  Download,
  Ellipsis,
  History,
  LoaderCircle,
  Maximize,
  MessageCircle,
  Minus,
  NotebookText,
  Plus,
  Replace,
  Scan,
  SpellCheck,
  SquarePen,
  TriangleAlert,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from '@/components/shell/nav'
import { useRef, useState } from 'react'
import { SidebarButton } from '@/components/shell/sidebar'
import { useNarrow } from '@/components/shell/useNarrow'
import { Keys, pickWithArrows, Segmented, Switch } from '@/components/ui/bits'
import { Bump, Tick } from '@/components/ui/done'
import { Floating, Menu, type Anchor } from '@/components/ui/overlay'
import { IconButton } from '@/components/ui/tip'
import { desk, type Font, type Panel } from '@/store/deskSlice'
import { useApp, usePrefs, useStore } from '@/store/hooks'
import { chapterWords, cn, num, type Place } from '@/utils/text'
import { themes } from '@/utils/theme'
import type { Project } from '@/utils/types'

const fonts: { id: Font; label: string; family: string }[] = [
  { id: 'classic', label: 'Classic', family: 'font-serif' },
  { id: 'modern', label: 'Modern', family: 'font-sans' },
  { id: 'typewriter', label: 'Typewriter', family: 'font-typewriter' },
]

export function WriteHeader({
  project,
  place,
  onDetails,
  onFullscreen,
}: {
  project: Project
  place: Place
  onDetails: () => void
  onFullscreen: () => void
}) {
  const app = useApp()
  const router = useRouter()
  const { panel } = usePrefs()
  const failed = useStore(s => s.desk.keeping === 'failed')
  const saving = useStore(s => s.desk.saving === 'saving' || s.desk.keeping === 'waiting')
  const finding = useStore(s => s.desk.find > 0)
  const offline = useStore(s => s.desk.offline)
  const signedOut = useStore(s => s.memory.owner === null)
  const [look, setLook] = useState<Anchor | null>(null)
  const narrow = useNarrow()
  const bar = useRef<HTMLElement>(null)
  const waiting = project.facts.filter(
    f => f.status === 'proposed' && f.scene === place.scene.id,
  ).length

  const side = (id: Panel, label: string, icon: React.ReactNode, count = 0) => (
    <button
      type="button"
      aria-pressed={panel === id && !finding}
      aria-label={count ? `${label}, ${count} new` : label}
      title={label}
      onClick={() => app(desk.prefsSet({ panel: panel === id && !finding ? null : id }))}
      className={cn(
        'flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-2.5 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink sm:px-3.5 coarse:h-10',
        panel === id && !finding && 'bg-key-wash text-ink hover:bg-key-wash',
      )}
    >
      {icon}
      <span className="sm:[@container(max-width:29rem)]:hidden">{label}</span>
      {count > 0 && (
        <Bump
          value={count}
          className="tnum pop-in grid h-5 min-w-5 place-items-center rounded-full bg-pencil-wash px-1.5 text-xs font-bold text-pencil"
        >
          {count}
        </Bump>
      )}
    </button>
  )

  return (
    <header ref={bar} className="h-14 shrink-0 px-3 sm:px-4">
      {/* A panel beside the page takes its room from here, so what gives way goes by this width and not the screen’s. */}
      <div className="flex h-full items-center gap-1 [container-type:inline-size]">
      <SidebarButton />
      <p className="tnum flex min-w-0 items-center gap-3 truncate pl-2 text-ink-3 [@container(max-width:19rem)]:opacity-0">
        <span className="shrink-0 font-semibold text-ink">
          <span className="[@container(max-width:24rem)]:sr-only">Chapter </span>
          {place.chapterNo}
        </span>
        <span className="max-sm:hidden [@container(max-width:36rem)]:hidden">
          {num(chapterWords(place.chapter))} words
        </span>
        <span role="status" className="flex items-center gap-1 text-sm">
          {failed ? (
            <TriangleAlert className="h-3.5 w-3.5 text-proof" />
          ) : saving ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          ) : offline ? (
            <CloudOff className="h-3.5 w-3.5" />
          ) : (
            <Tick className="text-good" />
          )}
          <span className="max-sm:sr-only [@container(max-width:29rem)]:sr-only">
            {failed ? 'Not saved' : saving ? 'Saving' : offline ? 'Saved on this device only' : 'Saved'}
            {signedOut && !failed && !saving && !offline && (
              <span className="[@container(max-width:42rem)]:sr-only"> in this browser</span>
            )}
          </span>
        </span>
      </p>

      <div className="ml-auto flex items-center gap-1">
        <IconButton
          label="How the page looks"
          className="max-sm:hidden"
          aria-expanded={Boolean(look)}
          onClick={e => {
            const { left, right, top, bottom } =
              e.currentTarget.getBoundingClientRect()
            setLook({ left, right, top, bottom })
          }}
        >
          <ALargeSmall className="!h-[22px] !w-[22px]" />
        </IconButton>
        <Menu
          label="More"
          items={[
            // On a phone these two have no room of their own.
            ...(narrow
              ? [
                  {
                    label: 'Edit this chapter',
                    icon: <SpellCheck />,
                    onSelect: () => router.push(`/projects/${project.id}/edit`),
                  },
                  {
                    label: 'How the page looks',
                    icon: <ALargeSmall />,
                    onSelect: () => {
                      const { right, top, bottom } = bar.current!.getBoundingClientRect()
                      setLook({ left: right - 12, right: right - 12, top, bottom: bottom - 8 })
                    },
                  },
                  'divider' as const,
                ]
              : []),
            {
              label: 'Hide everything but the page',
              icon: <Scan />,
              onSelect: () => app(desk.focusSet(true)),
            },
            {
              label: 'Full screen',
              icon: <Maximize />,
              onSelect: onFullscreen,
            },
            'divider',
            {
              label: 'Find and replace',
              icon: <Replace />,
              hint: <Keys keys="Ctrl F" />,
              onSelect: () => app(desk.findSet(true)),
            },
            {
              label: 'Who and where',
              icon: <SquarePen />,
              onSelect: onDetails,
            },
            {
              label: 'Older versions',
              icon: <History />,
              onSelect: () => router.push(`/projects/${project.id}/history`),
            },
            {
              label: 'Download',
              icon: <Download />,
              onSelect: () => router.push(`/projects/${project.id}/export`),
            },
          ]}
          trigger={
            <button
              type="button"
              aria-label="More"
              className="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10 coarse:w-10"
            >
              <Ellipsis className="h-[18px] w-[18px]" />
            </button>
          }
        />
        <span className="mx-1 h-5 w-px bg-line max-sm:hidden" />
        <Link
          href={`/projects/${project.id}/edit`}
          aria-label="Edit this chapter"
          title="Edit this chapter"
          className="flex h-9 items-center gap-2 rounded-full px-2.5 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink max-sm:hidden sm:px-3.5 coarse:h-10"
        >
          <SpellCheck className="h-[18px] w-[18px]" />
          <span className="[@container(max-width:36rem)]:hidden">Edit</span>
        </Link>
        {side(
          'notes',
          'Notes',
          <NotebookText className="h-[18px] w-[18px]" />,
          waiting,
        )}
        {side('chat', 'HalfWriter', <MessageCircle className="h-[18px] w-[18px]" />)}
      </div>
      </div>

      {look && <PageLook anchor={look} onClose={() => setLook(null)} />}
    </header>
  )
}

function PageLook({
  anchor,
  onClose,
}: {
  anchor: Anchor
  onClose: () => void
}) {
  const app = useApp()
  const prefs = usePrefs()
  const set = (change: Partial<typeof prefs>) => app(desk.prefsSet(change))
  const step =
    'grid h-9 w-9 place-items-center rounded-full bg-ink/[0.06] hover:bg-ink/10 disabled:opacity-40'
  return (
    <Floating
      anchor={anchor}
      align="end"
      onClose={onClose}
      label="How the page looks"
    >
      <div className="w-[20rem] max-w-[calc(100vw-1.5rem)] space-y-5 p-5">
        <div
          role="radiogroup"
          aria-label="Font"
          onKeyDown={e => pickWithArrows(e, fonts.map(f => f.id), prefs.font, font => set({ font }))}
          className="grid grid-cols-3 gap-2"
        >
          {fonts.map(f => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={prefs.font === f.id}
              tabIndex={prefs.font === f.id ? 0 : -1}
              onClick={() => set({ font: f.id })}
              className={cn(
                'rounded border-2 border-transparent bg-desk-soft pb-2 pt-2.5 text-sm font-medium text-ink-2 transition-colors hover:text-ink',
                prefs.font === f.id && 'border-key text-ink',
              )}
            >
              <span className={cn('block text-xl', f.family)}>Aa</span>
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <span className="font-medium">Text size</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Smaller text"
              disabled={prefs.size <= 15}
              onClick={() => set({ size: prefs.size - 1 })}
              className={step}
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="tnum w-8 text-center font-semibold">
              {prefs.size}
            </span>
            <button
              type="button"
              aria-label="Bigger text"
              disabled={prefs.size >= 26}
              onClick={() => set({ size: prefs.size + 1 })}
              className={step}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>
        <Segmented
          label="Page width"
          value={
            prefs.measure < 60
              ? 'narrow'
              : prefs.measure > 72
                ? 'wide'
                : 'normal'
          }
          onChange={w =>
            set({ measure: { narrow: 54, normal: 66, wide: 80 }[w] })
          }
          options={[
            { id: 'narrow', label: 'Narrow' },
            { id: 'normal', label: 'Normal' },
            { id: 'wide', label: 'Wide' },
          ]}
        />
        <Segmented
          label="Light or dark"
          value={prefs.theme}
          onChange={theme => set({ theme })}
          options={themes}
        />
        <Switch
          label="Fade other paragraphs"
          on={prefs.dim}
          onChange={dim => set({ dim })}
        />
        <Switch
          label="Keep my line in the middle"
          on={prefs.typewriter}
          onChange={typewriter => set({ typewriter })}
        />
      </div>
    </Floating>
  )
}
