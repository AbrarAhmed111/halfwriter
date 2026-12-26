'use client'

import { useState } from 'react'
import { Door } from '@/components/shell/door'
import { useRouter } from '@/components/shell/nav'
import { Button } from '@/components/ui/button'
import { FIRST_LINE } from '@/utils/storage'

/** Type one sentence and it becomes the first line of a new story. The door opens as it grows. */
export function FirstLine() {
  const router = useRouter()
  const [length, setLength] = useState(0)
  return (
    <div className="relative isolate overflow-clip rounded-2xl bg-wall py-20 text-white sm:py-28">
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[16%] bg-black/[0.14]" />
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl max-lg:mx-auto">
          <h2 className="text-balance text-4xl font-bold tracking-[-0.03em] sm:text-[3.5rem] sm:leading-[1.05]">
            Every story starts with one sentence. What’s yours?
          </h2>
          <form
            className="mt-9 flex flex-col gap-3 sm:flex-row"
            onSubmit={e => {
              e.preventDefault()
              const line = String(new FormData(e.currentTarget).get('line')).trim()
              if (line) sessionStorage.setItem(FIRST_LINE, line)
              router.push('/projects')
            }}
          >
            <input
              name="line"
              aria-label="Your first sentence"
              autoComplete="off"
              placeholder="It was raining when she came home."
              onChange={e => setLength(e.target.value.trim().length)}
              className="h-14 w-full min-w-0 shrink-0 rounded-full bg-paper px-6 text-md text-ink placeholder:text-ink-3 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/40 sm:flex-1 sm:text-lg"
            />
            <Button type="submit" look="primary" className="h-14 px-7 text-md">
              Start my story
            </Button>
          </form>
        </div>
      </div>
      <Door
        open={Math.min(112, 36 + length * 2.2)}
        className="!absolute bottom-[12%] right-[max(5rem,calc(50%-34rem))] -z-10 text-[0.85rem] max-lg:hidden"
      />
    </div>
  )
}
