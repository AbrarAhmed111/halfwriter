'use client'

import { ArrowUp, Check, Ellipsis, Eraser, Eye, RotateCcw, Square, Undo2, X } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Source } from '@/components/story/source'
import { AiMark } from '@/components/ui/ai-mark'
import { Button, LinkButton } from '@/components/ui/button'
import { Dialog, Menu } from '@/components/ui/overlay'
import { notifyDone } from '@/components/ui/toast'
import { desk } from '@/store/deskSlice'
import { useApp, useStore } from '@/store/hooks'
import store, { type AppDispatch } from '@/store/store'
import { clip, suggestions } from '@/utils/cowriter'
import { cn, projectWords, toPlain, type Place, uid } from '@/utils/text'
import type { Message, PageChange as Asked, Project } from '@/utils/types'
import { compose, WriterError } from '@/utils/writer'
import { bring } from '@/memory/bring'
import { Refs } from '@/components/story/refs'
import { asksWhatChanged, lastChanged, onlyAsks, wishesOf } from './asks'
import { takeCites } from './context'
import { askedOf, chapters, historyOf } from './history'
import { Reads } from './reads'
import { SidePanel } from './side-panel'

const PageChange = dynamic(() => import('./page-change').then(m => m.PageChange))
const Diff = dynamic(() => import('./diff').then(m => m.Diff))

const none: Message[] = []
/** How to take back what an answer changed, for as long as the page is open. */
const undos = new Map<string, () => void>()
/** An answer without the lines that ask for changes, or the start of one still on its way in. */
const readable = (text: string) => text.replace(/^[ \t]*(?:@@.*|@$)\n?/gm, '')

/** Asked about a quote or about the open scene, this looks for what doesn't fit the story. */
const CHECK = 'Does this fit the rest of my story?'
/** The same question in other words. It gets a careful check of the page, not a chat about it. */
const CHECKS = /^does (?:this|the)(?: (scene|chapter|passage|page))? (?:fit|match|agree)(?: with)? the rest of (?:my|the) (?:story|book)\??$/i

/** Undoes what an answer changed, once, from wherever it was asked. */
function takeBack(app: AppDispatch, project: string, id: string) {
  const undo = undos.get(id)
  if (!undo) return
  undos.delete(id)
  undo()
  const message = store.getState().desk.chats[project]?.find(m => m.id === id)
  if (message) app(desk.said({ project, message: { ...message, undone: true } }))
}

/** Everything an answer changed, shown so that nobody has to ask what it was. */
function Changes({ project, message: m, save }: { project: Project; message: Message; save: () => void }) {
  const app = useApp()
  return (
    <>
      {m.done && m.done.length > 0 && (
        <div className="rounded-lg border border-line px-4 py-3">
          <ul className="space-y-3">
            {m.done.map((d, j) => (
              <li key={j}>
                <p className="flex items-start gap-2 text-sm font-semibold">
                  {d.failed ? (
                    <X aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
                  ) : (
                    <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-good" />
                  )}
                  <span className={cn('min-w-0 break-words', m.undone && !d.failed && 'text-ink-3 line-through')}>{d.text}{!d.failed && ' in your notes'}</span>
                </p>
                {d.what && !m.undone && (
                  <dl className="mt-2 space-y-2.5 pl-6">
                    {d.what.map((w, k) => (
                      <div key={k}>
                        <dt className="text-sm text-ink-3">{w.label}</dt>
                        <dd className="break-words text-base"><Diff was={w.was} now={w.now} /></dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            ))}
          </ul>
          {m.undone ? (
            <p className="mt-2 text-sm text-ink-3">Undone</p>
          ) : (
            undos.has(m.id) && (
              <button
                type="button"
                onClick={() => takeBack(app, project.id, m.id)}
                className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-pencil hover:underline"
              >
                <Undo2 aria-hidden className="h-4 w-4" /> Undo
              </button>
            )
          )}
        </div>
      )}
      {m.pages?.map(p => <PageChange key={p.edit} project={project} asked={p} save={save} />)}
    </>
  )
}

export function ChatPanel({
  project,
  place,
  opened,
  save,
}: {
  project: Project
  place: Place
  /** The writer opened it just now, so they are about to type. */
  opened?: boolean
  /** Puts what was just typed into the story. */
  save: () => void
}) {
  const app = useApp()
  const chat = useStore(s => s.desk.chats[project.id] ?? none)
  const quoted = useStore(s => s.desk.quoted)
  const asked = useStore(s => s.desk.asked)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [reads, setReads] = useState(false)
  const run = useRef<AbortController | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const box = useRef<HTMLTextAreaElement>(null)
  const saving = useRef(save)
  saving.current = save

  // New words keep the end in view, unless the writer has scrolled up to read.
  useEffect(() => {
    if (follow.current && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [chat])
  useEffect(() => {
    // On a phone this would bring up the keyboard over half of the answer.
    if (opened && !matchMedia('(pointer: coarse)').matches) box.current?.focus()
    // Only what was true when the panel opened matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // The box grows with the question, up to about six lines.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = '0'
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 40), 160)}px`
  }, [text])
  useEffect(() => {
    if (quoted) box.current?.focus()
  }, [quoted])
  useEffect(() => () => run.current?.abort(), [])

  const ask = useCallback(
    async (question: string, again?: Message) => {
      const q = question.trim()
      if (!q) return
      run.current?.abort()
      follow.current = true
      // Asked again, it takes the place of the first try, and what is being typed stays.
      if (again) app(desk.unsaid({ project: project.id, from: again.id }))
      else setText('')
      const { quoted, chats } = store.getState().desk
      const quote = again ? again.about : quoted
      const before = chats[project.id] ?? none
      const said = (message: Message) =>
        app(desk.said({ project: project.id, message }))
      said({
        id: uid('msg'),
        from: 'you',
        text: [q],
        cites: [],
        ...(quote && { about: quote }),
      })
      if (!again) app(desk.quotedSet(''))
      const id = uid('msg')
      const reply = (text: string, cites: string[] = [], more?: Pick<Message, 'ai' | 'failed' | 'passing' | 'refs' | 'done' | 'pages' | 'recalls'>) =>
        said({ id, from: 'ai', text: text.trim().split(/\n+/), cites, ...more })
      const last = quote || !asksWhatChanged(q) ? undefined : lastChanged(before)
      if (last) {
        reply(last.undone ? 'This is what I changed. You took it back, so none of it counts.' : 'This is what I did last, word for word.', [], { recalls: last.id })
        setBusy(false)
        return
      }
      const control = new AbortController()
      run.current = control
      setBusy(true)
      reply('')
      try {
        const made = await compose(
          async () => {
            const scene = place.scene.id
            const check = q.match(CHECKS)
            const passage = quote || (check?.[1]?.toLowerCase() === 'chapter' ? place.chapter.scenes : [place.scene]).map(s => toPlain(s.html)).join('\n').trim()
            if (check && passage)
              return {
                task: 'check',
                text: passage.slice(0, 60_000),
                read: await bring(project, { job: 'check', scene, text: passage }),
              }
            const { seeking } = await import('@/memory/ask')
            const text = quote ? `${q} ${quote}` : seeking(project, q, before)
            const read = await bring(project, { job: 'chat', scene, text })
            return { task: 'chat', text: askedOf(q, quote), read, history: historyOf(before, store.getState().edits.docs), pages: true }
          },
          {
            project: project.id,
            onText: (soFar, ai) => reply(takeCites(readable(soFar), project).text, [], { ai }),
            signal: control.signal,
          },
        )
        if (made) {
          const { text, cites, refs } = takeCites(readable(made.text), project)
          if (!/^\s*@@/m.test(made.text)) reply(text, cites, { ai: made.ai, refs })
          else {
            const { makeEdits, splitEdits } = await import('@/memory/edits')
            if (control.signal.aborted) return
            const asks = onlyAsks(q) ? [] : splitEdits(made.text).asks
            const { done, undo } = makeEdits(project.id, asks.filter(a => a.do !== 'page'))
            const pages: Asked[] = []
            if (asks.some(a => a.do === 'page')) {
              const { startEdit } = await import('@/edit/run')
              if (control.signal.aborted) return
              saving.current()
              const story = store.getState().library.projects[project.id]
              for (const { scene, wish, ask } of wishesOf(story, asks, { q, chat: before, quote, open: place.scene.id })) {
                const edit = startEdit(project.id, { mode: 'deep', scenes: [scene], wish, asked: true, second: false })
                if (edit) pages.push({ edit, scene, ask })
                else done.push({ ask, text: 'That scene is still empty, so there’s nothing to change', failed: true })
              }
            }
            reply(text || (pages.length ? 'Here is what I’d change in the scene.' : ''), cites, { ai: made.ai, refs, done, ...(pages.length && { pages }) })
            if (undo) {
              undos.set(id, undo)
              const count = done.filter(d => !d.failed).length
              notifyDone(count > 1 ? `${count} changes made` : 'Change made', () => takeBack(app, project.id, id))
            }
          }
        }
      } catch (error) {
        if (control.signal.aborted) return
        reply(
          error instanceof WriterError ? error.message : 'Something went wrong. Try again.',
          [],
          { failed: true, passing: !(error instanceof WriterError) || error.passing },
        )
      }
      if (run.current === control) setBusy(false)
    },
    [app, place.chapter, place.scene, project],
  )

  // A question typed under the page opens this panel and gets its answer here.
  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(() => {
      app(desk.askedSet(''))
      ask(asked)
    }, 0)
    return () => clearTimeout(timer)
  }, [app, ask, asked])

  const ideas = (quoted ? [CHECK] : [...suggestions(project), ...(place.scene.words ? [CHECK] : [])]).filter(
    s => (quoted ? true : !chat.some(m => m.from === 'you' && !m.about && m.text[0] === s)),
  )

  // Stopped, or the panel was closed, before anything came.
  const isEmpty = (m: Message) => !m.failed && !m.done?.length && !m.pages?.length && !m.text.some(Boolean)
  /** The last question, when it can be asked again because nothing answered it. */
  const [question, answer] = chat.slice(-2)
  const unanswered = !busy && question?.from === 'you' && answer?.from === 'ai' && (answer.failed || isEmpty(answer)) ? question : undefined

  return (
    <SidePanel
      title="Chat"
      tools={
        <Menu
          label="Chat options"
          items={[
            {
              label: 'What your co-writer reads',
              icon: <Eye />,
              onSelect: () => setReads(true),
            },
            {
              label: 'Clear chat',
              icon: <Eraser />,
              disabled: !chat.length,
              onSelect: () => {
                run.current?.abort()
                setBusy(false)
                app(desk.chatCleared(project.id))
              },
            },
          ]}
          trigger={
            <button
              type="button"
              aria-label="Chat options"
              className="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10 coarse:w-10"
            >
              <Ellipsis className="h-[18px] w-[18px]" />
            </button>
          }
        />
      }
    >
      <div className="flex h-full flex-col">
        <div
          ref={list}
          onScroll={e => {
            const { scrollHeight, scrollTop, clientHeight } = e.currentTarget
            follow.current = scrollHeight - scrollTop - clientHeight < 60
          }}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-2"
          aria-live="polite"
          aria-busy={busy}
        >
          {!chat.length && (
            <p className="mb-5 text-md text-ink-2">
              {projectWords(project)
                ? 'Ask me anything about your story, or tell me what to change, in a scene or in your notes. You see every change to a scene before it counts.'
                : 'Write a few lines first. Then you can ask me anything about your story.'}
            </p>
          )}
          {chat.map((m, i) =>
            m.from === 'you' ? (
              <p
                key={m.id}
                className={cn(
                  'ml-auto w-fit max-w-[88%] rounded-lg rounded-br-sm bg-key-wash px-4 py-2.5 font-medium',
                  i > 0 && 'mt-7',
                )}
              >
                {m.about ? `About “${clip(m.about, 80)}”: ${m.text[0]}` : m.text[0]}
              </p>
            ) : (
              <div key={m.id} className="mt-4 space-y-3">
                <AiMark made={m.ai} named className="flex" />
                {(m.text.some(Boolean) || (busy && i === chat.length - 1)) && m.text.map((p, j) => (
                  <p
                    key={j}
                    className={cn(
                      'text-md',
                      busy &&
                        i === chat.length - 1 &&
                        j === m.text.length - 1 &&
                        'pencil-caret',
                    )}
                  >
                    {p}
                  </p>
                ))}
                {isEmpty(m) && !(busy && i === chat.length - 1) && <p className="text-md text-ink-3">Stopped before it could answer.</p>}
                {((m.failed && !m.passing) || (unanswered && m === answer)) && (
                  <div className="flex flex-wrap gap-2">
                    {unanswered && m === answer && (
                      <Button size="sm" onClick={() => ask(unanswered.text[0], unanswered)}>
                        <RotateCcw aria-hidden className="h-3.5 w-3.5" /> Try again
                      </Button>
                    )}
                    {m.failed && !m.passing && (
                      <LinkButton href="/settings" size="sm">
                        Open Settings
                      </LinkButton>
                    )}
                  </div>
                )}
                <Changes project={project} message={(m.recalls && chat.find(o => o.id === m.recalls)) || m} save={save} />
                {(m.cites.length > 0 || m.refs) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {chapters(project, m.cites).map(c => (
                      <Source key={c} project={project} scene={c} />
                    ))}
                    <Refs project={project} ids={m.refs} />
                  </div>
                )}
              </div>
            ),
          )}
          {!busy && ideas.length > 0 && (
            <div
              className={cn(
                'flex flex-col items-start gap-2',
                chat.length > 0 && 'mt-7',
              )}
            >
              {ideas.slice(0, chat.length ? 2 : 5).map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => ask(s)}
                  className="rounded-lg bg-pencil-wash px-4 py-2.5 text-left font-medium text-pencil transition-colors hover:bg-pencil-line/60"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        <form
          className="shrink-0 p-3"
          onSubmit={e => {
            e.preventDefault()
            if (!busy) ask(text)
          }}
        >
          <div className="rounded-lg border border-line bg-raised p-1.5 transition-colors focus-within:border-pencil focus-within:ring-4 focus-within:ring-pencil/10">
            {quoted && (
              <div className="mb-1 flex items-start gap-2 rounded bg-desk-soft py-2 pl-3 pr-1.5 text-sm text-ink-2">
                <span className="line-clamp-2 flex-1">{quoted}</span>
                <button
                  type="button"
                  aria-label="Remove quoted text"
                  onClick={() => app(desk.quotedSet(''))}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink-3 hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-1.5">
              <textarea
                ref={box}
                rows={1}
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    if (!busy) ask(text)
                  }
                }}
                aria-label="Your question"
                placeholder={quoted ? 'What about it?' : 'Ask, or tell me what to change'}
                className="no-scroll no-zoom h-10 flex-1 resize-none bg-transparent px-2.5 py-[0.55rem] placeholder:text-ink-3 focus:outline-none"
              />
              {busy ? (
                <button
                  type="button"
                  aria-label="Stop"
                  onClick={() => {
                    run.current?.abort()
                    setBusy(false)
                  }}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-key text-key-ink"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  aria-label="Ask"
                  disabled={!text.trim()}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pencil text-pencil-ink transition-opacity disabled:opacity-30"
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
      <Dialog
        open={reads}
        onClose={() => setReads(false)}
        title="What your co-writer reads"
      >
        <Reads project={project} place={place} />
      </Dialog>
    </SidePanel>
  )
}
