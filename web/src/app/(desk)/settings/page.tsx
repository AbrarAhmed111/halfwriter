'use client'

import { ChevronDown } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { AiChoices } from '@/components/settings/ai-choices'
import { AiOrder } from '@/components/settings/ai-order'
import { AiRow } from '@/components/settings/ai-row'
import { DeleteAccount } from '@/components/settings/delete-account'
import { SaveKeys } from '@/components/settings/save-keys'
import { DeskBar } from '@/components/shell/desk-bar'
import { Segmented, Switch } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { embedderFor, embedders } from '@/memory/embedders'
import { notifyDone } from '@/components/ui/toast'
import { desk, type Prefs } from '@/store/deskSlice'
import { onShelf } from '@/store/bin'
import { useApp, usePrefs, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { useUser } from '@/lib/useUser'
import { type AiId, aiOf, browserKeys, rearranged, usableOf } from '@/utils/ais'
import { cn, num } from '@/utils/text'
import { themes } from '@/utils/theme'

const jobs: { id: keyof Prefs['models']; name: string }[] = [
  { id: 'writing', name: 'Writing and rewriting' },
  { id: 'analysis', name: 'Answering questions' },
]

const keptHere =
  'Your keys are kept in this browser and never saved on our server. They go along only when you ask HalfWriter for something. Signing out removes them.'

export default function SettingsPage() {
  const app = useApp()
  const prefs = usePrefs()
  const user = useUser()
  const mine = useStore(s => s.ais)
  const projects = useStore(s => s.library.projects)
  const unread = useStore(s => Object.values(s.memory.indexing).find(i => i.problem)?.problem)
  const [resetting, setResetting] = useState(false)
  const [more, setMore] = useState(false)
  const set = (change: Partial<Prefs>) => app(desk.prefsSet(change))
  // Whichever writes is always on top.
  const order = [prefs.models.writing, ...prefs.order]
  const usable = usableOf(mine, order, prefs.localOnly)
  const off = usableOf(mine, order, false).filter(a => !usable.includes(a))
  const meaner: AiId | undefined = embedderFor(mine, prefs)
  // When the chosen AI isn’t there, the first one that is does the job.
  const doing = (job: keyof Prefs['models']) =>
    (usable.find(a => a.id === prefs.models[job]) ?? usable[0])?.id

  useEffect(() => {
    document.title = 'Settings | HalfWriter'
  }, [])

  return (
    <div className="min-h-dvh bg-desk">
      <DeskBar />
      <main className="mx-auto max-w-2xl px-5 pb-28 pt-6 sm:pt-10">
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>

        <Section
          title="The AI behind HalfWriter"
          lead="Choose the AI that helps you write. The app is free, so you only pay the AI company, if anything."
        >
          {user && <SaveKeys className="mb-6 rounded-lg bg-desk-soft p-5" />}
          <AiOrder
            ids={usable.map(a => a.id)}
            rest={off.map(a => a.id)}
            onOrder={next => set(rearranged(mine, prefs, next))}
          >
            {(id, grip) => {
              const a = aiOf(id)
              return (
                <AiRow
                  ai={a}
                  grip={grip}
                  blocked={prefs.localOnly && !a.start}
                  inUse={doing('writing') === id}
                  onUse={() => {
                    const before = prefs.models
                    set({ models: { ...before, writing: id, analysis: id, continuity: id } })
                    notifyDone(`HalfWriter uses ${a.name} now`, () => set({ models: before }))
                  }}
                />
              )
            }}
          </AiOrder>
          <div className={cn(usable.length + off.length > 0 && 'mt-5 border-t border-line pt-5')}>
            <AiChoices without={[...usable, ...off].map(a => a.id)}>
              {id => (
                <AiRow
                  ai={aiOf(id)}
                  blocked={prefs.localOnly && !aiOf(id).start}
                  inUse={false}
                  onUse={() => {}}
                />
              )}
            </AiChoices>
          </div>
          <div className="mt-4 grid text-sm text-ink-3 [&>p]:[grid-area:1/1]">
            {/* Holds the space until it is known who is here, and when the text changes. */}
            <p aria-hidden className="invisible">
              {keptHere}
            </p>
            {user === null && <p>{keptHere}</p>}
            {user && (
              <p>
                Your keys are encrypted and saved to your account. We decrypt them only when you ask
                HalfWriter for something.
                {browserKeys(mine).length > 0 && ' Keys you kept in this browser stay only here.'}
              </p>
            )}
          </div>
          <div className="mt-6 space-y-5 border-t border-line pt-6">
            <Switch
              label="Read along while I write"
              hint="Notices new people each time you pause, and when a mistake you were told about is fixed."
              on={prefs.autoRead}
              onChange={autoRead => set({ autoRead })}
            />
            <Switch
              label="Keep my writing away from online AIs"
              hint="Only uses an AI that runs on your own computer."
              on={prefs.localOnly}
              onChange={localOnly => set({ localOnly })}
            />
            {user && (
              <Switch
                label="Search my story by meaning"
                hint={
                  meaner
                    ? `Finds what you said in other words. ${aiOf(meaner).name} reads your story once, and again where you change it.`
                    : 'Finds what you said in other words. Connect ChatGPT, Gemini, Mistral or Ollama to use it.'
                }
                on={prefs.meaning}
                onChange={meaning => {
                  set({ meaning })
                  if (meaning) void import('@/memory/keeper').then(k => k.tend(true))
                }}
              />
            )}
            {user && prefs.meaning && unread && (
              <p role="status" className="text-sm text-ink-2">
                {unread}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(m => !m)}
            className="tap mt-6 flex items-center gap-1.5 rounded-full font-semibold text-ink-2 hover:text-ink"
          >
            Use different AIs for different jobs
            <ChevronDown className={cn('h-4 w-4 transition-transform', more && 'rotate-180')} />
          </button>
          {more && (
            <div className="pop-in mt-4 space-y-3">
              {jobs.map(j => (
                <label
                  key={j.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2"
                >
                  <span className="font-medium">{j.name}</span>
                  <select
                    className="field w-52"
                    disabled={!usable.length}
                    value={doing(j.id) ?? ''}
                    onChange={e => set({ models: { ...prefs.models, [j.id]: e.target.value } })}
                  >
                    {!usable.length && <option value="">Connect an AI first</option>}
                    {usable.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {user && prefs.meaning && meaner && (
                <label className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                  <span className="font-medium">Searching by meaning</span>
                  <select
                    className="field w-52"
                    value={meaner}
                    onChange={e => {
                      set({ models: { ...prefs.models, embedding: e.target.value } })
                      void import('@/memory/keeper').then(k => k.tend(true))
                    }}
                  >
                    {usable.filter(a => a.id in embedders).map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </Section>

        <Section title="How the page looks">
          <div className="space-y-6">
            <Segmented
              label="Font"
              value={prefs.font}
              onChange={font => set({ font })}
              options={[
                { id: 'classic', label: <span className="font-serif">Classic</span> },
                { id: 'modern', label: 'Modern' },
                { id: 'typewriter', label: <span className="font-typewriter">Typewriter</span> },
              ]}
            />
            <p
              className="rounded-lg bg-desk-soft p-6"
              style={{ fontSize: prefs.size, lineHeight: 1.7, fontFamily: families[prefs.font] }}
            >
              Emily counted the steps going down, the way she had counted them in spring, and came
              to forty-two.
            </p>
            <label className="block">
              <span className="mb-1 flex justify-between font-medium">
                Text size
                <span className="tnum font-normal text-ink-3">{prefs.size}</span>
              </span>
              <input
                type="range"
                className="range"
                min={15}
                max={26}
                value={prefs.size}
                onChange={e => set({ size: Number(e.target.value) })}
              />
            </label>
            <Segmented
              label="Light or dark"
              value={prefs.theme}
              onChange={theme => set({ theme })}
              options={themes}
            />
            <div className="space-y-5 border-t border-line pt-6">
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
              <Switch
                label="Underline names"
                hint="Point at a name in your story to see who it is."
                on={prefs.entities}
                onChange={entities => set({ entities })}
              />
            </div>
          </div>
        </Section>

        {onShelf(projects).length > 0 && (
        <Section title="Words a day" lead="A small goal you can keep beats a big one you can’t.">
          <div className="space-y-3">
            {onShelf(projects).map(p => (
              <label key={p.id} className="flex items-center justify-between gap-4">
                <span className="min-w-0 truncate font-medium">{p.title}</span>
                <input
                  type="number"
                  min={50}
                  step={50}
                  value={p.dailyGoal}
                  onChange={e =>
                    app(
                      library.projectEdited({
                        project: p.id,
                        change: { dailyGoal: Math.max(1, Number(e.target.value)) },
                      }),
                    )
                  }
                  className="field tnum w-28 text-right"
                />
              </label>
            ))}
          </div>
        </Section>
        )}

        <Section
          title="Your writing"
          lead={
            user
              ? 'Everything you write is saved to your account. Sign in on any device to keep going.'
              : 'Everything you write is kept in this browser. Sign in to save it to an account.'
          }
        >
          {onShelf(projects).length > 0 && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-medium">Keep a copy of your own</p>
                <p className="text-sm text-ink-3">One file for each story, with its notes. You can bring it back here at any time.</p>
              </div>
              <Button
                onClick={() =>
                  void import('@/utils/export').then(({ download, toBackup }) =>
                    onShelf(projects).forEach(p => download(`${p.id}-full-copy.json`, toBackup(p), 'application/json')),
                  )
                }
              >
                Download everything
              </Button>
            </div>
          )}
          {user === null && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-medium">Delete all your stories</p>
                <p className="text-sm text-ink-3">Removes everything you wrote in this browser.</p>
              </div>
              <Button look="danger" onClick={() => setResetting(true)}>
                Delete everything
              </Button>
            </div>
          )}
          {user && <DeleteAccount user={user.id} />}
        </Section>
      </main>

      <Dialog open={resetting} onClose={() => setResetting(false)} title="Delete everything?">
        <p className="text-md text-ink-2">
          This deletes all {num(Object.keys(projects).length)} stories in this browser. You can’t
          undo it.
        </p>
        <div className="mt-7 flex justify-end gap-2">
          <Button look="quiet" onClick={() => setResetting(false)}>
            Keep my work
          </Button>
          <Button
            look="danger"
            onClick={() => {
              app(library.restored({ projects: {} }))
              setResetting(false)
              notifyDone('Your stories are deleted')
            }}
          >
            Delete everything
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

const families = {
  modern: 'var(--font-ui)',
  classic: 'var(--font-story)',
  typewriter: 'var(--font-typewriter)',
}

const Section = ({
  title,
  lead,
  children,
}: {
  title: string
  lead?: string
  children: ReactNode
}) => (
  <section className="mt-6 rounded-2xl bg-paper p-6 shadow-sheet sm:p-8">
    <h2 className="text-xl font-bold tracking-tight">{title}</h2>
    {lead && <p className="mt-1.5 max-w-[56ch] text-ink-2">{lead}</p>}
    <div className="mt-6">{children}</div>
  </section>
)
