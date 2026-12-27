'use client'

import { ArrowUp, Copy, RefreshCw, Square, TriangleAlert, Trash2 } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChapterPick } from '@/components/story/chapter-pick'
import { said, untagged } from '@/components/story/said'
import { Page } from '@/components/shell/page'
import { AiMark } from '@/components/ui/ai-mark'
import { Avatar } from '@/components/ui/avatar'
import { Empty } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { chaptersToMeet, shortName } from '@/living/known'
import { askThem, meetKey, stopMeet } from '@/living/run'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useProject, useStore } from '@/store/hooks'
import { living, type Said } from '@/store/livingSlice'
import { cn } from '@/utils/text'

const none: Said[] = []

/** A talk with someone from the story, as they are at the end of the last chapter picked. Nothing said here becomes part of the story. */
export default function MeetPage() {
  const project = useProject()!
  const app = useApp()
  const params = useSearchParams()
  const people = project.entities.filter(e => e.kind === 'character')
  const chapters = useMemo(() => chaptersToMeet(project), [project])
  const [who, setWho] = useState(params.get('who') ?? '')
  /** Null stands for every chapter. */
  const [at, setAt] = useState<number[] | null>(null)
  const [text, setText] = useState('')
  const connected = useStore(s => anyConnected(s.ais))
  const person = people.find(p => p.id === who) ?? people[0]
  const picked = chapters.map(c => c.no).filter(no => !at || at.includes(no))
  const chapter = picked[picked.length - 1] ?? 0
  // Every chapter up to the last one picked needs no list.
  const only = picked.length === chapter ? undefined : picked
  const key = meetKey(project.id, person?.id ?? '', chapter, only)
  const lines = useStore(s => s.living.meets[key] ?? none)
  const last = lines[lines.length - 1]
  const [busyKeys, setBusyKeys] = useState<string[]>([])
  const busy = busyKeys.includes(key)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [last?.text, lines.length])

  if (!person || !chapters.length || !connected)
    return (
      <Page title="Meet a character" className="max-w-3xl">
        <Empty
          title={!connected ? 'Connect an AI to talk to your characters' : person ? 'Write a little first' : 'Nobody to talk to yet'}
          action={
            <LinkButton look="primary" href={!connected ? '/settings' : `/projects/${project.id}/${person ? 'write' : 'bible'}`}>
              {!connected ? 'Open Settings' : person ? 'Start writing' : 'Add a person'}
            </LinkButton>
          }
        >
          They answer from your notes and from the pages they are on.
        </Empty>
      </Page>
    )

  const name = shortName(person)
  const ask = (question: string) => {
    if (!question.trim() || busy || !chapter) return
    setBusyKeys(k => [...k, key])
    void askThem(project.id, person.id, chapter, question, only).finally(() => setBusyKeys(k => k.filter(x => x !== key)))
  }
  const again = () => {
    const question = lines[lines.length - 2]
    if (!question) return
    app(living.cutFrom({ key, id: question.id }))
    ask(question.text)
  }
  const starts = [`What do you want most right now, ${name}?`, 'What are you not telling anyone?', 'Who do you trust, and why?']

  return (
    <Page
      title={`Talk to ${name}`}
      lead="They answer as they are at the end of the last chapter you pick, from the chapters you pick. What they say is a rehearsal: nothing here changes your story or your notes."
      className="max-w-3xl"
    >
      <div className="flex flex-wrap items-end gap-3">
        <Avatar entity={person} />
        <label className="min-w-0 flex-1 basis-40 text-sm font-semibold text-ink-2">
          Who
          <select className="field mt-1 w-full font-normal text-ink" value={person.id} onChange={e => setWho(e.target.value)}>
            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="min-w-0 flex-1 basis-40 text-sm font-semibold text-ink-2">
          Chapters they know
          <ChapterPick chapters={chapters} picked={picked} onPick={setAt} />
        </div>
        {lines.length > 0 && (
          <Button
            look="quiet"
            disabled={busy}
            onClick={() => {
              app(living.talkSet({ key, lines: [] }))
              notify('Started over', () => app(living.talkSet({ key, lines })))
            }}
          >
            <Trash2 className="h-4 w-4" /> Start over
          </Button>
        )}
      </div>

      <div className="mt-8 space-y-6" role="log" aria-label={`Talk with ${name}`}>
        {!lines.length && (
          <div className="flex flex-wrap gap-2">
            {starts.map(s => <Button key={s} disabled={!chapter} onClick={() => ask(s)}>{s}</Button>)}
          </div>
        )}
        {lines.map((l, i) =>
          l.from === 'you' ? (
            <p key={l.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-key-wash px-4 py-2.5">{l.text}</p>
          ) : (
            <div key={l.id} className="max-w-[92%]">
              <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink-2">{name} <AiMark made={l.ai} /></p>
              {l.text ? <p className={cn('whitespace-pre-wrap text-md leading-relaxed', l.failed && 'text-ink-3')}>{said(l.text)}</p> : <Caret busy />}
              {l.slip && (
                <p className="mt-2 flex gap-2.5 rounded-xl bg-draft-wash px-4 py-3 text-sm">
                  <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{name} may be saying something they can’t know yet: “{l.slip}”</span>
                </p>
              )}
              {l.cut && <p className="mt-1 text-sm text-ink-3">This stopped before it was done.</p>}
              {!busy && l.text && (
                <div className="mt-1 flex gap-1">
                  {!l.failed && (
                    <Button size="sm" look="quiet" onClick={() => navigator.clipboard.writeText(untagged(l.text)).then(() => notifyDone('Copied'), () => notifyOops('Your browser didn’t let me copy that'))}>
                      <Copy className="h-4 w-4" /> Copy
                    </Button>
                  )}
                  {i === lines.length - 1 && <Button size="sm" look="quiet" onClick={again}><RefreshCw className="h-4 w-4" /> Ask again</Button>}
                </div>
              )}
            </div>
          ),
        )}
        <div ref={end} />
      </div>

      <form
        className="sticky bottom-0 mt-6 bg-sheet pb-4 pt-2"
        onSubmit={e => {
          e.preventDefault()
          if (busy || !chapter || !text.trim()) return
          ask(text)
          setText('')
        }}
      >
        <div className="flex items-end gap-2">
          <textarea
            className="field max-h-48 min-h-11 flex-1 resize-none py-2.5 [field-sizing:content]"
            rows={1}
            maxLength={4_000}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={`Ask ${name} something`}
            aria-label={`Ask ${name} something`}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }}
          />
          {busy ? (
            <Button aria-label="Stop" className="h-11" onClick={() => stopMeet(key)}><Square className="h-3 w-3 fill-current" /> Stop</Button>
          ) : (
            <Button type="submit" look="primary" aria-label="Send" className="h-11" disabled={!chapter || !text.trim()}><ArrowUp className="h-[18px] w-[18px]" /></Button>
          )}
        </div>
        <p className="mt-2 text-sm text-ink-3">This talk is gone once you close or reload the tab. Copy what you want to keep.</p>
      </form>
    </Page>
  )
}
