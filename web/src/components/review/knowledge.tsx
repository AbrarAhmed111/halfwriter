'use client'

import { useMemo, useState } from 'react'
import { ConnectButton } from '@/components/settings/connect-button'
import { SampleButton } from '@/components/sample/button'
import { AskReading } from '@/components/story/ask-reading'
import { Source } from '@/components/story/source'
import { useRule } from '@/components/story/what-they-know'
import { Page } from '@/components/shell/page'
import { Empty } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { gapsIn, secretsIn, type Gap } from '@/ledger/checks'
import { useReads } from '@/ledger/useReads'
import { anyConnected } from '@/store/aisSlice'
import { useStore } from '@/store/hooks'
import type { Project } from '@/utils/types'
import { CheckTabs } from './tabs'

const HEADS: Record<Gap['kind'], string> = {
  'after death': 'After their death', 'not told how': 'How do they know?', 'two places': 'In two places at once',
  order: 'Out of order', 'never learns better': 'Still wrong at the end', away: 'Long gone',
}
const FIRST = 10

/** Who knows what and since when, and where that can't be. All of it is counted from the record, without asking an AI. */
export default function Knowledge({ project }: { project: Project }) {
  const reads = useReads(project.id)
  const rule = useRule(project)
  const connected = useStore(s => anyConnected(s.ais))
  const gaps = useMemo(() => gapsIn(project, reads), [project, reads])
  const secrets = useMemo(() => secretsIn(project, reads), [project, reads])
  const [all, setAll] = useState(false)
  const read = Object.keys(reads).length > 0
  const nameOf = (id: string) => project.entities.find(e => e.id === id)?.name ?? 'Someone'
  const when = (no?: number) => (no === undefined ? 'earlier' : no ? `chapter ${no}` : 'before the story')
  return (
    <Page title="Check" lead="What people know, against what they can know. It rests on what your AI noted about each scene, so it can be wrong." className="max-w-4xl" tabs={<CheckTabs />}>
      <AskReading project={project} again />
      {!read && !connected && (
        <Empty title="Connect an AI to look at this" action={<><ConnectButton /><SampleButton page="continuity?view=knowledge" /></>}>
          It reads each scene once and notes who was there and who learned what. Then I can compare that with what they say and do.
        </Empty>
      )}
      {read && (
        <>
          <section className="mt-8">
            <h2 className="text-lg font-bold tracking-tight">{gaps.length ? `${gaps.length} ${gaps.length === 1 ? 'thing' : 'things'} to look at` : 'Nothing looks impossible'}</h2>
            <ul className="mt-2 divide-y divide-line">
              {gaps.map(g => (
                <li key={g.id} className="py-4">
                  <p className="text-sm font-semibold text-ink-3">{HEADS[g.kind]}{g.unsure && ' · only a guess'}</p>
                  <p className="text-md font-semibold">{g.title}</p>
                  <p className="mt-1 text-ink-2">{g.why}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Source project={project} scene={g.scene} text={g.quote} />
                    <Button size="sm" look="quiet" onClick={() => rule({ item: g.id, text: g.title, says: 'right' }, 'Won’t bring that up again')}>That’s on purpose</Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section className="mt-12">
            <h2 className="text-lg font-bold tracking-tight">Secrets and discoveries</h2>
            <p className="mt-1 text-ink-2">{secrets.length ? 'When your readers are let in, and who knows it since when.' : 'Nobody keeps or uncovers anything yet.'}</p>
            <ul className="mt-2 divide-y divide-line">
              {secrets.slice(0, all ? undefined : FIRST).map(({ item, since, readers, knowers }) => (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 py-4">
                  <div className="min-w-0 flex-1 basis-72">
                    <p className="text-md font-semibold">{item.text}</p>
                    <p className="tnum mt-1 text-ink-2">
                      Readers: chapter {readers}. {knowers.length ? knowers.map(k => `${nameOf(k.who)}: ${when(k.since)}${k.hides ? ', keeps it secret' : ''}`).join('. ') : 'Nobody in the story knows it'}.
                    </p>
                    {since === 0 && <p className="text-sm text-ink-3">So since before the story.</p>}
                  </div>
                  <Source project={project} scene={item.told[0]} text={item.quote} />
                </li>
              ))}
            </ul>
            {secrets.length > FIRST && !all && <Button size="sm" look="quiet" onClick={() => setAll(true)}>Show all {secrets.length}</Button>}
          </section>
        </>
      )}
    </Page>
  )
}
