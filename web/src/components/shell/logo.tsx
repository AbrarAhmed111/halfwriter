import { cn } from '@/utils/text'

/** An H made by two hands: the author's half a standing book, the co-writer's a blue pen. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={cn('h-6 w-6', className)}>
    <path
      d="M1.8 4.5 5 2.8v18.6l-3.2-1.9zM8.8 2.8H10v6.7h2v5h-2v6.9H8.8z"
      className="fill-ink"
    />
    <path d="M5 3.6q1.9.9 3.8 0v17.1H5z" className="fill-ink" opacity=".22" />
    <g className="fill-pencil">
      <path d="M6.4 5.3h1.1v2.6H6.4z" />
      <path d="M12 9.5h4v5h-4z" />
      <path
        d="M-1.15-19.1a1.15 1.15 0 0 1 2.3 0v.4h-2.3zM-1.8-18.1h3.5v.8h1.5c.7 0 1.1.5 1.1 1.1 0 2.7-.4 5.2-1.2 7.6-.3.9-1.5.6-1.3-.3.5-2.3.8-4.7.8-7.1h-.9c.1 4-.1 7.6-.6 11.4h-2.4c-.8-4.5-1-9-.5-13.5zM-1.2-4h2.3L.35-.3a.4.4 0 0 1-.7 0z"
        transform="translate(16.7 22.1)"
      />
    </g>
  </svg>
)

export const Logo = ({ className }: { className?: string }) => (
  <span
    className={cn(
      'inline-flex items-center gap-2 text-lg font-bold tracking-tight',
      className,
    )}
  >
    <Mark className="h-6 w-6" />
    HalfWriter
  </span>
)
