'use client'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { ReactNode, useEffect, useRef } from 'react'
import { useStore as useReduxStore } from 'react-redux'
import { useWarm } from '@/components/shell/nav'
import { Palette } from '@/components/shell/palette'
import { Skeleton } from '@/components/shell/skeleton'
import { Unsaved } from '@/components/shell/unsaved'
import { Empty } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { anyConnected } from '@/store/aisSlice'
import { useStore } from '@/store/hooks'
import { keepStories, retrySync } from '@/store/keep'

const connectAi = () => import('@/components/settings/connect-ai').then(m => m.ConnectAi)
// Only writers without an AI ever see it.
const ConnectAi = dynamic(connectAi, { ssr: false })

/** Pages wait for the writer's stories, from this browser or their account, before drawing. */
export default function DeskLayout({ children }: { children: ReactNode }) {
  const store = useReduxStore()
  const ready = useStore(s => s.desk.ready)
  const offline = useStore(s => s.desk.offline)
  const failing = useStore(s => s.desk.failing)
  const connected = useStore(s => anyConnected(s.ais))
  const connecting = useStore(s => s.desk.connecting)
  // It stays once it was open, so closing gives the focus back.
  const asked = useRef(false)
  if (connecting) asked.current = true
  const inStory = usePathname().startsWith('/projects/')
  useWarm(['/projects', '/settings', '/import'])
  useEffect(() => keepStories(store as Parameters<typeof keepStories>[0]), [store])
  // Fetched ahead, so the window opens the moment it is asked for.
  useEffect(() => {
    if (ready && !connected) void connectAi()
  }, [ready, connected])
  if (!ready && failing)
    return (
      <main className="grid h-dvh place-items-center bg-desk">
        <Empty
          title="We can’t open your stories"
          action={
            <Button look="primary" onClick={retrySync}>
              Try again
            </Button>
          }
        >
          They’re still in this browser, but it won’t let us read them right now. Close and reopen
          the browser if trying again doesn’t help.
        </Empty>
      </main>
    )
  if (!ready && offline)
    return (
      <main className="grid h-dvh place-items-center bg-desk">
        <Empty
          title="We can’t reach your stories"
          action={
            <Button look="primary" onClick={retrySync}>
              Try again
            </Button>
          }
        >
          They’re safe in your account. Check your connection. We’ll keep trying too.
        </Empty>
      </main>
    )
  if (!ready) return <Skeleton story={inStory} />
  return (
    <>
      <Unsaved />
      {children}
      <Palette />
      {asked.current && <ConnectAi />}
    </>
  )
}
