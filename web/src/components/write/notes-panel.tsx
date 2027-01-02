'use client'

import { AnimatePresence } from 'framer-motion'
import { EyeOff, Sparkle, TriangleAlert } from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { useGo } from '@/components/shell/useGo'
import { Answered, Saved } from '@/components/story/answered'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store/hooks'
import { clip } from '@/utils/cowriter'
import { cn, toPlain, type Place } from '@/utils/text'
import type { Project } from '@/utils/types'
import { SinceLast } from './since-last'
import { Caret } from './cowriter-bar'
import { SidePanel } from './side-panel'
import { useFacts } from './useFacts'

// They need the record of the whole story, which the page opens without.
const KnownHere = dynamic(() => import('./known-here').then(m => m.KnownHere), { ssr: false })
const RestsHere = dynamic(() => import('./rests-here').then(m => m.RestsHere), { ssr: false })

const Section = ({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) => (
  <section>
    <div className="mb-2.5 flex items-center justify-between">
      <h3 className="font-bold">{title}</h3>
      {action}
    </div>
    {children}
  </section>
)

/** Style rules that can be checked by looking. */
function slips(plain: string, rules: Project['rules']) {
  const out: string[] = []
  rules
    .filter(r => r.on)
    .forEach(r => {
      if (/em dash/i.test(r.text)) {
        const n = plain.split('—').length - 1
        if (n) out.push(`${n} em ${n === 1 ? 'dash' : 'dashes'}`)
      }
      const banned = r.text.match(/don.t use [“"]([^”"]+)[”"]/i)?.[1]
      if (banned) {
        const n = [
          ...plain.matchAll(
            new RegExp(`\\b${banned.replace(/[^\p{L}\s]/gu, '')}\\b`, 'gi'),
          ),
        ].length
        if (n) out.push(`“${banned}” ${n === 1 ? 'once' : `${n} times`}`)
      }
    })
  return out
}

export function NotesPanel({
  project,
  place,
  onDetails,
}: {
  project: Project
  place: Place
  onDetails: () => void
}) {
  const { scene, chapterNo } = place
  const { keep, drop } = useFacts(project)
  const go = useGo(project.id)
  const reading = useStore(s => s.desk.engine === 'reading')

  const noticed = project.facts.filter(
    f => f.status === 'proposed' && f.scene === scene.id,
  )
  const odd = project.issues.filter(
    i =>
      i.status === 'open' &&
      (i.now.scene === scene.id || i.earlier.scene === scene.id),
  )
  const people = project.entities.filter(e => scene.who.includes(e.id))
  const threads = project.threads.filter(
    t => t.status !== 'resolved' && t.beats.some(b => b.chapter === chapterNo),
  )
  const secrets = project.intents.filter(
    i => (!i.until || i.until > chapterNo) && scene.who.includes(i.about),
  )
  const broken = slips(toPlain(scene.html), project.rules)
  const setting = [scene.place, scene.when].filter(Boolean).join(', ')

  return (
    <SidePanel title="Notes">
      <div className="h-full space-y-8 overflow-y-auto px-5 pb-10 pt-1">
        <SinceLast project={project} />
        {odd.map(issue => {
          const mine = issue.now.scene === scene.id ? issue.now : issue.earlier
          return (
            <button
              key={issue.id}
              type="button"
              onClick={() => go(scene.id, mine.mark)}
              className="flex w-full gap-3 rounded-lg bg-draft-wash p-4 text-left transition-[filter] hover:brightness-[0.98]"
            >
              <TriangleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0 text-draft" />
              <span>
                <span className="block font-bold">{issue.title}</span>
                <span className="mt-1 block text-sm text-ink-2">
                  {issue.why}
                </span>
              </span>
            </button>
          )
        })}

        <AnimatePresence initial={false}>
          {(noticed.length > 0 || reading) && (
            <Answered
              key="noticed"
              project={project.id}
              ids={noticed.map(f => f.id)}
              gap={32}
            >
              {() => (
                <Section title="I noticed something new">
                  <AnimatePresence initial={false}>
                    {noticed.map(fact => (
                      <Answered
                        key={fact.id}
                        project={project.id}
                        ids={[fact.id]}
                      >
                        {saved => (
                          <div
                            className={cn(
                              'mb-2.5 rounded-lg bg-pencil-wash p-4 transition-colors duration-200',
                              saved && 'bg-good-wash',
                            )}
                          >
                            <p className="font-semibold">{fact.text}</p>
                            <p className="mt-1 text-sm text-ink-2">
                              “{clip(fact.quote.replace(/^“|”$/g, ''), 90)}”
                            </p>
                            <div className="mt-3 flex gap-1.5">
                              {saved ? (
                                <Saved />
                              ) : (
                                <>
                                  <Button size="sm" onClick={() => keep(fact)}>
                                    Save to my story
                                  </Button>
                                  <Button
                                    size="sm"
                                    look="quiet"
                                    onClick={() => drop(fact)}
                                  >
                                    Not right
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </Answered>
                    ))}
                  </AnimatePresence>
                  {reading && (
                    <p
                      className="flex items-center gap-2.5 text-sm text-ink-2"
                      role="status"
                    >
                      <Caret busy /> Reading what you wrote
                    </p>
                  )}
                </Section>
              )}
            </Answered>
          )}
        </AnimatePresence>

        <Section
          title="In this scene"
          action={
            <button
              type="button"
              onClick={onDetails}
              className="tap rounded-full px-2.5 py-1 text-sm font-semibold text-ink-2 hover:bg-ink/[0.06] hover:text-ink"
            >
              {people.length || setting ? 'Change' : 'Add'}
            </button>
          }
        >
          {setting && <p className="mb-3 text-ink-2">{setting}</p>}
          <ul className="-mx-2">
            {people.map(p => (
              <li key={p.id}>
                <Link
                  href={`/projects/${project.id}/bible?entry=${p.id}`}
                  className="flex items-center gap-3 rounded p-2 transition-colors hover:bg-desk-soft"
                >
                  <Avatar entity={p} />
                  <span className="min-w-0">
                    <span className="block font-semibold">{p.name}</span>
                    <span className="block text-sm text-ink-2">
                      {p.mood ?? p.role}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {!people.length && !setting && (
            <p className="text-ink-2">
              Say who is here and where it happens, and HalfWriter will keep
              it in mind. It also picks up names as you write.
            </p>
          )}
        </Section>

        {people.some(p => p.kind === 'character') && (
          <Section title="Who knows what here">
            <KnownHere key={scene.id} project={project} scene={scene.id} people={people.filter(p => p.kind === 'character')} />
          </Section>
        )}

        <RestsHere key={`rests-${scene.id}`} project={project} scene={scene} />

        {broken.length > 0 && (
          <Section title="Against your rules">
            <p className="text-ink-2">{broken.join(', ')} in this scene.</p>
          </Section>
        )}

        {secrets.length > 0 && (
          <Section title="Don’t give away yet">
            <ul className="space-y-2.5">
              {secrets.map(s => (
                <li key={s.id} className="flex gap-2.5 text-ink-2">
                  <EyeOff className="mt-0.5 h-[18px] w-[18px] shrink-0 text-ink-3" />
                  <span>
                    {s.text}
                    {s.until && ` Until chapter ${s.until}.`}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {threads.length > 0 && (
          <Section title="Questions readers have here">
            <ul className="space-y-2.5">
              {threads.map(t => (
                <li key={t.id} className="flex gap-2.5 text-ink-2">
                  <Sparkle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-ink-3" />
                  <Link
                    href={`/projects/${project.id}/threads?thread=${t.id}`}
                    className="hover:text-ink hover:underline"
                  >
                    {t.question}
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </SidePanel>
  )
}
