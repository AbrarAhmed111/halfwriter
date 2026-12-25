'use client'

import { FileUp, LoaderCircle } from 'lucide-react'
import { useRouter } from '@/components/shell/nav'
import { useEffect, useRef, useState } from 'react'
import { DeskBar } from '@/components/shell/desk-bar'
import { Avatar } from '@/components/ui/avatar'
import { burst } from '@/components/ui/burst'
import { Button } from '@/components/ui/button'
import { Seal, Tick } from '@/components/ui/done'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { wait } from '@/utils/cowriter'
import { parseManuscript, sampleManuscript, toProject, type Found } from '@/utils/import'
import { cn, num } from '@/utils/text'

const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`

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
  const [dropped, setDropped] = useState<string[]>([])

  const steps = found
    ? [
        ['Reading your story', plural(found.words, 'word')],
        ['Finding chapters', plural(found.chapters.length, 'chapter')],
        ['Finding scenes', plural(found.chapters.reduce((n, c) => n + c.scenes.length, 0), 'scene')],
        ['Meeting the people', plural(found.people.length, 'person', 'people')],
        ['Finding the places', plural(found.places.length, 'place')],
      ]
    : []
  const done = Boolean(found) && step >= steps.length

  useEffect(() => {
    document.title = 'Bring in your writing | HalfWriter'
  }, [])

  const seal = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (done) burst(seal.current)
  }, [done])

  const start = async (name: string, text: string) => {
    const result = parseManuscript(name, text)
    if (!result.words) {
      setProblem('That file has no text in it. Try another one.')
      return
    }
    setProblem('')
    setFile(name)
    setDropped([])
    setFound(result)
    setStep(0)
    for (let i = 1; i <= 5; i++) {
      await wait(110)
      setStep(i)
    }
  }

  const take = async (picked?: File) => {
    if (!picked) return
    setTries(n => n + 1)
    if (!/\.(md|markdown|txt)$/i.test(picked.name)) {
      setProblem(
        /\.docx?$/i.test(picked.name)
          ? 'Word files aren’t ready in this preview. In Word, choose Save As and pick Plain Text, then drop that file here.'
          : 'I can’t read that kind of file yet. Try a text file (.txt or .md).',
      )
      return
    }
    start(picked.name, await picked.text())
  }

  const create = () => {
    if (!found) return
    const slug = found.title.toLowerCase().replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '') || 'imported'
    let id = slug
    for (let n = 2; projects[id]; n++) id = `${slug}-${n}`
    const keep = (list: Found['people']) => list.map(p => p.name).filter(n => !dropped.includes(n))
    app(library.projectPut(toProject(found, id, keep(found.people), keep(found.places))))
    router.push(`/projects/${id}/write`)
  }

  return (
    <div className="min-h-dvh bg-desk">
      <DeskBar />
      <main className="mx-auto max-w-2xl px-5 pb-24 pt-6 sm:pt-10">
        {done && <Seal ref={seal} className="mb-5" />}
        <h1 className="text-3xl font-bold tracking-tight">
          {done ? 'Here’s what I found' : 'Bring in your writing'}
        </h1>
        <p className="mt-2 max-w-[56ch] text-md text-ink-2">
          {done
            ? 'Untick anyone or anything that doesn’t belong. You can change it all later.'
            : 'I’ll split it into chapters and get to know the people in it. Your file stays in this browser.'}
        </p>

        {!found && (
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
              <p className="mt-5 text-xl font-bold tracking-tight">Drop your story here</p>
              <p className="mt-1 text-ink-3">A text file (.txt or .md)</p>
              <Button look="primary" size="lg" className="mt-7" onClick={() => input.current?.click()}>
                Choose a file
              </Button>
              <input
                ref={input}
                type="file"
                accept=".md,.markdown,.txt,.docx"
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
            <p className="mt-6 text-md text-ink-2">
              Just looking?{' '}
              <button
                type="button"
                className="font-semibold text-pencil hover:underline"
                onClick={() => start('the-salt-letters.md', sampleManuscript)}
              >
                Try it with an example story
              </button>
            </p>
          </>
        )}

        {found && !done && (
          <div className="mt-8 rounded-2xl bg-paper p-6 shadow-sheet sm:p-8" role="status">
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
                    <span className="tnum pop-in ml-auto font-normal text-ink-2">{result}</span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {found && done && (
          <div className="rise mt-8 rounded-2xl bg-paper p-6 shadow-sheet sm:p-8">
            <input
              aria-label="Name of your story"
              value={found.title}
              onChange={e => setFound({ ...found, title: e.target.value })}
              className="-mx-2 w-[calc(100%+1rem)] rounded-sm bg-transparent px-2 text-2xl font-bold tracking-tight hover:bg-desk-soft focus:bg-desk-soft focus:outline-none"
            />
            <p className="tnum mt-1 text-ink-3">
              {plural(found.chapters.length, 'chapter')}, {plural(found.words, 'word')}
            </p>

            {(
              [
                ['People', 'character', found.people],
                ['Places', 'location', found.places],
              ] as const
            ).map(([name, kind, list]) => (
              <section key={name} className="mt-8">
                <h2 className="mb-1 text-lg font-bold tracking-tight">{name}</h2>
                {list.length ? (
                  <ul className="-mx-3">
                    {list.map((p, i) => {
                      const on = !dropped.includes(p.name)
                      return (
                        <li
                          key={p.name}
                          className="rise"
                          style={{ animationDelay: `${120 + Math.min(i, 8) * 45}ms` }}
                        >
                          <label className="flex cursor-pointer items-center gap-4 rounded-lg px-3 py-2 hover:bg-desk-soft">
                            <span className={cn(!on && 'opacity-40')}>
                              <Avatar entity={{ kind, name: p.name }} />
                            </span>
                            <span
                              className={cn('flex-1 text-md font-semibold', !on && 'text-ink-3')}
                            >
                              {p.name}
                            </span>
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                setDropped(d => (on ? [...d, p.name] : d.filter(n => n !== p.name)))
                              }
                              className="h-5 w-5 accent-[rgb(var(--pencil))]"
                            />
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="text-ink-3">None stood out. You can add them as you go.</p>
                )}
              </section>
            ))}

            <div className="mt-9 flex flex-wrap items-center gap-2">
              <Button look="primary" size="lg" onClick={create}>
                Open my story
              </Button>
              <Button look="quiet" size="lg" onClick={() => setFound(null)}>
                Use another file
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
