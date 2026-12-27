'use client'

import { FileUp, LoaderCircle } from 'lucide-react'
import { useRouter } from '@/components/shell/nav'
import { useEffect, useRef, useState } from 'react'
import { DeskBar } from '@/components/shell/desk-bar'
import { BookPick, followsOf, SameWorld, Standings } from '@/components/story/connect'
import { Cover } from '@/components/story/cover'
import { AiMark } from '@/components/ui/ai-mark'
import { Avatar } from '@/components/ui/avatar'
import { burst } from '@/components/ui/burst'
import { Button } from '@/components/ui/button'
import { Seal, Tick } from '@/components/ui/done'
import { createNextState } from '@reduxjs/toolkit'
import { anyConnected } from '@/store/aisSlice'
import { useApp, usePrefs, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { relatedBooks } from '@/store/series'
import { wait } from '@/utils/cowriter'
import {
  parseManuscript,
  parseWord,
  toProject,
  type Found,
} from '@/utils/import'
import type { Made } from '@/utils/ais'
import { learn, type Find } from '@/utils/learn'
import { readStory } from '@/utils/reading'
import { chaptersOf, cn, num, projectWords } from '@/utils/text'
import type { Guess } from '@/memory/earlier'
import type { EntityKind, Follows, Project } from '@/utils/types'
import { WriterError } from '@/utils/writer'

const plural = (n: number, one: string, many = `${one}s`) =>
  `${num(n)} ${n === 1 ? one : many}`

const groups: { kind: EntityKind; name: string; always?: boolean }[] = [
  { kind: 'character', name: 'People', always: true },
  { kind: 'location', name: 'Places', always: true },
  { kind: 'item', name: 'Things' },
  { kind: 'faction', name: 'Groups' },
  { kind: 'lore', name: 'Rules of this world' },
]
const countOf = (found: Found, kind: EntityKind) =>
  found.entities.filter(e => e.kind === kind).length

export default function ImportPage() {
  const app = useApp()
  const router = useRouter()
  const projects = useStore(s => s.library.projects)
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [problem, setProblem] = useState('')
  const [tries, setTries] = useState(0)
  const [file, setFile] = useState('')
  const [step, setStep] = useState(0)
  const [found, setFound] = useState<Found | null>(null)
  /** A story read back from its full copy. It has everything already, so it skips the steps. */
  const [copy, setCopy] = useState<Project | null>(null)
  const [dropped, setDropped] = useState<string[]>([])
  // The writer's own AI reads along too, once they have one and haven't turned that off.
  const prefs = usePrefs()
  const connected = useStore(s => anyConnected(s.ais))
  const reads = connected && prefs.autoRead
  const [reading, setReading] = useState<'no' | 'reading' | 'done'>('no')
  /** The AI doing the reading, once it has found something. */
  const [reader, setReader] = useState<Made>()
  const [trouble, setTrouble] = useState('')
  const stop = useRef<AbortController>()
  /** Set once the story is open. What the AI still finds goes there. */
  const opened = useRef<{ project: string; dropped: string[] } | null>(null)
  // Whether it belongs with one of the writer's other books. Undefined until they say.
  const [link, setLink] = useState<Follows | null>()
  const [guess, setGuess] = useState<Guess>()
  const { title, entities } = found ?? {}
  useEffect(() => {
    // Once answered, the question stays as it was.
    if (!title || !entities || link !== undefined) return
    let here = true
    import('@/memory/earlier').then(({ guessBook }) => here && setGuess(guessBook(title, entities, projects)))
    return () => void (here = false)
  }, [title, entities, projects, link])
  const chapters = found?.parts.flatMap(p => p.chapters) ?? []
  const pasts = {
    chapters,
    past: chapters.filter(c => c.past).map(c => c.id),
    onPast: (past: string[]) =>
      setFound(f => f && createNextState(f, draft => {
        for (const c of draft.parts.flatMap(p => p.chapters)) c.past = past.includes(c.id)
      })),
  }

  const steps = found
    ? [
        ['Reading your story', plural(found.words, 'word')],
        ['Finding chapters', plural(chapters.length, 'chapter')],
        [
          'Finding scenes',
          plural(
            chapters.reduce((n, c) => n + c.scenes.length, 0),
            'scene',
          ),
        ],
        [
          'Meeting the people',
          plural(countOf(found, 'character'), 'person', 'people'),
        ],
        ['Finding the places', plural(countOf(found, 'location'), 'place')],
      ]
    : []
  const done = Boolean(found) && step >= steps.length

  useEffect(() => {
    document.title = 'Bring in your writing | HalfWriter'
    return () => {
      if (!opened.current) stop.current?.abort()
    }
  }, [])

  const seal = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (done) burst(seal.current)
  }, [done])

  /** Runs on after the story is opened, so nobody has to wait for it. */
  const read = async (story: Found) => {
    const { signal } = (stop.current = new AbortController())
    const late: { finds: Find[]; ai?: Made }[] = []
    setReader(undefined)
    setReading('reading')
    try {
      await readStory(
        story,
        (finds, ai) => {
          setReader(ai)
          if (opened.current) late.push({ finds, ai })
          else
            setFound(
              f =>
                f && createNextState(f, draft => learn(draft, finds, { ai })),
            )
        },
        signal,
      )
    } catch (error) {
      if (!(error instanceof WriterError))
        console.error('The story could not be read:', error)
      setTrouble(
        error instanceof WriterError
          ? error.message
          : 'Your co-writer couldn’t finish reading.',
      )
    }
    if (signal.aborted) return
    setReading('done')
    for (const more of late)
      if (opened.current) app(library.learned({ ...opened.current, ...more }))
  }

  const start = async (name: string, result: Found) => {
    if (!result.words) {
      setProblem('That file has no text in it. Try another one.')
      return
    }
    setProblem('')
    setTrouble('')
    setReading('no')
    setReader(undefined)
    setFile(name)
    setDropped([])
    setLink(undefined)
    setGuess(undefined)
    setFound(result)
    setStep(0)
    if (reads) void read(result)
    for (let i = 1; i <= 5; i++) {
      await wait(110)
      setStep(i)
    }
  }

  const take = async (picked?: File) => {
    if (!picked) return
    setTries(n => n + 1)
    if (/\.json$/i.test(picked.name)) {
      try {
        const { readCopy } = await import('@/utils/restore')
        const story = readCopy(await picked.text())
        setProblem('')
        // Two books with one name are hard to tell apart on the shelf.
        const twin = Object.values(projects).some(p => p.title === story.title)
        setCopy(twin ? { ...story, title: `${story.title} (copy)` } : story)
      } catch (error) {
        console.error('The full copy could not be read:', error)
        setProblem(
          error instanceof Error && error.name === 'BadCopy'
            ? error.message
            : 'I couldn’t open that file. Check your connection and try again.',
        )
      }
      return
    }
    const word = /\.docx$/i.test(picked.name)
    if (!word && !/\.(md|markdown|txt)$/i.test(picked.name)) {
      setProblem(
        /\.doc$/i.test(picked.name)
          ? 'That’s an older kind of Word file. In Word, choose Save As and pick Word Document (.docx), then drop that file here.'
          : 'I can’t read that kind of file yet. Try a Word file (.docx), a text file (.txt or .md) or a full copy (.json).',
      )
      return
    }
    try {
      start(
        picked.name,
        word
          ? await parseWord(picked)
          : parseManuscript(picked.name, await picked.text()),
      )
    } catch (error) {
      console.error('The file could not be read:', error)
      setProblem(
        'I couldn’t open that file. It may be damaged or locked with a password. Try saving a new copy.',
      )
    }
  }

  const create = async () => {
    if (!found) return
    const slug =
      found.title
        .toLowerCase()
        .replace(/[^\p{L}\d]+/gu, '-')
        .replace(/^-|-$/g, '') || 'imported'
    let id = slug
    for (let n = 2; projects[id]; n++) id = `${slug}-${n}`
    let follows = link ?? undefined
    if (follows && dropped.length) {
      // Whoever was unticked here shouldn't come back from there.
      const { apartFrom } = await import('@/memory/earlier')
      follows = { ...follows, apart: relatedBooks({ id, follows }, projects).flatMap(r => apartFrom(r.book, found.entities, dropped)) }
    }
    app(library.projectPut({ ...toProject(found, id, dropped), ...(follows && { follows }) }))
    opened.current = { project: id, dropped }
    router.push(`/projects/${id}/write`)
  }

  const restore = async () => {
    if (!copy) return
    const { asNew } = await import('@/utils/restore')
    const story = asNew({ ...copy, title: copy.title.trim() || 'Untitled story' }, projects)
    app(library.projectPut(story))
    router.push(`/projects/${story.id}/write`)
  }

  return (
    <div className="min-h-dvh bg-desk">
      <DeskBar />
      <main className="mx-auto max-w-2xl px-5 pb-24 pt-6 sm:pt-10">
        {done && <Seal ref={seal} className="mb-5" />}
        <h1 className="text-3xl font-bold tracking-tight">
          {copy ? 'Your story is ready to come back' : done ? 'Here’s what I found' : 'Bring in your writing'}
        </h1>
        <p className="mt-2 max-w-[56ch] text-md text-ink-2">
          {copy
            ? copy.id in projects
              ? 'It comes back as a story of its own. The one you already have stays as it is.'
              : 'Everything in the copy is here, notes and all.'
            : done
              ? 'Untick anyone or anything that doesn’t belong. You can change it all later.'
              : 'I’ll split it into chapters and get to know the people and places in it.'}
          {!found &&
            !copy &&
            (reads
              ? ' Your connected AI reads it too, to describe them.'
              : ' Nothing is sent to an AI.')}
        </p>

        {!found && !copy && (
          <>
            <div
              onDragOver={e => {
                e.preventDefault()
                setOver(true)
              }}
              onDragLeave={() => setOver(false)}
              onDrop={e => {
                e.preventDefault()
                setOver(false)
                take(e.dataTransfer.files[0])
              }}
              className={cn(
                'mt-8 grid place-items-center rounded-2xl border-2 border-dashed bg-paper px-6 py-16 text-center transition-colors',
                over ? 'border-pencil bg-pencil-wash' : 'border-line-strong',
              )}
            >
              <span
                className={cn(
                  'grid h-16 w-16 place-items-center rounded-full bg-pencil-wash text-pencil transition-transform duration-300 ease-out',
                  over && '-translate-y-2 scale-110',
                )}
              >
                <FileUp className="h-7 w-7" />
              </span>
              <p className="mt-5 text-xl font-bold tracking-tight">
                Drop your story here
              </p>
              <p className="mt-1 text-ink-3">
                A Word file (.docx) or a text file (.txt or .md)
              </p>
              <p className="mt-1 text-ink-3">
                Or a full copy you downloaded here (.json)
              </p>
              <Button
                look="primary"
                size="lg"
                className="mt-7"
                onClick={() => input.current?.click()}
              >
                Choose a file
              </Button>
              <input
                ref={input}
                type="file"
                accept=".md,.markdown,.txt,.docx,.json"
                aria-label="Your story file"
                className="sr-only"
                tabIndex={-1}
                onChange={e => {
                  take(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </div>
            {problem && (
              <p
                key={tries}
                role="alert"
                className="nudge mt-4 rounded-lg bg-draft-wash px-5 py-4 text-md"
              >
                {problem}
              </p>
            )}
          </>
        )}

        {copy && (
          <div className="rise mt-8 rounded-2xl bg-paper p-6 shadow-sheet sm:p-8">
            <div className="flex gap-6">
              <Cover project={copy} className="w-24 shrink-0 self-start sm:w-32" />
              <div className="min-w-0 flex-1">
                <input
                  aria-label="Name of your story"
                  value={copy.title}
                  onChange={e => setCopy({ ...copy, title: e.target.value })}
                  className="-mx-2 w-[calc(100%+1rem)] rounded-sm bg-transparent px-2 text-2xl font-bold tracking-tight hover:bg-desk-soft focus:bg-desk-soft focus:outline-none"
                />
                {copy.author && <p className="mt-1 text-md text-ink-2">by {copy.author}</p>}
                <p className="tnum mt-2 text-ink-3">
                  {plural(chaptersOf(copy).length, 'chapter')}, {plural(projectWords(copy), 'word')}
                </p>
                {copy.entities.length > 0 && (
                  <p className="tnum text-ink-3">
                    {plural(copy.entities.length, 'person, place or thing', 'people, places and things')}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-9 flex flex-wrap items-center gap-2">
              <Button look="primary" size="lg" onClick={restore}>
                Bring it back
              </Button>
              <Button look="quiet" size="lg" onClick={() => setCopy(null)}>
                Use another file
              </Button>
            </div>
          </div>
        )}

        {found && !done && (
          <div
            className="mt-8 rounded-2xl bg-paper p-6 shadow-sheet sm:p-8"
            role="status"
          >
            <p className="truncate text-sm text-ink-3">{file}</p>
            <ol className="mt-3">
              {steps.map(([name, result], i) => (
                <li
                  key={name}
                  className={cn(
                    'flex h-12 items-center gap-4 text-md font-medium transition-colors',
                    i > step && 'text-ink-3',
                  )}
                >
                  <span className="grid h-6 w-6 place-items-center">
                    {i < step ? (
                      <Tick className="h-5 w-5 text-good" />
                    ) : i === step ? (
                      <LoaderCircle className="h-5 w-5 animate-spin text-pencil" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-line-strong" />
                    )}
                  </span>
                  {name}
                  {i < step && (
                    <span className="tnum pop-in ml-auto font-normal text-ink-2">
                      {result}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {found && done && (
          <div className="rise mt-8 rounded-2xl bg-paper p-6 shadow-sheet sm:p-8">
            <div className="flex gap-6">
              {found.art && (
                <Cover
                  project={{
                    id: '',
                    title: found.title,
                    art: found.art,
                  }}
                  className="w-24 shrink-0 self-start sm:w-32"
                />
              )}
              <div className="min-w-0 flex-1">
                <input
                  aria-label="Name of your story"
                  value={found.title}
                  onChange={e => setFound({ ...found, title: e.target.value })}
                  className="-mx-2 w-[calc(100%+1rem)] rounded-sm bg-transparent px-2 text-2xl font-bold tracking-tight hover:bg-desk-soft focus:bg-desk-soft focus:outline-none"
                />
                <label className="mt-1 flex items-center text-md text-ink-2">
                  by
                  <input
                    aria-label="Name of the writer"
                    value={found.author}
                    placeholder="Your name"
                    onChange={e =>
                      setFound({ ...found, author: e.target.value })
                    }
                    className="min-w-0 flex-1 rounded-sm bg-transparent px-1.5 hover:bg-desk-soft focus:bg-desk-soft focus:outline-none"
                  />
                </label>
                <p className="tnum mt-2 text-ink-3">
                  {plural(chapters.length, 'chapter')},{' '}
                  {plural(found.words, 'word')}
                </p>
                {reading === 'reading' && (
                  <p
                    role="status"
                    className="mt-3 flex items-center gap-2 text-pencil"
                  >
                    <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" />
                    <AiMark made={reader} />
                    Your co-writer is still reading. You don’t have to wait.
                  </p>
                )}
                {reading === 'done' && (
                  <AiMark
                    made={reader}
                    named
                    says="Read by"
                    className="mt-3 flex"
                  />
                )}
                {trouble && <p className="mt-3 text-ink-2">{trouble}</p>}
              </div>
            </div>

            {guess ? (
              <SameWorld
                title={guess.book.title}
                names={guess.names}
                value={link === undefined ? undefined : link ? link.way : 'none'}
                onChange={way => setLink(way === 'none' ? null : { ...link, ...followsOf(guess.book, way) })}
              >
                {link && <Standings asked books={projects} value={link} onChange={setLink} {...pasts} />}
              </SameWorld>
            ) : (
              Object.keys(projects).length > 0 && (
                <div className="mt-6">
                  <BookPick
                    label="Does it belong with one of your books?"
                    {...pasts}
                    value={link ?? undefined}
                    onChange={to => setLink(to ?? null)}
                  />
                </div>
              )
            )}

            {groups.map(({ kind, name, always }) => {
              const list = found.entities.filter(e => e.kind === kind)
              if (!list.length && !always) return null
              return (
                <section key={kind} className="mt-8">
                  <h2 className="mb-1 text-lg font-bold tracking-tight">
                    {name}
                  </h2>
                  {list.length ? (
                    <ul className="-mx-3">
                      {list.map((p, i) => {
                        const on = !dropped.includes(p.name)
                        return (
                          <li
                            key={p.id}
                            className="rise"
                            style={{
                              animationDelay: `${120 + Math.min(i, 8) * 45}ms`,
                            }}
                          >
                            <label className="flex cursor-pointer items-center gap-4 rounded-lg px-3 py-2 hover:bg-desk-soft">
                              <span className={cn(!on && 'opacity-40')}>
                                <Avatar entity={{ kind, name: p.name }} />
                              </span>
                              <span
                                className={cn(
                                  'min-w-0 flex-1',
                                  !on && 'text-ink-3',
                                )}
                              >
                                <span className="block text-md font-semibold">
                                  {p.name}
                                </span>
                                {(p.role || p.summary) && (
                                  <span
                                    className={cn(
                                      'block truncate',
                                      on && 'text-ink-2',
                                    )}
                                  >
                                    {p.role || p.summary}
                                  </span>
                                )}
                              </span>
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={() =>
                                  setDropped(d =>
                                    on
                                      ? [...d, p.name]
                                      : d.filter(n => n !== p.name),
                                  )
                                }
                                className="h-5 w-5 accent-[rgb(var(--pencil))]"
                              />
                            </label>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="text-ink-3">
                      None stood out. You can add them as you go.
                    </p>
                  )}
                </section>
              )
            })}

            <div className="mt-9 flex flex-wrap items-center gap-2">
              <Button look="primary" size="lg" onClick={create}>
                Open my story
              </Button>
              <Button
                look="quiet"
                size="lg"
                onClick={() => {
                  stop.current?.abort()
                  setFound(null)
                }}
              >
                Use another file
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
