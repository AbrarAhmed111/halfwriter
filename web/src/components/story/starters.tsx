import { cn } from '@/utils/text'

/** Questions to begin with, or to go on with. A click asks them. */
export const Starters = ({ ideas, onPick, stacked, disabled, className }: {
  ideas: string[]
  onPick: (idea: string) => void
  /** One below the other, where there is little room. */
  stacked?: boolean
  disabled?: boolean
  className?: string
}) => (
  <div role="group" aria-label="Questions to ask" className={cn('flex gap-2', stacked ? 'flex-col items-start' : 'flex-wrap', className)}>
    {ideas.map(idea => (
      <button
        key={idea}
        type="button"
        disabled={disabled}
        onClick={() => onPick(idea)}
        className="rounded-lg bg-pencil-wash px-4 py-2.5 text-left font-medium text-pencil transition-colors hover:bg-pencil-line/60 disabled:cursor-not-allowed disabled:opacity-45"
      >
        {idea}
      </button>
    ))}
  </div>
)
