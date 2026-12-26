import { cn } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Covers for stories without art of their own. The samples are drawn from an object in the book. */
const plains = ['#2b5cff', '#ff7a59', '#0f9d7a', '#f2b705', '#e0527d', '#1f2937']

export function Cover({
  project,
  className,
}: {
  project: Pick<Project, 'id' | 'title' | 'cover' | 'art'>
  className?: string
}) {
  const { cover, id, title, art } = project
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
      {cover === 'crown' && (
        <>
          <rect width="200" height="300" fill="#16275c" />
          <g transform="translate(100 168)">
            {Array.from({ length: 40 }, (_, i) => {
              const tall =
                i % 5 === 0 ? 40 : i % 5 === 1 || i % 5 === 4 ? 26 : 18
              return (
                <path
                  key={i}
                  d={`M-1.6 -44 L0 ${-44 - tall} L1.6 -44 Z`}
                  fill="#cdd9ff"
                  opacity={0.35 + ((i * 7) % 10) / 15}
                  transform={`rotate(${i * 9})`}
                />
              )
            })}
            <circle r="42" fill="none" stroke="#cdd9ff" strokeWidth="1.5" />
          </g>
          {text('#ffffff', 18, 42)}
        </>
      )}
      {cover === 'city' && (
        <>
          <rect width="200" height="300" fill="#d9a441" />
          {Array.from({ length: 9 }, (_, i) => (
            <rect
              key={i}
              x={18 + i * 9}
              y={86 + i * 13}
              width={164 - i * 18}
              height={214 - i * 13}
              fill={i % 2 ? '#d9a441' : '#26304a'}
            />
          ))}
          <rect x="96" y="212" width="8" height="12" fill="#f7e7b9" />
          {text('#26304a', 18, 42)}
        </>
      )}
      {cover === 'thriller' && (
        <>
          <rect width="200" height="300" fill="#7c2a2d" />
          <path d="M118 96h52v190l-26 14-26-14z" fill="#f0d9c8" />
          <circle cx="144" cy="116" r="7" fill="#7c2a2d" />
          <text
            x="144"
            y="216"
            textAnchor="middle"
            fontSize="40"
            fontWeight="700"
            fill="#7c2a2d"
            style={{ fontFamily: 'var(--font-ui)' }}
          >
            14
          </text>
          {text('#f0d9c8', 18, 42)}
        </>
      )}
      {cover === 'plain' && (
        <>
          <rect width="200" height="300" fill={plain} />
          <circle cx="164" cy="262" r="86" fill="#fff" opacity="0.14" />
          <circle cx="164" cy="262" r="50" fill="#fff" opacity="0.16" />
          {text(plain === '#f2b705' ? '#1f2937' : '#ffffff', 18, 42)}
        </>
      )}
    </svg>
  )
}
