'use client'

import { BookmarkPlus, Check, Copy, Pencil, RotateCcw, TriangleAlert, Undo2, X } from 'lucide-react'
import dynamic from 'next/dynamic'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ConnectButton } from '@/components/settings/connect-button'
import { AiMark } from '@/components/ui/ai-mark'
import { Button, LinkButton } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { notifyOops } from '@/components/ui/toast'
import { unlabelled } from '@/components/write/context'
import { chapters, present } from '@/components/write/history'
import { ask, canUndo, goOn, keepDraft, leftSomething, onPage, settleChange, settleNote, takeBack, type Where } from '@/memory/converse'
import { readingLine } from '@/memory/reading'
import { liveKey } from '@/store/memorySlice'
import { anyConnected } from '@/store/aisSlice'
import { useStore } from '@/store/hooks'
import { clip } from '@/utils/cowriter'
import { cn } from '@/utils/text'
import type { Message, Note, Project } from '@/utils/types'
import { NoteCard } from './note-card'
import { Prose } from './prose'
import { Refs } from './refs'
import { untagged } from './said'
import { Source } from './source'
import { Thinking } from './thinking'

const PageChange = dynamic(() => import('@/components/write/page-change').then(m => m.PageChange))
const Diff = dynamic(() => import('@/components/write/diff').then(m => m.Diff))
const DraftCard = dynamic(() => import('./draft-card').then(m => m.DraftCard))
const FoundCard = dynamic(() => import('./found').then(m => m.FoundCard))
const save = () => onPage.save()

const none: Message[] = []
/** Messages shown at first. A long conversation would make every new word slower. */
const SHOWN = 40

const cuts = {
  length: 'There was no room for the rest of this answer.',
  lost: 'The connection was lost before this was finished.',
  stopped: 'You stopped it here.',
}

/** Stopped, or the page was closed, before anything came. */
const isEmpty = (m: Message) => !m.failed && !m.done?.length && !m.pages?.length && !m.recalls && !m.notes?.length && !m.found && !m.text.some(Boolean)

/** A conversation with the answer that is on its way in, wherever it was asked for. */
export function useConversation({ project, talk }: Where) {
  const said = useStore(s => s.memory.talks[project]?.find(t => t.id === talk)?.messages ?? none)
  const live = useStore(s => s.memory.live[liveKey(project, talk)])
  const kept = useMemo(() => present(said), [said])
  const messages = useMemo(() => (live ? kept.map(m => (m.id === live.message.id ? live.message : m)) : kept), [kept, live])
  return { messages, busy: Boolean(live), stage: live?.stage ?? '' }
}

/** What was said, with everything that can be done about it. Shared by the chat beside the page and the Talk page. */
export function Conversation({ project, at, messages, busy, stage, scene }: {
  project: Project
  at: Where
  messages: Message[]
  busy: boolean
  stage: string
  scene: string
}) {
  const [shown, setShown] = useState(SHOWN)
  // The page that is open is only needed when something is asked, so it mustn't draw every answer again.
  const now = useRef({ at, scene })
  now.current = { at, scene }
  const act = useMemo(() => ({
    again: (question: string, id: string) => ask(now.current.at, question, { again: id, scene: now.current.scene }),
    keep: (id: string) => void keepDraft(now.current.at, id).catch(() => notifyOops('That didn’t load. Check your connection and try again.')),
    goOn: (id: string) => goOn(now.current.at, id, now.current.scene),
    takeBack: (id: string) => takeBack(now.current.at, id),
    settle: (id: string, index: number, yes: boolean) => void settleChange(now.current.at, id, index, yes),
    note: (id: string, note: Note) => settleNote(now.current.at, id, note),
    remember: (id: string) => void import('@/told/run').then(m => m.remind(now.current.at, id), () => notifyOops('That didn’t load. Check your connection and try again.')),
  }), [])
  const last = messages[messages.length - 1]
  const question = messages[messages.length - 2]
  /** The last question can be asked again, unless its answer already changed the story. */
  const open = !busy && question?.from === 'you' && last?.from === 'ai' && !leftSomething(last) ? question : undefined
  const list = messages.slice(-shown)
  /** Messages of the author's that a card already asks about, or that were saved. */
  const taken = new Set(messages.flatMap(m => (m.found && ['open', 'saved'].includes(m.found.state) ? m.found.of : [])))

  return (
    <>
      {messages.length > shown && (
        <Button size="sm" look="quiet" className="mx-auto mb-5 flex" onClick={() => setShown(n => n + SHOWN)}>
          Show earlier
        </Button>
      )}
      <div aria-live="polite" aria-busy={busy}>
        {list.map(m =>
          m.from === 'you' ? (
            <Question key={m.id} project={project} at={at} message={m} act={act} open={m === open} taken={busy || taken.has(m.id)} />
          ) : (
            <Answer
              key={m.id}
              project={project}
              at={at}
              message={m}
              shows={(m.recalls && messages.find(o => o.id === m.recalls)) || m}
              act={act}
              last={m === last}
              again={m === last ? open : undefined}
              busy={busy && m === last}
              stage={m === last ? stage : ''}
            />
          ),
        )}
      </div>
    </>
  )
}

interface Acts {
  again: (question: string, id: string) => void
  goOn: (id: string) => void
  keep: (id: string) => void
  takeBack: (id: string) => void
  settle: (id: string, index: number, yes: boolean) => void
  note: (id: string, note: Note) => void
  remember: (id: string) => void
}

const Question = memo(function Question({ project, at, message, act, open, taken }: {
  project: Project
  at: Where
  message: Message
  act: Acts
  open: boolean
  /** There is nothing to remember here just now. */
  taken: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const text = message.text.join('\n')
  if (draft !== null && open)
    return (
      <form
        className="mt-7 rounded-lg border border-pencil bg-raised p-2 first:mt-0"
        onSubmit={e => {
          e.preventDefault()
          if (!draft.trim()) return
          act.again(draft, message.id)
          setDraft(null)
        }}
      >
        <textarea
          autoFocus
          aria-label="Your question"
          rows={Math.min(8, Math.max(2, draft.split('\n').length))}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setDraft(null)
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
          className="no-zoom w-full resize-none bg-transparent px-2 py-1.5 font-medium focus:outline-none"
        />
        <div className="flex justify-end gap-1.5">
          <Button size="sm" look="quiet" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button size="sm" look="primary" type="submit" disabled={!draft.trim()}>
            Ask again
          </Button>
        </div>
      </form>
    )
  return (
    <div className="mt-7 space-y-3 first:mt-0">
    <div className="group flex items-start justify-end gap-1">
      {!taken && (
        <IconButton
          label="Remember this"
          onClick={() => act.remember(message.id)}
          className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 coarse:opacity-100 [&_svg]:h-4 [&_svg]:w-4"
        >
          <BookmarkPlus />
        </IconButton>
      )}
      {open && (
        <IconButton
          label="Edit question"
          onClick={() => setDraft(text)}
          className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 coarse:opacity-100 [&_svg]:h-4 [&_svg]:w-4"
        >
          <Pencil />
        </IconButton>
      )}
      <p className="w-fit min-w-0 max-w-[88%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-key-wash px-4 py-2.5 font-medium">
        {message.about ? `About “${clip(message.about, 80)}”: ${text}` : text}
      </p>
    </div>
    {message.found && <FoundCard project={project} at={at} id={message.id} found={message.found} />}
    </div>
  )
})

const Answer = memo(function Answer({ project, at, message: m, shows, act, last, again, busy, stage }: {
  project: Project
  at: Where
  message: Message
  /** The answer whose changes are listed: this one, or an earlier one it was asked about. */
  shows: Message
  act: Acts
  last: boolean
  /** The question, when it can be asked again. */
  again?: Message
  busy: boolean
  stage: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  const text = m.text.filter(Boolean)
  const clean = useMemo(() => m.text.filter(Boolean).map(t => unlabelled(t, project)), [m.text, project])
  const empty = isEmpty(m)
  const unanswered = !busy && (m.failed || empty)

  return (
    <div className="mt-4 space-y-3">
      {!(busy && !text.length) && <AiMark made={m.ai} named className="flex h-5" />}
      {m.failed ? (
        <p className="flex max-w-[68ch] gap-2.5 text-md text-ink-2">
          <TriangleAlert aria-hidden className="mt-1 h-4 w-4 shrink-0 text-draft" />
          <span className="min-w-0 break-words">{text.join(' ')}</span>
        </p>
      ) : (
        text.length > 0 && (m.draft ? <DraftCard project={project} message={m} busy={busy} onKeep={() => act.keep(m.id)} /> : <Prose text={clean} writing={busy && !stage} cast={project.entities} />)
      )}
      {/* Without words and without a stage, all that came so far are changes. */}
      {busy && (stage || !text.length) && <Thinking stage={stage || 'Working on the change'} bare={text.length > 0} />}
      {!busy && empty && <p className="text-md text-ink-3">{m.cut === 'lost' ? cuts.lost : 'Stopped before it could answer.'}</p>}
      {!busy && !empty && m.cut && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-sm text-ink-3">{m.draft && m.cut === 'length' ? 'There is more to write.' : cuts[m.cut]}</p>
          {last && (
            <Button size="sm" onClick={() => act.goOn(m.id)}>
              Continue
            </Button>
          )}
        </div>
      )}
      {((m.failed && !m.passing) || (unanswered && again)) && (
        <div className="flex flex-wrap gap-2">
          {unanswered && again && (
            <Button size="sm" onClick={() => act.again(again.text.join('\n'), again.id)}>
              <RotateCcw aria-hidden className="h-3.5 w-3.5" /> Try again
            </Button>
          )}
          {m.failed && !m.passing && (
            <WayOut then={again && (() => act.again(again.text.join('\n'), again.id))} />
          )}
        </div>
      )}
      {shows.done && shows.done.length > 0 && <Changes message={shows} act={act} />}
      {shows.pages?.map(p => <PageChange key={p.edit} project={project} asked={p} save={save} />)}
      {!busy && (m.cites.length > 0 || m.refs) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {chapters(project, m.cites).map(c => (
            <Source key={c} project={project} scene={c} />
          ))}
          <Refs project={project} ids={m.refs} />
        </div>
      )}
      {m.found && <FoundCard project={project} at={at} id={m.id} found={m.found} />}
      {m.notes?.map(n => <NoteCard key={n.id} project={project} note={n} onSettle={note => act.note(m.id, note)} />)}
      {!busy && !unanswered && (
        <div className="-ml-2.5 flex items-start gap-0.5">
          {again && (
            <IconButton label="Answer again" onClick={() => act.again(again.text.join('\n'), again.id)} className="[&_svg]:h-4 [&_svg]:w-4">
              <RotateCcw />
            </IconButton>
          )}
          {text.length > 0 && !m.draft && (
            <IconButton
              label={copied ? 'Copied' : 'Copy'}
              onClick={() => {
                navigator.clipboard.writeText(untagged(clean.join('\n\n'))).then(() => {
                  setCopied(true)
                  clearTimeout(timer.current)
                  timer.current = setTimeout(() => setCopied(false), 2_000)
                }, () => notifyOops('Your browser didn’t let me copy that'))
              }}
              className="[&_svg]:h-4 [&_svg]:w-4"
            >
              {copied ? <Check className="text-good" /> : <Copy />}
            </IconButton>
          )}
          {m.read && <p className="tnum min-w-0 flex-1 pl-2 pt-2 text-sm text-ink-3 coarse:pt-2.5">{readingLine(m.read)}</p>}
        </div>
      )}
    </div>
  )
})

/** Connects an AI when there is none, and then asks again. With one, its settings are what needs a look. */
function WayOut({ then }: { then?: () => void }) {
  const connected = useStore(s => anyConnected(s.ais))
  return connected ? (
    <LinkButton href="/settings" size="sm">
      Open Settings
    </LinkButton>
  ) : (
    <ConnectButton size="sm" then={then} />
  )
}

/** What an answer changed in the notes, and what it would like to change. */
function Changes({ message: m, act }: { message: Message; act: Acts }) {
  return (
    <div className="rounded-lg border border-line px-4 py-3">
      <ul className="space-y-2">
        {m.done!.map((d, j) =>
          d.asks ? (
            <li key={j} className="space-y-2">
              <p className="break-words font-semibold">{d.text}?</p>
              {d.why && <p className="break-words text-sm text-ink-2">{d.why}</p>}
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" look="primary" onClick={() => act.settle(m.id, j, true)}>
                  Yes, do it
                </Button>
                <Button size="sm" look="quiet" onClick={() => act.settle(m.id, j, false)}>
                  Leave it
                </Button>
              </div>
            </li>
          ) : (
            <li key={j}>
              <div className="flex items-start gap-2 text-sm font-medium">
              {d.failed || d.declined ? (
                <X aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
              ) : (
                <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-good" />
              )}
              <span className={cn('min-w-0 break-words', !d.failed && (m.undone || d.undone || d.declined) && 'text-ink-3 line-through')}>{d.text}</span>
              {d.declined && <span className="shrink-0 text-ink-3">Not done</span>}
              {(m.undone || d.undone) && !d.failed && <span className="shrink-0 text-ink-3">Undone</span>}
              </div>
              {d.what && !m.undone && !d.undone && (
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
          ),
        )}
      </ul>
      {canUndo(m.id) && (
        <button type="button" onClick={() => act.takeBack(m.id)} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-pencil hover:underline">
          <Undo2 className="h-4 w-4" /> Undo
        </button>
      )}
    </div>
  )
}
