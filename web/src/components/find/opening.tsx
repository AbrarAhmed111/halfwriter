'use client'

import { useEffect, useRef } from 'react'
import { SidePanel } from '@/components/write/side-panel'
import { desk } from '@/store/deskSlice'
import { useApp } from '@/store/hooks'

/** The empty panel, there from the first moment. It takes the focus, so quick typing can’t land on the page. */
export function Opening() {
  const app = useApp()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  return (
    <SidePanel title="Find and replace" onClose={() => app(desk.findSet(false))}>
      <div ref={box} tabIndex={-1} className="h-full outline-none" />
    </SidePanel>
  )
}
