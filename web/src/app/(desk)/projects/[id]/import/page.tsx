'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { listImports, openImport } from '@/bible/run'
import { Review, Steps } from '@/components/bible/review'
import { Start } from '@/components/bible/start'
import { Page } from '@/components/shell/page'
import { Empty } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { useProject, useStore } from '@/store/hooks'

/** Brings a story bible into a story that is already open, one approved change at a time. */
export default function ImportStoryBiblePage() {
  const project = useProject()!
  const id = useSearchParams().get('doc')
  const doc = useStore(s => (id ? s.imports.docs[id] : undefined))
  const lines = useStore(s => s.imports.lists[project.id])
  const [problem, setProblem] = useState<'' | 'gone' | 'away'>('')
  const [tries, setTries] = useState(0)

  const here = Boolean(doc)
  useEffect(() => {
    if (here) return
    let on = true
    setProblem('')
    const work = id ? openImport(project.id, id) : listImports(project.id).then(() => true)
    work.then(
      ok => on && !ok && setProblem('gone'),
      error => {
        console.error('Story bibles could not be read:', error)
        if (on) setProblem('away')
      },
    )
    return () => void (on = false)
  }, [project.id, id, here, tries])

  return (
    <Page
      title={doc ? doc.name : 'Import story bible'}
      lead={doc ? undefined : 'Bring in notes you keep elsewhere. You see every change before it reaches your story.'}
      actions={<LinkButton look="quiet" href={`/projects/${project.id}/${doc ? 'import' : 'bible'}`}>{doc ? 'All story bibles' : 'Back to your story'}</LinkButton>}
      className="max-w-4xl"
    >
      {doc && doc.project === project.id ? (
        <Review key={doc.id} project={project} doc={doc} />
      ) : id ? (
        problem ? (
          <Empty
            title={problem === 'gone' ? 'This story bible isn’t here' : 'We couldn’t reach your account'}
            action={problem === 'gone' ? <LinkButton href={`/projects/${project.id}/import`}>See all</LinkButton> : <Button onClick={() => setTries(t => t + 1)}>Try again</Button>}
          >
            {problem === 'gone' ? 'It may have been deleted.' : 'Check your connection.'}
          </Empty>
        ) : (
          <p role="status" className="py-20 text-center text-ink-3">Opening</p>
        )
      ) : (
        <>
          <Steps at={0} />
          <Start project={project} lines={lines} />
          {problem === 'away' && (
            <p className="mt-10 text-ink-2">
              I couldn’t look up the ones you brought in before.{' '}
              <button type="button" className="font-semibold text-pencil hover:underline" onClick={() => setTries(t => t + 1)}>Try again</button>
            </p>
          )}
        </>
      )}
    </Page>
  )
}
