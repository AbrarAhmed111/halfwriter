'use client'

import { useRouter } from '@/components/shell/nav'
import { Button } from '@/components/ui/button'
import { FIRST_LINE } from '@/utils/storage'

/** Type one sentence and it becomes the first line of a new story. */
export function FirstLine() {
  const router = useRouter()
  return (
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
        className="h-14 w-full min-w-0 shrink-0 rounded-full bg-paper px-6 text-md sm:text-lg sm:flex-1 text-ink placeholder:text-ink-3 focus:outline-none focus-visible:ring-4 focus-visible:ring-paper/40"
      />
      <Button type="submit" look="primary" className="h-14 px-7 text-md">
        Start my story
      </Button>
    </form>
  )
}
