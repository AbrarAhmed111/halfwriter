'use client'

import { NoteLink } from '@/components/story/note-link'
import { Quoted, Source } from '@/components/story/source'
import { useIssue } from '@/components/story/useIssue'
import { Avatar } from '@/components/ui/avatar'
import { Button, LinkButton } from '@/components/ui/button'
import { Floating, type Anchor } from '@/components/ui/overlay'
import { firstName } from '@/utils/text'
import type { Entity, Issue, Project } from '@/utils/types'

export function EntityCard({
  project,
  entity,
  anchor,
  onEnter,
  onLeave,
}: {
  project: Project
  entity: Entity
  anchor: Anchor
  onEnter: () => void
  onLeave: () => void
}) {
  const lead = project.entities[0]
  const bond = lead?.relationships?.find(r => r.to === entity.id)
  const rows: [string, string | undefined][] = [
    ['Now', entity.now],
    ['Feeling', entity.mood],
    [lead ? firstName(lead.name) : '', bond && `${bond.verb} ${firstName(entity.name)}`],
  ]
  return (
    <Floating anchor={anchor} label={entity.name}>
      <div className="w-80 p-5" onPointerEnter={onEnter} onPointerLeave={onLeave}>
        <div className="flex items-center gap-3">
          <Avatar entity={entity} />
          <div className="min-w-0">
            <p className="text-md font-bold leading-tight">{entity.name}</p>
            <p className="text-sm text-ink-3">{entity.role}</p>
          </div>
        </div>
        <p className="mt-3 text-ink-2">{entity.summary}</p>
        <dl className="mt-3 space-y-1.5 text-sm">
          {rows
            .filter(([, value]) => value)
            .map(([name, value]) => (
              <div key={name} className="flex gap-3">
                <dt className="w-14 shrink-0 text-ink-3">{name}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
        </dl>
        <LinkButton
          href={`/projects/${project.id}/bible?entry=${entity.id}`}
          size="sm"
          className="mt-4"
        >
          See more
        </LinkButton>
      </div>
    </Floating>
  )
}

/** Opens on words that don’t match the rest of the story. */
export function ConflictCard({
  project,
  issue,
  here,
  anchor,
  onClose,
  onFix,
}: {
  project: Project
  issue: Issue
  here: string
  anchor: Anchor
  onClose: () => void
  onFix: () => void
}) {
  const settle = useIssue(project)
  const mine = issue.now.scene === here
  const other = mine ? issue.earlier : issue.now
  const act = (status: Parameters<typeof settle>[1]) => {
    onClose()
    settle(issue, status)
  }
  return (
    <Floating anchor={anchor} onClose={onClose} label={issue.title}>
      <div className="w-[25rem] max-w-[calc(100vw-1.5rem)] p-5">
        <p className="text-md font-bold">{issue.title}</p>
        <p className="mt-1 text-ink-2">{issue.why}</p>
        <div className="mt-4 rounded bg-desk-soft p-4">
          {mine && issue.note
            ? <NoteLink project={project} note={issue.note} className="mb-2" />
            : <Source project={project} scene={other.scene} text={other.mark} className="mb-2" />}
          <Quoted excerpt={other} />
        </div>
        {mine && (
          <p className="mt-4">
            <span className="block text-sm font-semibold text-ink-3">You could write</span>
            <span className="in-pencil mt-0.5 block font-medium">{issue.fix}</span>
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-1.5">
          {mine && (
            <Button size="sm" look="cowriter" onClick={onFix}>
              Change it to this
            </Button>
          )}
          <Button size="sm" onClick={() => act('intentional')}>
            It’s on purpose
          </Button>
          <Button size="sm" look="quiet" onClick={() => act('ignored')}>
            Ignore
          </Button>
        </div>
      </div>
    </Floating>
  )
}
