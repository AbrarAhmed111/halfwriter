'use client'

import { useEffect, useState } from 'react'
import { ConnectButton } from '@/components/settings/connect-button'
import { Page } from '@/components/shell/page'
import { Prose } from '@/components/story/prose'
import { Avatar } from '@/components/ui/avatar'
import { firstName } from '@/utils/text'
import type { Project } from '@/utils/types'

type Recorded = (typeof import('@/sample/story'))['sampleTalk']

/** A talk from the sample story that was written beforehand. It can be read, and not answered. */
export function RecordedTalk({ project, back }: { project: Project; back: { href: string; label: string } }) {
  const [talk, setTalk] = useState<Recorded>()
  useEffect(() => {
    let here = true
    import('@/sample/story').then(m => here && setTalk(m.sampleTalk), error => console.error('The talk could not be opened:', error))
    return () => void (here = false)
  }, [])
  const person = project.entities.find(e => e.id === talk?.who)
  const name = person ? firstName(person.name) : ''
  return (
    <Page
      title={name ? `Talk to ${name}` : 'Talk to a character'}
      back={back}
      lead="An example, written beforehand. Connect an AI to ask your own questions."
      actions={<ConnectButton />}
      className="max-w-3xl"
    >
      {talk && person && (
        <>
          <div className="flex items-center gap-4">
            <Avatar entity={person} size="card" />
            <p className="text-ink-2">
              Where {name} stands in the story: <span className="font-medium text-ink">{talk.at}</span>
            </p>
          </div>
          <div className="mt-8" role="group" aria-label={`Example talk with ${name}`}>
            {talk.lines.map(l =>
              l.from === 'you' ? (
                <p key={l.text} className="ml-auto mt-7 w-fit max-w-[88%] rounded-lg rounded-br-sm bg-key-wash px-4 py-2.5 font-medium first:mt-0">
                  {l.text}
                </p>
              ) : (
                <div key={l.text} className="mt-4 space-y-3">
                  <p className="text-sm font-semibold text-ink-2">{name}</p>
                  <Prose text={l.text.split('\n')} writing={false} />
                </div>
              ),
            )}
          </div>
          <p className="mt-10 max-w-[62ch] rounded-xl bg-pencil-wash px-5 py-4">{talk.note}</p>
        </>
      )}
    </Page>
  )
}
