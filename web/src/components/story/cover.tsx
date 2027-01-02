import type { ReactNode } from 'react'
import { titleLines } from '@/utils/cover'
import { coverLook } from '@/utils/looks'
import { cn } from '@/utils/text'
import type { Project } from '@/utils/types'

interface Colours {
  ground: string
  /** Shapes that stay close to the ground. */
  shape: string
  /** The one thing that stands out. */
  light: string
  ink: string
}

const colours: Colours[] = [
  { ground: '#1c2a5e', shape: '#33478f', light: '#f3c969', ink: '#fff8e8' },
  { ground: '#cf4f34', shape: '#a93a26', light: '#f9c99d', ink: '#fff6ee' },
  { ground: '#16443a', shape: '#2b6b59', light: '#ecc77e', ink: '#f5f8ea' },
  { ground: '#eab94a', shape: '#d4962b', light: '#a63d1d', ink: '#33210c' },
  { ground: '#572046', shape: '#7e3765', light: '#f4a98f', ink: '#fef0ea' },
  { ground: '#ece3d3', shape: '#d0bfa2', light: '#b4432e', ink: '#2b2620' },
  { ground: '#12606a', shape: '#2c8189', light: '#ffd9a8', ink: '#f1fafa' },
  { ground: '#24262e', shape: '#40444f', light: '#e66f4f', ink: '#f6f2eb' },
]

/** Every drawing keeps to the lower part, so the title always has a calm ground behind it. */
const drawings: ((c: Colours) => ReactNode)[] = [
  // The moon over hills.
  c => (
    <>
      <circle cx="142" cy="204" r="25" fill={c.light} />
      <path d="M0 246C38 214 70 220 104 242S168 250 200 226V300H0Z" fill={c.shape} />
      <path d="M0 276C46 250 96 282 134 270S182 262 200 268V300H0Z" fill={c.ink} opacity="0.16" />
    </>
  ),
  // A low sun on water.
  c => (
    <>
      <path d="M58 232a42 42 0 0 1 84 0Z" fill={c.light} />
      <path d="M0 232H200V300H0Z" fill={c.shape} />
      {[0, 1, 2, 3].map(i => (
        <path key={i} d={`M${62 + i * 9} ${244 + i * 12}H${138 - i * 9}`} stroke={c.light} strokeWidth="3.5" strokeLinecap="round" opacity={0.85 - i * 0.18} />
      ))}
    </>
  ),
  // An open doorway.
  c => (
    <>
      <path d="M38 300V246a62 62 0 0 1 124 0V300Z" fill={c.shape} />
      <path d="M58 300V248a42 42 0 0 1 84 0V300Z" fill={c.ground} />
      <path d="M78 300V250a22 22 0 0 1 44 0V300Z" fill={c.light} />
    </>
  ),
  // Light from below the page.
  c => (
    <>
      {[-75, -50, -25, 0, 25, 50, 75].map(turn => (
        <path key={turn} d="M100 300L93 190H107Z" fill={c.shape} transform={`rotate(${turn} 100 300)`} />
      ))}
      <circle cx="100" cy="300" r="46" fill={c.light} />
    </>
  ),
  // Rings on still water.
  c => (
    <>
      {[104, 82, 60, 38].map(r => (
        <circle key={r} cx="146" cy="284" r={r} fill="none" stroke={c.shape} strokeWidth="7" />
      ))}
      <circle cx="146" cy="284" r="17" fill={c.light} />
    </>
  ),
  // One window still lit.
  c => (
    <>
      <path d="M18 300V214H70V192H130V226H182V300Z" fill={c.shape} />
      {[
        [30, 228], [48, 228], [30, 252], [48, 252], [82, 206], [106, 206], [82, 230], [82, 254], [106, 254], [144, 242], [160, 242], [144, 266], [160, 266],
      ].map(([x, y]) => (
        <rect key={`${x} ${y}`} x={x} y={y} width="10" height="14" rx="1.5" fill={c.ground} />
      ))}
      <rect x="106" y="230" width="10" height="14" rx="1.5" fill={c.light} />
    </>
  ),
]

/** A story's own art, or a cover drawn for it. A story keeps the same one for good. */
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
  const look = coverLook(id)
  const c = colours[look.colours]
  const { size, lines } = titleLines(title)
  return (
    <svg
      viewBox="0 0 200 300"
      role="img"
      aria-label={`Cover of ${title}`}
      className={cn('block rounded-lg', className)}
    >
      <rect width="200" height="300" fill={c.ground} />
      {drawings[look.style](c)}
      {/* The fold beside the spine. */}
      <rect x="6" width="1.5" height="300" fill="#000" opacity="0.16" />
      <rect x="7.5" width="1" height="300" fill="#fff" opacity="0.16" />
      <text
        x="20"
        y="42"
        fill={c.ink}
        style={{
          fontFamily: 'var(--font-story), Georgia, serif',
          // This face runs a little wider than the one the lines are measured for.
          fontSize: size * 0.95,
          fontWeight: 700,
          letterSpacing: '-0.015em',
        }}
      >
        {lines.map((l, i) => (
          <tspan key={i} x="20" dy={i ? size * 1.12 : 0}>
            {l}
          </tspan>
        ))}
      </text>
    </svg>
  )
}
