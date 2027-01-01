import type { ReactNode } from 'react'
import { cn } from '@/utils/text'

/** What a page looks like once there is something on it. Only a picture: nothing in it can be used. */
export const Example = ({ children, className }: { children: ReactNode; className?: string }) => (
  <figure className={cn('mx-auto max-w-lg px-5 pb-16', className)}>
    <figcaption className="mb-3 text-center text-ink-2">What you’ll see here</figcaption>
    <div aria-hidden className="select-none">
      {children}
    </div>
  </figure>
)

/** Two versions of a page, and what changed between them. */
export const VersionsExample = () => (
  <div className="overflow-hidden rounded-xl border border-line text-left">
    <div className="divide-y divide-line bg-desk-soft px-5">
      {[
        ['4:12 PM', 'Wrote 240 words'],
        ['3:48 PM', 'Kept the co-writer’s lines'],
      ].map(([at, label], i) => (
        <p key={at} className="flex gap-4 py-2.5">
          <span className="tnum w-16 shrink-0 text-ink-2">{at}</span>
          <span className={cn('font-medium', i === 1 && 'text-pencil')}>{label}</span>
        </p>
      ))}
    </div>
    <p className="px-5 py-4 font-serif text-lg">
      The harbour was <del className="text-ink-3">quiet</del>{' '}
      <ins className="underline decoration-key decoration-2 underline-offset-4">
        quiet, the way a room is after an argument
      </ins>
      .
    </p>
  </div>
)

/** Two passages that can't both be true. */
export const ClashExample = () => (
  <div className="grid gap-3 text-left sm:grid-cols-2">
    {[
      ['Chapter 3', 'She had ', 'never seen the sea', ', and said so.'],
      ['Chapter 17', 'She had ', 'learned to swim off this harbour wall', '.'],
    ].map(([where, before, mark, after]) => (
      <div key={where} className="rounded-xl border border-line p-4">
        <p className="tnum font-semibold text-ink-2">{where}</p>
        <p className="mt-1.5 font-serif text-lg">
          {before}
          <mark className="rounded-[4px] bg-draft-wash px-0.5 text-inherit">{mark}</mark>
          {after}
        </p>
      </div>
    ))}
  </div>
)

/** A first page with the next line on offer. */
export const PageExample = () => (
  <div className="rounded-xl border border-line bg-paper p-5 text-left shadow-sheet sm:p-6">
    <p className="text-lg font-bold tracking-tight">Chapter one</p>
    <p className="mt-2.5 font-serif text-lg">
      It was raining when she came home.{' '}
      <span className="text-pencil">The key was still under the third stone, where nobody had thought to look.</span>
    </p>
    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4 font-semibold">
      <span className="inline-block h-[18px] w-[3px] rounded-full bg-pencil" />
      <span className="mr-auto pl-1">Keep these lines?</span>
      <span className="rounded-full bg-pencil px-3.5 py-1.5 text-sm text-pencil-ink">Keep it</span>
      <span className="px-2 py-1.5 text-sm text-ink-2">Try another</span>
    </div>
  </div>
)
