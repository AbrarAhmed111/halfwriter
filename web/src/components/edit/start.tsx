'use client'

import { Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { ConnectButton } from '@/components/settings/connect-button'
import { useRouter } from '@/components/shell/nav'
import { Page } from '@/components/shell/page'
import { pickWithArrows, Switch } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { bare } from '@/edit/format'
import { modeOf, modes } from '@/edit/modes'
import { listEdits, parasFor, removeEdit, requestsFor, startEdit } from '@/edit/run'
import type { Mode } from '@/edit/types'
import { anyConnected } from '@/store/aisSlice'
import { useStore } from '@/store/hooks'
import { examplesFor } from '@/utils/examples'
import { ago, chaptersOf, cn, countWords, locate, num } from '@/utils/text'
import type { Project } from '@/utils/types'

const standing = { working: 'Not finished', review: 'Waiting for you', finished: 'Done' }

export function Start({ project, scene, only }: { project: Project; scene?: string; only?: { from: number; to: number } }) {
  const router = useRouter()
  const connected = useStore(s => anyConnected(s.ais))
  const lines = useStore(s => s.edits.lists[project.id])
  const chapters = chaptersOf(project).map((c, i) => ({ ...c, no: i + 1 })).filter(c => c.scenes.some(s => s.words > 0))
  const here = locate(project, scene ?? project.current)
  // A chapter's id, a scene's id, or the words that were selected.
  const [target, setTarget] = useState(only && scene ? 'passage' : (scene ?? here?.chapter.id ?? ''))
  const [chosen, setMode] = useState<Mode>(only ? 'line' : 'copy')
  // Changes are decided a chapter at a time. Only an opinion makes sense about all of it.
  const mode = target === 'book' ? 'develop' : chosen
  const offered = target === 'book' ? modes.filter(m => m.id === 'develop') : modes
  const [wish, setWish] = useState('')
  const [seconds, setSeconds] = useState<Partial<Record<Mode, boolean>>>({})
  const [failed, setFailed] = useState(false)
  const second = seconds[mode] ?? modeOf(mode).second

  useEffect(() => {
    listEdits(project.id).catch(error => {
      console.error('Edits could not be listed:', error)
      setFailed(true)
    })
  }, [project.id])

  const known = target === 'passage' || target === 'book' || chapters.some(c => c.id === target || c.scenes.some(s => s.id === target))
  const picked = known ? target : (chapters[0]?.id ?? '')
  const wanted = useMemo(() => {
    if (picked === 'passage' && scene) return { scenes: [scene], only }
    if (picked === 'book') return { scenes: chapters.flatMap(c => c.scenes.map(s => s.id)) }
    const chapter = chapters.find(c => c.id === picked)
    return { scenes: chapter ? chapter.scenes.map(s => s.id) : [picked] }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `chapters` is made anew each time from `project`.
  }, [picked, scene, only, project.parts])
  const paras = useMemo(() => parasFor(project, wanted), [project, wanted])
  const words = useMemo(() => paras.reduce((n, p) => n + countWords(bare(p.text)), 0), [paras])
  const requests = paras.length ? requestsFor(paras, mode, second) : 0

  const begin = () => {
    const id = startEdit(project.id, { ...wanted, mode, wish, second })
    if (id) router.push(`/projects/${project.id}/edit?doc=${id}`)
  }

  return (
    <Page
      title="Edit"
      lead="HalfWriter reads as an editor. You see every change first, and nothing in your story moves until you accept it."
      className="max-w-4xl"
    >
      {!chapters.length ? (
        <p className="text-ink-2">There’s nothing to edit yet. <LinkButton look="primary" size="sm" className="ml-3" href={`/projects/${project.id}/write`}>Start writing</LinkButton></p>
      ) : (
        <form className="space-y-8" onSubmit={e => (e.preventDefault(), begin())}>
          <label className="block max-w-md font-semibold">
            What to edit
            <select
              value={picked}
              onChange={e => setTarget(e.target.value)}
              className="mt-2 block h-11 w-full rounded-lg border border-line bg-raised px-3 font-normal"
            >
              {only && scene && <option value="passage">The words you selected</option>}
              {chapters.length > 1 && <option value="book">The whole book, for story feedback</option>}
              {chapters.map(c => (
                <optgroup key={c.id} label={`Chapter ${c.no}: ${c.title}`}>
                  <option value={c.id}>Whole chapter {c.no}</option>
                  {c.scenes.length > 1 && c.scenes.filter(s => s.words > 0).map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                </optgroup>
              ))}
            </select>
          </label>

          <div>
            <h2 id="how-far" className="font-semibold">How far it may go</h2>
            <div
              role="radiogroup"
              aria-labelledby="how-far"
              onKeyDown={e => pickWithArrows(e, offered.map(m => m.id), mode, setMode)}
              className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line"
            >
              {offered.map(m => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={m.id === mode}
                  tabIndex={m.id === mode ? 0 : -1}
                  onClick={() => setMode(m.id)}
                  className={cn('flex w-full gap-x-6 px-5 py-3.5 text-left transition-colors hover:bg-ink/[0.03] max-sm:flex-col', m.id === mode && 'bg-key-wash hover:bg-key-wash')}
                >
                  <span className="w-32 shrink-0 font-semibold">{m.label}</span>
                  <span className="text-ink-2">{m.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="block font-semibold">
            Anything to keep in mind? <span className="font-normal text-ink-3">If you like</span>
            <input
              value={wish}
              maxLength={300}
              onChange={e => setWish(e.target.value)}
              placeholder={examplesFor(project).keep}
              className="mt-2 block h-11 w-full rounded-lg border border-line bg-raised px-3.5 font-normal placeholder:text-ink-3"
            />
          </label>

          {mode !== 'develop' && (
            <Switch
              on={second}
              onChange={on => setSeconds(s => ({ ...s, [mode]: on }))}
              label="Compare every change with my original"
              hint="A second reading looks for anything that would change the story. It takes about twice as many requests."
            />
          )}

          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" size="lg" look="cowriter" disabled={!connected || !paras.length}>Start</Button>
            <p className="tnum text-ink-3">
              {!connected ? <>Editing takes an AI. <ConnectButton size="sm" look="outline" className="ml-2" /></>
                : `${num(words)} words, about ${requests} ${requests === 1 ? 'request' : 'requests'} to your AI`}
            </p>
          </div>
        </form>
      )}

      {failed && <p role="status" className="mt-10 text-draft">Your earlier edits couldn’t be loaded. Try again in a moment.</p>}
      {Boolean(lines?.length) && (
        <section className="mt-14">
          <h2 className="text-lg font-bold">Earlier edits</h2>
          <ul className="mt-2 divide-y divide-line">
            {lines!.map(l => (
              <li key={l.id} className="flex items-center gap-3 py-1.5">
                <button
                  type="button"
                  onClick={() => router.push(`/projects/${project.id}/edit?doc=${l.id}`)}
                  className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 rounded-lg px-2 py-2 text-left transition-colors hover:bg-ink/[0.04]"
                >
                  <span className="font-semibold">{l.name}</span>
                  <span className="text-ink-2">{modeOf(l.mode).label}</span>
                  <span className={cn('ml-auto text-sm text-ink-3', l.status === 'review' && 'font-semibold text-pencil')}>{standing[l.status]}, {ago(l.at)}</span>
                </button>
                <IconButton label={`Delete the edit of ${l.name}`} onClick={() => void removeEdit(project.id, l.id)}><Trash2 /></IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  )
}
