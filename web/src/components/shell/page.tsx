import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '@/utils/text'
import { SidebarButton } from './sidebar'

/** Scrolling page inside a story: a heading, what can be done here, content. */
export const Page = ({
  title,
  back,
  lead,
  actions,
  tabs,
  dock,
  children,
  className,
}: {
  title: string
  /** The page this one was opened from. */
  back?: { href: string; label: string }
  /** Stands under the tabs when there are any, so they keep their place from one to the next. */
  lead?: ReactNode
  actions?: ReactNode
  tabs?: ReactNode
  /** Stays at the bottom of the page, however much or little is above it. */
  dock?: ReactNode
  children: ReactNode
  className?: string
}) => (
  <main className="h-full overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
    <div
      className={cn(
        'mx-auto max-w-5xl px-5 pt-4 sm:px-10 sm:pt-8 lg:pt-10',
        dock ? 'flex min-h-full flex-col' : 'pb-28',
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="max-w-xl">
          {back && (
            <Link
              href={back.href}
              className="-ml-3 mb-2 flex h-9 w-fit items-center gap-2 rounded-full px-3 font-semibold text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink coarse:h-10"
            >
              <ArrowLeft aria-hidden className="h-[18px] w-[18px]" /> {back.label}
            </Link>
          )}
          <div className="flex items-center gap-1 max-lg:-ml-2">
            <SidebarButton className="lg:absolute lg:left-3 lg:top-3" />
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {title}
            </h1>
          </div>
          {lead && !tabs && <p className="mt-2 text-md text-ink-2">{lead}</p>}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </header>
      {tabs}
      {tabs && lead && <p className="mt-5 max-w-xl text-md text-ink-2">{lead}</p>}
      <div className={cn('mt-8', dock && 'min-w-0 flex-1 pb-8')}>{children}</div>
      {dock && (
        // Wider than the words, so nothing shows beside it as they pass under.
        <div className="sticky bottom-0 z-10 -mx-2 bg-paper px-2 pb-4">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-full h-6 bg-gradient-to-t from-paper to-transparent" />
          {dock}
        </div>
      )}
    </div>
  </main>
)
