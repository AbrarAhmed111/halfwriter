import { cn } from '@/utils/text'

/** An H made by two hands: the author's half in ink, the co-writer's a blue pen nib. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={cn('h-6 w-6', className)}>
    <rect x="3" y="3" width="6.5" height="18" rx="3.25" className="fill-ink" />
    <path
      d="M14.5 6.25a3.25 3.25 0 0 1 6.5 0v8.25c0 3.1-1.3 5.5-2.9 7.7v-4.6a1.25 1.25 0 1 0-.7 0v4.6c-1.6-2.2-2.9-4.6-2.9-7.7z"
      className="fill-pencil"
    />
    <path d="M7 9.5h5v5H7z" className="fill-ink" />
    <path d="M12 9.5h3.5v5H12z" className="fill-pencil" />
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
