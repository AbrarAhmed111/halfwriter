'use client'

import { Copy, RotateCcw, Trash2, TriangleAlert } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import { ChapterPick } from '@/components/story/chapter-pick'
import { Composer } from '@/components/story/composer'
import { Prose } from '@/components/story/prose'
import { untagged } from '@/components/story/said'
import { Starters } from '@/components/story/starters'
import { Thinking } from '@/components/story/thinking'
import { useDraft } from '@/components/story/useDraft'
import { JumpDown, useEnd } from '@/components/story/useEnd'
import { meet, useAnswering } from '@/components/story/useMeeting'
import { Page } from '@/components/shell/page'
import { AiMark } from '@/components/ui/ai-mark'
import { Avatar } from '@/components/ui/avatar'
import { Empty } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { unmarked } from '@/components/write/history'
import { chaptersToMeet, shortName } from '@/living/known'
import { meetKey, stopMeet } from '@/living/run'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useProject, useStore } from '@/store/hooks'
import { living, type Said } from '@/store/livingSlice'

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
  const connected = useStore(s => anyConnected(s.ais))
  const person = people.find(p => p.id === who) ?? people[0]
  const picked = chapters.map(c => c.no).filter(no => !at || at.includes(no))
  const chapter = picked[picked.length - 1] ?? 0
  // Every chapter up to the last one picked needs no list.
  const only = picked.length === chapter ? undefined : picked
  const key = meetKey(project.id, person?.id ?? '', chapter, only)
  const lines = useStore(s => s.living.meets[key] ?? none)
  const busy = useAnswering(key)
  // By person, so another choice of chapters doesn't take away what is being typed.
  const [text, setText] = useDraft(project.id, `meet/${person?.id ?? ''}`)
  const field = useRef<HTMLTextAreaElement>(null)
  const { end, away, jump } = useEnd(lines, lines.length ? key : '')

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
    // A name picked with @ is only a name to them.
    meet(key, project.id, person.id, chapter, unmarked(question), only)
    jump()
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
      dock={
        <div className="relative">
          {away && lines.length > 0 && (
            <div className="absolute inset-x-0 bottom-full flex justify-center pb-3">
              <JumpDown onClick={jump} />
            </div>
          )}
          <Composer
            project={project}
            value={text}
            onChange={setText}
            onSend={() => {
              ask(text)
              setText('')
            }}
            onStop={() => stopMeet(key)}
            busy={busy}
            disabled={!chapter}
            most={4_000}
            label={`Ask ${name} something`}
            placeholder={chapter ? `Ask ${name} something` : 'Pick a chapter first'}
            box={field}
            className="rounded-xl"
          />
          <p className="mt-2 px-1 text-sm text-ink-3">This talk is gone once you close or reload the tab. Copy what you want to keep.</p>
        </div>
      }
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

      <div className="mt-8" role="log" aria-label={`Talk with ${name}`} aria-busy={busy}>
        {!lines.length && <Starters ideas={starts} onPick={ask} disabled={!chapter} />}
        {lines.map((l, i) => {
          if (l.from === 'you')
            return (
              <p key={l.id} className="ml-auto mt-7 w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-key-wash px-4 py-2.5 font-medium first:mt-0">
                {l.text}
              </p>
            )
          const newest = i === lines.length - 1
          const writing = busy && newest
          return (
            <div key={l.id} className="mt-4 space-y-3">
              <p className="flex h-5 items-center gap-2 text-sm font-semibold text-ink-2">{name} <AiMark made={l.ai} /></p>
              {l.failed ? (
                <p className="flex max-w-[68ch] gap-2.5 text-md text-ink-2">
                  <TriangleAlert aria-hidden className="mt-1 h-4 w-4 shrink-0 text-draft" />
                  <span className="min-w-0 break-words">{l.text}</span>
                </p>
              ) : l.text ? (
                <Prose text={l.text.split('\n')} writing={writing} />
              ) : (
                writing && <Thinking stage={`${name} is thinking`} />
              )}
              {l.slip && (
                <p className="flex max-w-[68ch] gap-2.5 rounded-lg bg-draft-wash px-4 py-3 text-sm">
                  <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-draft" />
                  <span className="min-w-0 break-words">{name} may be saying something they can’t know yet: “{l.slip}”</span>
                </p>
              )}
              {l.cut && <p className="text-sm text-ink-3">This stopped before it was done.</p>}
              {!writing && l.failed && newest && (
                <Button size="sm" onClick={again}><RotateCcw aria-hidden className="h-3.5 w-3.5" /> Try again</Button>
              )}
              {!writing && !l.failed && l.text && (
                <div className="-ml-2.5 flex gap-0.5">
                  {newest && (
                    <IconButton label="Answer again" onClick={again} className="[&_svg]:h-4 [&_svg]:w-4">
                      <RotateCcw />
                    </IconButton>
                  )}
                  <IconButton
                    label="Copy"
                    onClick={() => navigator.clipboard.writeText(untagged(l.text)).then(() => notifyDone('Copied'), () => notifyOops('Your browser didn’t let me copy that'))}
                    className="[&_svg]:h-4 [&_svg]:w-4"
                  >
                    <Copy />
                  </IconButton>
                </div>
              )}
            </div>
          )
        })}
        {end}
      </div>
    </Page>
  )
}
