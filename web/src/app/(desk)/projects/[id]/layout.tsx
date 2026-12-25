import type { ReactNode } from 'react'
import { StoryShell } from '@/components/shell/story-shell'

/**
 * Stories are only ever read in the browser, so these pages hold none and can be static.
 * That lets Next load them before they are clicked. An id it hasn’t seen is built once,
 * then kept.
 */
export const generateStaticParams = () => [{ id: 'the-ashen-crown' }]

export default function StoryLayout({ children }: { children: ReactNode }) {
  return <StoryShell>{children}</StoryShell>
}
