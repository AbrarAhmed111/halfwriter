import { cn } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Covers for stories without art of their own. */
const plains = ['#2b5cff', '#ff7a59', '#0f9d7a', '#f2b705', '#e0527d', '#1f2937']

export function Cover({
  project,
  className,
}: {
  project: Pick<Project, 'id' | 'title' | 'art'>
  className?: string
}) {
  const { id, title, art } = project
  if (art)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- it is already small, and kept in the story
      <img
        src={art}
        alt={`Cover of ${title}`}
        className={cn('block aspect-[2/3] rounded-lg object-cover', className)}
      />
    )
  const words = title.split(' ')
  const plain = plains[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % plains.length]
  const lines =
    words.length > 2
      ? [words.slice(0, -1).join(' '), words[words.length - 1]]
      : words
  const text = (
    fill: string,
    x: number,
    y: number,
    anchor: 'start' | 'middle' = 'start',
  ) => (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      style={{
        fontFamily: 'var(--font-ui)',
        fontSize: 24,
        fontWeight: 700,
        letterSpacing: '-0.02em',
      }}
      fill={fill}
    >
      {lines.map((l, i) => (
        <tspan key={i} x={x} dy={i ? 27 : 0}>
          {l.length > 14 ? `${l.slice(0, 13)}…` : l}
        </tspan>
      ))}
    </text>
  )
  return (
    <svg
      viewBox="0 0 200 300"
      role="img"
      aria-label={`Cover of ${title}`}
      className={cn('block rounded-lg', className)}
    >
      <rect width="200" height="300" fill={plain} />
      <circle cx="164" cy="262" r="86" fill="#fff" opacity="0.14" />
      <circle cx="164" cy="262" r="50" fill="#fff" opacity="0.16" />
      {text(plain === '#f2b705' ? '#1f2937' : '#ffffff', 18, 42)}
    </svg>
  )
}
