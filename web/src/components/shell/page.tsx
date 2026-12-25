import type { ReactNode } from 'react'
import { cn } from '@/utils/text'
import { SidebarButton } from './sidebar'

/** Scrolling page inside a story: a heading, what can be done here, content. */
export const Page = ({
  title,
  lead,
  actions,
  tabs,
  children,
  className,
}: {
  title: string
  lead?: ReactNode
  actions?: ReactNode
  tabs?: ReactNode
  children: ReactNode
  className?: string
}) => (
  <main className="h-full overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
    <div
      className={cn(
        'mx-auto max-w-5xl px-5 pb-28 pt-4 sm:px-10 sm:pt-8 lg:pt-10',
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="max-w-xl">
          <div className="flex items-center gap-1 max-lg:-ml-2">
            <SidebarButton className="lg:absolute lg:left-3 lg:top-3" />
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {title}
            </h1>
          </div>
          {lead && <p className="mt-2 text-md text-ink-2">{lead}</p>}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </header>
      {tabs}
      <div className="mt-8">{children}</div>
    </div>
  </main>
)
