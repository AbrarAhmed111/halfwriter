import { DeskBar } from './desk-bar'
import { Mark } from './logo'

const Bar = ({ className }: { className: string }) => (
  <div className={`animate-pulse rounded-full bg-ink/[0.06] ${className}`} />
)

/** The shape of the page, on screen while saved work is read from the browser. */
export const Skeleton = ({ story }: { story: boolean }) => (
  <div role="status">
    <span className="sr-only">Opening your stories</span>
    {story ? (
      <div aria-hidden className="flex h-dvh overflow-hidden bg-desk">
        <div className="w-[18rem] shrink-0 px-5 pt-5 max-lg:hidden">
          <div className="flex items-center gap-2">
            <Mark className="h-[22px] w-[22px]" />
            <Bar className="h-3.5 w-32" />
          </div>
          <div className="mt-9 space-y-6">
            <Bar className="h-3.5 w-24" />
            <Bar className="h-3.5 w-20" />
            <Bar className="h-3.5 w-24" />
          </div>
        </div>
        <div className="min-w-0 flex-1 lg:py-2 lg:pr-2">
          <div className="h-full bg-paper lg:rounded-xl lg:shadow-sheet" />
        </div>
      </div>
    ) : (
      <div className="min-h-dvh bg-desk">
        <DeskBar />
        <div aria-hidden className="mx-auto max-w-5xl px-5 pt-6 sm:px-8 sm:pt-10">
          <Bar className="h-9 w-72 max-w-full" />
          <div className="mt-8 h-72 animate-pulse rounded-2xl bg-paper shadow-sheet" />
        </div>
      </div>
    )}
  </div>
)
