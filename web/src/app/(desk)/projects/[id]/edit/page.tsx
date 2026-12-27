'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { Review } from '@/components/edit/review'
import { Start } from '@/components/edit/start'
import { Page } from '@/components/shell/page'
import { LinkButton } from '@/components/ui/button'
import { openEdit } from '@/edit/run'
import { useProject, useStore } from '@/store/hooks'

export default function EditPage() {
  const project = useProject()!
  const params = useSearchParams()
  const id = params.get('doc')
  const scene = params.get('scene') ?? undefined
  const [from, to] = [params.get('from'), params.get('to')]
  const only = useMemo(() => (scene && from && to ? { from: Number(from), to: Number(to) } : undefined), [scene, from, to])
  const doc = useStore(s => (id ? s.edits.docs[id] : undefined))
  const [missing, setMissing] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    openEdit(project.id, id)
      .then(found => !found && setMissing(id))
      .catch(error => {
        console.error('The edit could not be opened:', error)
        setMissing(id)
      })
  }, [id, project.id])

  if (!id) return <Start key={`${scene}-${from}-${to}`} project={project} scene={scene} only={only} />
  if (doc) return <Review key={id} project={project} doc={doc} />
  return (
    <Page title="Edit">
      {missing === id ? (
        <p className="text-ink-2">We couldn’t find this edit. <LinkButton size="sm" className="ml-3" href={`/projects/${project.id}/edit`}>All edits</LinkButton></p>
      ) : (
        <p role="status" className="text-ink-3">Opening</p>
      )}
    </Page>
  )
}
