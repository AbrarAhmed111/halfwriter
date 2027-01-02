'use client'

import { useGo } from '@/components/shell/useGo'
import { cn, locate } from '@/utils/text'
import type { Excerpt, Project } from '@/utils/types'

/** A scene reference that opens the manuscript at that passage. */
export function Source({
  project,
  scene,
  text,
  className,
}: {
  project: Project
  scene: string
  text?: string
  className?: string
}) {
  const go = useGo(project.id)
  const at = locate(project, scene)
  if (!at) return <span className="text-sm text-ink-3">Removed</span>
  return (
    <button
      type="button"
      title={`${at.chapter.title}, ${at.scene.title}`}
      onClick={() => go(scene, text)}
      className={cn(
        'tap tnum inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full bg-ink/[0.06] px-3 text-sm font-semibold text-ink-2 transition-colors hover:bg-ink/10 hover:text-ink',
        className,
      )}
    >
      Chapter {at.chapterNo}
    </button>
  )
}

export const Quoted = ({
  excerpt,
  className,
}: {
  excerpt: Excerpt
  className?: string
}) => (
  <p className={className}>
    {excerpt.before}
    <mark className="rounded-[4px] bg-draft-wash px-0.5 font-semibold text-inherit">
      {excerpt.mark}
    </mark>
    {excerpt.after}
  </p>
)
