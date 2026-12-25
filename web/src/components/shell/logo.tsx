import { cn } from '@/utils/text'

/** An H made by two hands: the author's half in ink, the co-writer's in blue. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={cn('h-6 w-6', className)}>
    <rect x="3" y="3" width="6.5" height="18" rx="3.25" className="fill-ink" />
    <rect
      x="14.5"
      y="3"
      width="6.5"
      height="18"
      rx="3.25"
      className="fill-pencil"
    />
    <path d="M7 9.5h5v5H7z" className="fill-ink" />
    <path d="M12 9.5h5v5h-5z" className="fill-pencil" />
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
