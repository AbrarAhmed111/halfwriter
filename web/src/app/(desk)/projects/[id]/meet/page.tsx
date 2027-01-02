'use client'

import { Brain, ChevronDown, Copy, RotateCcw, Trash2, TriangleAlert } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ConnectButton } from '@/components/settings/connect-button'
import { SampleButton } from '@/components/sample/button'
import { RecordedTalk } from '@/components/sample/talk'
import { AskReading } from '@/components/story/ask-reading'
import { ChapterPick } from '@/components/story/chapter-pick'
import { Composer } from '@/components/story/composer'
import { Prose } from '@/components/story/prose'
import { untagged } from '@/components/story/said'
import { Starters } from '@/components/story/starters'
import { Thinking } from '@/components/story/thinking'
import { JumpDown, useEnd } from '@/components/story/useEnd'
import { useRule, WhatTheyKnow } from '@/components/story/what-they-know'
import { Page } from '@/components/shell/page'
import { useGo } from '@/components/shell/useGo'
import { AiMark } from '@/components/ui/ai-mark'
import { Avatar } from '@/components/ui/avatar'
import { Empty, Segmented } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { unmarked } from '@/components/write/history'
import { useReads } from '@/ledger/useReads'
import { chaptersToMeet, latestMoment, momentName, questionsFor, shortName, wholeMind } from '@/living/known'
import { askThem, leaveMeet, meetKey, recallMeet, stopMeet } from '@/living/run'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useProject, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { living, type Said } from '@/store/livingSlice'
import { SAMPLE } from '@/utils/storage'
import { chaptersOf, cn, writtenChapters } from '@/utils/text'
import type { Basis, Entity, Meeting, Project } from '@/utils/types'

type Mode = 'latest' | 'moment' | 'own'
const none: Said[] = []
const MODES: Record<Mode, string> = {
  latest: 'Everything they live through, up to the last page they are on. Never what they can’t know.',
  moment: 'From one moment, with only what they know by then.',
  own: 'You decide what they may know, for this talk only.',
}

/** Their own page, where most talks begin. */
const backTo = (project: Project, person?: Entity) => ({
  href: `/projects/${project.id}/bible${person ? `?entry=${person.id}` : ''}`,
  label: person?.name ?? 'People',
})

/** A talk with someone from the story. It is only kept when the author asks for that, and never becomes part of the story. */
export default function MeetPage() {
  const project = useProject()!
  const params = useSearchParams()
  const people = project.entities.filter(e => e.kind === 'character')
  const [who, setWho] = useState(params.get('who') ?? '')
  const connected = useStore(s => anyConnected(s.ais))
  const person = people.find(p => p.id === who) ?? people[0]
  const written = writtenChapters(project) > 0

  // The sample story comes with a talk, for who wants to see one before connecting an AI.
  if (person && !connected && project.id === SAMPLE) return <RecordedTalk project={project} back={backTo(project, person)} />
  if (!person || !written || !connected)
    return (
      <Page title="Talk to a character" back={backTo(project, person)} className="max-w-3xl">
        <Empty
          title={!connected ? 'Connect an AI to talk to your characters' : person ? 'Write a little first' : 'Nobody to talk to yet'}
          action={
            !connected ? (
              <>
                <ConnectButton />
                <SampleButton page="meet?who=wren" />
              </>
            ) : (
              <LinkButton look="primary" href={`/projects/${project.id}/${person ? 'write' : 'bible'}`}>
                {person ? 'Start writing' : 'Add a person'}
              </LinkButton>
            )
          }
        >
          They answer from your notes and from the pages they are on.
        </Empty>
      </Page>
    )
  return <Talk key={person.id} project={project} person={person} people={people} onWho={setWho} />
}

function Talk({ project, person, people, onWho }: { project: Project; person: Entity; people: Entity[]; onWho: (id: string) => void }) {
  const app = useApp()
  const reads = useReads(project.id)
  const [mode, setMode] = useState<Mode>('latest')
  const [scene, setScene] = useState('')
  /** Null stands for every chapter. */
  const [pages, setPages] = useState<number[] | null>(null)
  const [allow, setAllow] = useState<string[]>([])
  const [hide, setHide] = useState<string[]>([])
  const [told, setTold] = useState('')
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  /** What they were asked to remember of this talk, and how much of it there was. */
  const [kept, setKept] = useState<{ id: string; key: string; lines: number }>()
  const chapters = useMemo(() => chaptersToMeet(project), [project])
  const name = shortName(person)
  const own = mode === 'own'

  const meeting = useMemo((): Meeting => ({
    who: person.id,
    ...(mode !== 'latest' && scene && { at: { scene, edge: 'end' as const } }),
    ...(own && allow.length && { allow }), ...(own && hide.length && { hide }), ...(own && pages && { only: pages }),
  }), [person.id, mode, scene, own, allow, hide, pages])
  const { ledger, mind } = useMemo(() => wholeMind(project, reads, person, meeting), [project, reads, person, meeting])
  const latest = latestMoment(ledger, person.id)
  const key = meetKey(project.id, meeting)
  const lines = useStore(s => (s.living.meet?.key === key ? s.living.meet.lines : none))
  const busy = useStore(s => s.living.meet?.key === key && Boolean(s.living.meet.busy))
  const field = useRef<HTMLTextAreaElement>(null)
  // Before the first question there is no end to go to, and the choices on top stay in view.
  const { end, away, jump } = useEnd(lines, lines.length ? key : '')
  const unread = [...new Set(mind.lived.filter(p => !p.read).map(p => p.chapter))]
  const unclear = mind.dark.filter(d => d.why === 'unclear')
  const chosen = scene ? ledger.places.find(p => p.scene.id === scene) : undefined
  const moment = momentName(project, ledger, mode === 'latest' || !scene ? latest : { scene, edge: 'end' })
  const past = chosen && mind.dies && mode !== 'latest' && mind.at < chosen.span.lo

  // A talk belongs to one person at one moment. Leaving it ends it, and nothing of it is kept.
  useEffect(() => leaveMeet, [key])

  const ask = (question: string) => {
    if (!question.trim() || busy) return
    // A name picked with @ is only a name to them.
    void askThem(project.id, own && told.trim() ? { ...meeting, told } : meeting, unmarked(question))
    jump()
  }
  const again = () => {
    const question = lines[lines.length - 2]
    if (!question) return
    app(living.cutFrom({ key, id: question.id }))
    ask(question.text)
  }
  const pick = (to: Mode) => {
    setMode(to)
    if (to !== 'latest' && !scene) setScene('scene' in latest ? latest.scene : ledger.places.filter(p => p.span.lo <= mind.at && p.scene.words).pop()?.scene.id ?? '')
  }
  const recalled = project.recalled?.filter(t => t.who === person.id) ?? []
  const fresh = lines.some(l => l.from === 'them' && l.text && !l.failed) && !(kept?.key === key && kept.lines === lines.length)
  const remember = () => {
    const at = mode !== 'latest' && scene ? scene : 'scene' in latest ? latest.scene : mind.lived[mind.lived.length - 1]?.scene.id
    const done = at && recallMeet(project.id, meeting, at, kept?.key === key ? kept.id : undefined)
    if (!done) return
    setKept({ id: done.id, key, lines: lines.length })
    notifyDone(`${name} will remember this`, () => {
      done.undo()
      setKept(undefined)
    })
  }
  const turn = (list: string[], id: string) => [...new Set([...list, id])]

  return (
    <Page
      title={`Talk to ${name}`}
      back={backTo(project, person)}
      lead="A rehearsal: nothing here changes your story or your notes."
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
            most={4_000}
            label={`Ask ${name} something`}
            placeholder={`Ask ${name} something`}
            box={field}
            className="rounded-xl"
          />
          <div className="mt-2 flex min-h-5 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-sm text-ink-3">
            <p>{kept?.key === key && !fresh ? `${name} will remember this talk.` : 'This talk is gone when you leave it.'}</p>
            <div className="flex flex-wrap items-center gap-x-4">
            {fresh && !own && !busy && (
              <button type="button" className="flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink" onClick={remember}>
                <Brain aria-hidden className="h-4 w-4" /> Let {name} remember it
              </button>
            )}
            {lines.length > 0 && (
              <button
                type="button" disabled={busy} className="flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink disabled:opacity-50"
                onClick={() => {
                  app(living.meetSet({ key, lines: [] }))
                  notify('Started over', () => app(living.meetSet({ key, lines })))
                }}
              >
                <Trash2 aria-hidden className="h-4 w-4" /> Start over
              </button>
            )}
            </div>
          </div>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar entity={person} size="card" />
        <div className="min-w-0 flex-1 basis-52">
          <select
            aria-label="Who to talk to"
            className="field w-full max-w-sm text-md font-semibold"
            value={person.id}
            onChange={e => onWho(e.target.value)}
          >
            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <Button aria-expanded={open} aria-controls="what-they-know" onClick={() => setOpen(!open)}>
          What {name} knows
          {!open && unclear.length > 0 && !own && (
            <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-draft-wash px-1.5 text-xs font-bold text-draft">
              {unclear.length}
              <span className="sr-only"> {unclear.length === 1 ? 'question' : 'questions'} for you</span>
            </span>
          )}
          <ChevronDown aria-hidden className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
        </Button>
      </div>
      <p className="mt-3 text-ink-2">
        {own ? 'They know what you decide, for this talk only.' : 'Where they stand in the story: '}
        {!own && <span className="font-medium text-ink">{moment}</span>}
        {!own && '.'}
        {unread.length > 0 && !open && ` ${unread.length === 1 ? `Chapter ${unread[0]} hasn’t` : `${unread.length} chapters haven’t`} been read closely, so ${name} may miss something.`}
      </p>
      {past && <p className="mt-1 text-draft">{name} is dead by then, so they speak from just before that.</p>}

      {open && (
        <section id="what-they-know" aria-label={`What ${name} knows`} className="pop-in mt-5 space-y-5 rounded-xl border border-line p-4 sm:p-5">
          <div>
            <Segmented
              label="What they know" value={mode} onChange={pick} className="w-fit max-w-full"
              options={[{ id: 'latest', label: 'Latest' }, { id: 'moment', label: 'A moment' }, { id: 'own', label: 'My own' }]}
            />
            <p className="mt-2.5 text-ink-2">{MODES[mode]}</p>
          </div>
          {mode !== 'latest' && (
            <div className="flex flex-wrap gap-3">
              <label className="min-w-0 flex-1 basis-56 font-semibold">
                They have lived until the end of
                <select className="field mt-1 w-full font-normal text-ink" value={scene} onChange={e => setScene(e.target.value)}>
                  {chaptersOf(project).map((c, i) => c.scenes.some(s => s.words > 0) && (
                    <optgroup key={c.id} label={`Chapter ${i + 1}: ${c.title}`}>
                      {c.scenes.filter(s => s.words > 0).map((s, n, all) => (
                        <option key={s.id} value={s.id}>{all.length === 1 ? `Chapter ${i + 1}: ${c.title}` : n === all.length - 1 ? `${s.title} (end of chapter ${i + 1})` : s.title}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              {own && (
                <div className="min-w-0 flex-1 basis-56 font-semibold">
                  Pages they remember word for word
                  <ChapterPick chapters={chapters} picked={chapters.map(c => c.no).filter(no => !pages || pages.includes(no))} onPick={setPages} />
                </div>
              )}
              {own && (
                <label className="w-full font-semibold">
                  They also know
                  <textarea className="field mt-1 w-full resize-none font-normal text-ink [field-sizing:content]" rows={1} maxLength={1_000} value={told} onChange={e => setTold(e.target.value)} placeholder="Someone has just told them that…" />
                </label>
              )}
            </div>
          )}
          <AskReading project={project} again />
          {unread.length > 0 && (
            <p className="text-ink-2">
              {unread.length === 1 ? `Chapter ${unread[0]} hasn’t` : `${unread.length} chapters haven’t`} been read closely yet. There, {name} may remember a little too much or too little.
            </p>
          )}
          {recalled.length > 0 && (
            <p className="text-ink-2">
              {name} remembers {recalled.length === 1 ? 'one talk' : `${recalled.length} talks`} with you. It is no part of your story.{' '}
              <button
                type="button" className="font-semibold text-ink hover:underline"
                onClick={() => {
                  app(library.recallDropped({ project: project.id, ids: recalled.map(t => t.id) }))
                  setKept(undefined)
                  notify(`${name} has forgotten your talks`, () => recalled.forEach(talk => app(library.recalled({ project: project.id, talk }))))
                }}
              >
                Make them forget
              </button>
            </p>
          )}
          {unclear.length > 0 && !own && <Unclear project={project} person={person} items={unclear} />}
          <WhatTheyKnow
            project={project} person={person} mind={mind}
            own={own ? {
              allow: id => { setHide(hide.filter(h => h !== id)); setAllow(turn(allow, id)) },
              hide: id => { setAllow(allow.filter(a => a !== id)); setHide(turn(hide, id)) },
            } : undefined}
          />
        </section>
      )}

      <div className="mt-8" role="log" aria-label={`Talk with ${name}`} aria-busy={busy}>
        {!lines.length && <Starters ideas={questionsFor(project, person, mind)} onPick={ask} />}
        {lines.map((l, i) => {
          if (l.from === 'you')
            return (
              <p key={l.id} className="ml-auto mt-7 w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-key-wash px-4 py-2.5 font-medium first:mt-0">
                {l.text}
              </p>
            )
          const newest = i === lines.length - 1
          const writing = busy && newest
          const before = lines.slice(0, i).reverse().find(o => o.from === 'them' && o.ai)?.ai
          const other = l.ai && before && (l.ai.provider !== before.provider || l.ai.model !== before.model)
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
                  <span className="min-w-0 break-words">{name} may be saying something they can’t know: “{l.slip}”</span>
                </p>
              )}
              {other && !writing && !l.failed && (
                <p className="text-sm text-ink-3">Another AI answered this time, so {name} may sound different. Answer again once yours is back.</p>
              )}
              {l.cut && <p className="text-sm text-ink-3">This stopped before it was done.</p>}
              {!writing && l.failed && newest && (
                <Button size="sm" onClick={again}><RotateCcw aria-hidden className="h-3.5 w-3.5" /> Try again</Button>
              )}
              {!writing && !l.failed && l.text && (
                <div className="-ml-2.5 flex flex-wrap items-center gap-0.5">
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
                  {l.basis && <Why project={project} person={person} basis={l.basis} />}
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

/** What nobody but the author can say: whether someone knows a thing about themselves. Until then they don't. */
function Unclear({ project, person, items }: { project: Project; person: Entity; items: { id: string; text: string }[] }) {
  const rule = useRule(project)
  const name = shortName(person)
  const [item] = items
  return (
    <section aria-label="A question for you" className="rounded-xl bg-draft-wash px-4 py-3">
      <p className="font-semibold">Does {name} know this?</p>
      <p className="mt-1">{item.text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button size="sm" onClick={() => rule({ item: item.id, text: item.text, says: 'knows', who: person.id }, `${name} knows that now`)}>They know</Button>
        <Button size="sm" onClick={() => rule({ item: item.id, text: item.text, says: 'unaware', who: person.id }, `${name} doesn’t know that`)}>They don’t</Button>
        <span className="text-ink-2">{items.length > 1 ? `${items.length - 1} more like this. ` : ''}Until you say so, they won’t bring it up.</span>
      </div>
    </section>
  )
}

/** What an answer seems to rest on, with the page it is from. */
function Why({ project, person, basis }: { project: Project; person: Entity; basis: Basis[] }) {
  const go = useGo(project.id)
  const rule = useRule(project)
  const [open, setOpen] = useState(false)
  const name = shortName(person)
  return (
    <>
      <Button size="sm" look="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>Why they said this</Button>
      {open && (
        <ul className="ml-2.5 mt-1.5 w-full space-y-2 rounded-lg border border-line px-4 py-3 text-sm">
          {basis.map(b => (
            <li key={b.id}>
              <p>{b.text}</p>
              <p className="text-ink-3">
                {b.how}{b.unsure && '. Worked out by an AI, not said on the page'}
                {b.scene && <> · <button type="button" className="font-semibold text-ink-2 hover:text-ink" onClick={() => go(b.scene!, b.quote)}>Show the page</button></>}
                {' '}· <button type="button" className="font-semibold text-ink-2 hover:text-ink" onClick={() => rule({ item: b.id, text: b.text, says: 'unaware', who: person.id }, `${name} doesn’t know that now`)}>They can’t know this</button>
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
