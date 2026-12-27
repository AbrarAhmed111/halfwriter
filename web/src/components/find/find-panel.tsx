'use client'

import { CaseSensitive, Replace, Undo2, WholeWord } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStore as useReduxStore } from 'react-redux'
import { useGo } from '@/components/shell/useGo'
import { Segmented } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { notify, notifyDone } from '@/components/ui/toast'
import { SidePanel } from '@/components/write/side-panel'
import { sameHit, type Hit } from '@/find/doc'
import { getKept, keep, useKept } from '@/find/kept'
import { finder, type Find } from '@/find/match'
import { pageOf } from '@/find/page'
import type { Rename } from '@/find/rename'
import { acceptRename, replaceHits, undoReplace } from '@/find/replace'
import { createSearch } from '@/find/search'
import { desk } from '@/store/deskSlice'
import { useApp, useStore } from '@/store/hooks'
import type created from '@/store/store'
import { chaptersOf, cn, num, scenesOf, type Place } from '@/utils/text'
import type { Project } from '@/utils/types'
import { reveal, unmark } from './reveal'

/** Rows drawn at first, and with every “Show more”. */
const ROWS = 100

const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`
const roomy = () => window.innerWidth >= 1024

/** A match with the words around it. In a preview, with the new words after the old. */
function Around({ hit: { line, from, to }, words }: { hit: Hit; words?: string }) {
  const { text } = line
  const start = from > 40 ? text.indexOf(' ', from - 36) + 1 || from - 36 : 0
  const end = text.length > to + 70 ? text.lastIndexOf(' ', to + 66) : text.length
  const found = text.slice(from, to)
  return (
    <>
      {start > 0 && '…'}
      {text.slice(Math.min(start, from), from)}
      {words === undefined ? (
        <mark className="whitespace-pre-wrap rounded-sm bg-key-wash px-0.5 text-key">{found}</mark>
      ) : (
        <>
          <del className="whitespace-pre-wrap text-ink-3">{found}</del>
          {words && (
            <ins className="ml-1 whitespace-pre-wrap rounded-sm bg-good-wash px-0.5 text-good no-underline">{words}</ins>
          )}
        </>
      )}
      {text.slice(to, Math.max(end, to))}
      {end < text.length && '…'}
    </>
  )
}

export default function FindPanel({ project, place }: { project: Project; place: Place }) {
  const app = useApp()
  const store = useReduxStore() as typeof created
  const go = useGo(project.id)
  const asked = useStore(s => s.desk.find)
  const kept = useKept(project.id)
  const { text, words, caps, whole, scope, done } = kept
  const [results, setResults] = useState<{ find: Find; hits: Hit[] } | null>(null)
  const [at, setAt] = useState(-1)
  const [rows, setRows] = useState(ROWS)
  const [preview, setPreview] = useState(false)
  /** Matches left out of the preview. */
  const [out, setOut] = useState<Hit[]>([])
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const search = useRef<ReturnType<typeof createSearch>>()
  search.current ??= createSearch()
  /** Where the focus goes once a replaced row is gone. */
  const next = useRef(-1)
  /** What the search reads when it is done, however long it took. */
  const now = useRef({ results, out, at })
  now.current = { results, out, at }

  const close = useCallback(() => app(desk.findSet(false)), [app])

  // Asked for, perhaps again: the words selected on the page are the ones to look for.
  useEffect(() => {
    const state = pageOf()?.editor.state
    const picked = state?.doc.textBetween(state.selection.from, state.selection.to, '\n').trim() ?? ''
    if (picked && picked.length <= 80 && !picked.includes('\n')) keep({ text: picked })
    input.current?.focus()
    requestAnimationFrame(() => input.current?.select())
  }, [asked])

  useEffect(
    () => () => {
      // On a phone it closed to show the match, which stays marked for a moment.
      if (roomy()) unmark()
      else setTimeout(unmark, 2600)
      if (roomy() && document.activeElement === document.body) pageOf()?.editor.commands.focus()
    },
    [],
  )

  /* ---------- Searching ---------- */

  const { parts } = project
  const scenes = useMemo(
    () => (scope === 'scene' ? [place.scene] : scope === 'chapter' ? place.chapter.scenes : scenesOf({ parts } as Project)),
    [scope, place.scene, place.chapter, parts],
  )
  const fresh = useRef('')
  useEffect(() => {
    const find = { text, caps, whole }
    const match = finder(find)
    // Other words, or somewhere else to look. An edit to the story keeps the list where it is.
    const query = JSON.stringify([find, scope])
    const same = fresh.current === query
    fresh.current = query
    if (!same) {
      setPreview(false)
      setOut([])
      setSaid('')
    }
    if (!match) {
      setResults(null)
      return
    }
    const run = new AbortController()
    void search.current!.search(scenes, match, run.signal).then(hits => {
      if (!hits || run.signal.aborted) return
      const { results: old, out: left, at: was } = now.current
      const current = same ? old?.hits[was] : undefined
      const found = current ? hits.findIndex(h => sameHit(h, current)) : -1
      setResults({ find, hits })
      setAt(found >= 0 ? found : same ? Math.min(was, hits.length - 1) : -1)
      if (!same) {
        setRows(ROWS)
        list.current?.scrollTo(0, 0)
      }
      if (same && left.length) {
        const still = hits.filter(h => left.some(l => sameHit(l, h)))
        setOut(still)
        // Better to look again than to replace something that was left out.
        if (still.length < left.length) {
          setPreview(false)
          setSaid('The page changed, so look through the list again.')
        }
      }
    })
    return () => run.abort()
  }, [text, caps, whole, scope, scenes])

  const hits = useMemo(() => results?.hits ?? [], [results])
  const chapters = useMemo(() => {
    const home = new Map(chaptersOf({ parts } as Project).flatMap((c, i) => c.scenes.map(s => [s.id, { id: c.id, no: i + 1, title: c.title }] as const)))
    const groups: { id: string; no: number; title: string; first: number; hits: Hit[] }[] = []
    hits.forEach((hit, i) => {
      const chapter = home.get(hit.scene)
      if (!chapter) return
      const last = groups[groups.length - 1]
      if (last?.id === chapter.id) last.hits.push(hit)
      else groups.push({ ...chapter, first: i, hits: [hit] })
    })
    return groups
  }, [hits, parts])

  /** The row for a match, or its replace button. */
  const row = (i: number, part = 'open') => list.current?.querySelector<HTMLElement>(`[data-${part}="${i}"]`)
  useEffect(() => {
    if (next.current < 0) return
    const i = Math.min(next.current, hits.length - 1)
    next.current = -1
    const button = row(i, 'swap')
    if (button) button.focus()
    else input.current?.focus()
  }, [hits])
  useEffect(() => {
    if (at >= rows) setRows(at + ROWS)
    else row(at)?.scrollIntoView({ block: 'nearest' })
  }, [at, rows])

  const show = (i: number) => {
    const hit = hits[i]
    if (!hit) return
    setAt(i)
    if (hit.scene !== place.scene.id) go(hit.scene)
    reveal(hit)
  }

  /** The next match after the caret, or after the last one shown. */
  const step = (by: 1 | -1) => {
    if (!hits.length) return
    if (at >= 0) return show((at + by + hits.length) % hits.length)
    const order = new Map(scenesOf(project).map((s, i) => [s.id, i]))
    const here = order.get(place.scene.id) ?? 0
    const caret = pageOf(place.scene.id)?.editor.state.selection.from ?? 0
    const after = hits.findIndex(h => {
      const scene = order.get(h.scene) ?? 0
      return scene > here || (scene === here && h.line.at + h.from >= caret)
    })
    show(by > 0 ? Math.max(after, 0) : (after < 0 ? hits.length : after || hits.length) - 1)
  }

  /* ---------- Replacing ---------- */

  const undo = () => {
    const last = getKept().done
    if (!last) return
    keep({ done: null })
    const left = undoReplace(store, last)
    const text = left
      ? `The old words are back, except in ${plural(left, 'place')} you changed since`
      : 'The old words are back'
    if (left) notify(text)
    else notifyDone(text)
    setSaid(text)
  }

  const replace = (which: Hit[]) => {
    if (!results) return
    const made = replaceHits(store, project.id, results.find, which, words, search.current!.docOf)
    if (!made) return setSaid('Those words changed on the page. Try again.')
    keep({ done: made.words === kept.refused ? { ...made, offers: [] } : made })
    const text = `${words ? 'Replaced' : 'Took out'} ${plural(made.count, 'match', 'matches')}`
    setSaid(text)
    notifyDone(text, undo)
    setPreview(false)
    setOut([])
  }

  /** Many at once take a moment, so the button says so before the work starts. */
  const replaceMany = (which: Hit[]) => {
    const work = () => {
      replace(which)
      setBusy(false)
      top.current?.focus()
    }
    if (which.length < 200) return work()
    setBusy(true)
    requestAnimationFrame(() => setTimeout(work))
  }

  const replaceOne = (i: number, focus = false) => {
    if (focus) next.current = i
    replace([hits[i]])
    setAt(i)
  }

  const rename = (offer: Rename, yes: boolean) => {
    if (!done) return
    keep({ done: yes ? acceptRename(store, done, offer) : { ...done, offers: done.offers.filter(o => o !== offer) }, ...(!yes && { refused: done.words }) })
    if (yes) setSaid(`${offer.now.name} is up to date`)
    top.current?.focus()
  }

  const total = hits.length
  const going = preview ? hits.filter(h => !out.includes(h)) : hits
  const verb = words ? 'Replace' : 'Take out'
  const status = !text
    ? ''
    : !results
      ? 'Looking…'
      : total
        ? `${num(total)} found in ${plural(chapters.length, 'chapter')}`
        : 'Nothing found'

  const toggle = (key: 'caps' | 'whole', label: string, icon: React.ReactNode) => (
    <IconButton label={label} active={kept[key]} onClick={() => keep({ [key]: !kept[key] })} className="[&_svg]:!h-5 [&_svg]:!w-5">
      {icon}
    </IconButton>
  )

  return (
    <SidePanel title="Find and replace" onClose={close}>
      <div
        data-find
        className="flex h-full flex-col"
        onKeyDown={e => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          if (preview) {
            setPreview(false)
            input.current?.focus()
          } else close()
        }}
      >
        <div className="shrink-0 space-y-2.5 border-b border-line px-5 pb-4">
          <div className="flex items-center gap-1">
            <input
              ref={input}
              className="field min-w-0 flex-1"
              aria-label="Find"
              placeholder="Find"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="search"
              value={text}
              onChange={e => keep({ text: e.target.value })}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  row(Math.max(at, 0))?.focus()
                }
                if (e.key !== 'Enter') return
                e.preventDefault()
                step(e.shiftKey ? -1 : 1)
              }}
            />
            {toggle('caps', 'Match capitals', <CaseSensitive />)}
            {toggle('whole', 'Whole words', <WholeWord />)}
          </div>
          <input
            className="field w-full"
            aria-label="Replace with"
            placeholder="Replace with"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={words}
            onChange={e => keep({ words: e.target.value })}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing || preview) return
              e.preventDefault()
              // The first Enter shows what is about to change.
              if (at < 0) step(1)
              else if (words && hits[at]) replaceOne(at)
            }}
          />
          <Segmented
            label="Where to look"
            value={scope}
            onChange={scope => keep({ scope })}
            options={[
              { id: 'scene', label: 'Scene' },
              { id: 'chapter', label: 'Chapter' },
              { id: 'book', label: 'Whole book' },
            ]}
          />
          {preview ? (
            <div className="flex gap-2">
              <Button look="primary" className="flex-1" busy={busy} disabled={!going.length} onClick={() => replaceMany(going)}>
                {verb} {num(going.length)}
              </Button>
              <Button look="quiet" onClick={() => setPreview(false)}>
                Back
              </Button>
            </div>
          ) : (
            <Button
              className="w-full"
              disabled={!total}
              onClick={() => {
                setOut([])
                setSaid('')
                setPreview(true)
                top.current?.focus()
              }}
            >
              {verb} all…
            </Button>
          )}
        </div>

        <div ref={top} tabIndex={-1} className="shrink-0 space-y-3 px-5 pt-3 outline-none">
          <p role="status" className="text-sm text-ink-3">
            {[said, preview ? 'Untick what should stay as it is' : status].filter(Boolean).join('. ')}
          </p>
          {done && !preview && (
            <div className="flex items-center gap-2 rounded bg-desk-soft py-1.5 pl-3.5 pr-1.5 text-sm">
              <span className="min-w-0 flex-1 break-words">
                {done.words ? <>“{done.find}” became “{done.words}”</> : <>“{done.find}” was taken out</>}
              </span>
              <Button size="sm" look="quiet" className="coarse:h-10" onClick={() => {
                undo()
                top.current?.focus()
              }}>
                <Undo2 className="h-4 w-4" /> Undo
              </Button>
            </div>
          )}
          {!preview &&
            done?.offers.map(offer => {
              const { was, now } = offer
              const renamed = now.name !== was.name
              return (
                <div key={was.id} role="group" aria-label={`Update ${was.name}`} className="rounded bg-key-wash p-3.5 text-sm">
                  <p>
                    {renamed
                      ? `Call ${was.name} “${now.name}” in People too? “${was.name}” stays as another name.`
                      : `Add “${now.aliases.find(a => !was.aliases.includes(a))}” as another name for ${was.name} in People?`}
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <Button size="sm" look="primary" className="coarse:h-10" onClick={() => rename(offer, true)}>
                      {renamed ? 'Change the name' : 'Add the name'}
                    </Button>
                    <Button size="sm" look="quiet" className="coarse:h-10" onClick={() => rename(offer, false)}>
                      No
                    </Button>
                  </div>
                </div>
              )
            })}
        </div>

        <div
          ref={list}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-6"
          onKeyDown={e => {
            const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
            const from = (e.target as HTMLElement).closest('li')?.querySelector<HTMLElement>('[data-open]')
            if (!by || !from) return
            e.preventDefault()
            const to = row(Number(from.dataset.open) + by)
            if (to) to.focus()
            else if (by < 0) input.current?.focus()
          }}
        >
          {chapters
            .filter(c => c.first < rows)
            .map(c => (
              <section key={c.id} aria-label={`Chapter ${c.no}`} className="pt-3">
                <div className="flex min-h-9 items-center gap-2 px-2.5">
                  <h3 className="min-w-0 flex-1 truncate font-bold">
                    Chapter {c.no} <span className="font-medium text-ink-3">{c.title}</span>
                  </h3>
                  {/* With no new words this would only delete. That goes through the preview. */}
                  {preview || scope !== 'book' || !words ? (
                    <span className="tnum text-sm text-ink-3">{num(c.hits.length)}</span>
                  ) : (
                    <Button
                      size="sm"
                      look="quiet"
                      className="coarse:h-10"
                      aria-label={`${verb} all ${num(c.hits.length)} in chapter ${c.no}`}
                      onClick={() => replaceMany(c.hits)}
                    >
                      {verb} {num(c.hits.length)}
                    </Button>
                  )}
                </div>
                <ul>
                  {c.hits.slice(0, rows - c.first).map((hit, j) => {
                    const i = c.first + j
                    if (preview) {
                      const off = out.includes(hit)
                      return (
                        <li key={i}>
                          <label className={cn('flex cursor-pointer gap-3 rounded px-2.5 py-2 hover:bg-desk-soft', off && 'opacity-55')}>
                            <input
                              type="checkbox"
                              data-open={i}
                              checked={!off}
                              onChange={() => setOut(o => (off ? o.filter(h => h !== hit) : [...o, hit]))}
                              className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--key))] coarse:h-5 coarse:w-5"
                            />
                            <span className="min-w-0 break-words">
                              <Around hit={hit} words={off ? undefined : words} />
                            </span>
                          </label>
                        </li>
                      )
                    }
                    return (
                      <li key={i} className={cn('group flex items-start rounded hover:bg-desk-soft', i === at && 'bg-desk-soft')}>
                        <button
                          type="button"
                          data-open={i}
                          aria-current={i === at || undefined}
                          onClick={() => {
                            show(i)
                            // It covers the page here.
                            if (!roomy()) close()
                          }}
                          className="min-w-0 flex-1 break-words px-2.5 py-2 text-left"
                        >
                          <Around hit={hit} />
                        </button>
                        {words && (
                          <IconButton
                            data-swap={i}
                            label="Replace this one"
                            tip="top"
                            onClick={() => replaceOne(i, true)}
                            className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100 coarse:opacity-100"
                          >
                            <Replace />
                          </IconButton>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          {total > rows && (
            <div className="px-2.5 pt-4">
              <Button className="w-full" onClick={() => setRows(r => r + ROWS * 2)}>
                Show more
              </Button>
            </div>
          )}
          {!text && (
            <p className="px-2.5 pt-2 text-sm text-ink-3 coarse:hidden">
              To search with your browser instead, press the same keys again.
            </p>
          )}
        </div>
      </div>
    </SidePanel>
  )
}
