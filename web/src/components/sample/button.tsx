'use client'

import { useParams } from 'next/navigation'
import type { ComponentProps, ReactNode } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Button } from '@/components/ui/button'
import { notifyOops } from '@/components/ui/toast'
import { openSample } from '@/sample/open'
import { SAMPLE } from '@/utils/storage'

/** Shows a page of the sample story, where the writer's own would still be empty. Inside the sample it isn't there. */
export function SampleButton({
  page,
  children = 'See it in a sample story',
  ...rest
}: Omit<ComponentProps<typeof Button>, 'onClick'> & { page?: string; children?: ReactNode }) {
  const router = useRouter()
  const { id } = useParams<{ id?: string }>()
  if (id === SAMPLE) return null
  const open = () =>
    void openSample(page).then(
      path => router.push(path),
      error => {
        console.error('The sample story could not be opened:', error)
        notifyOops('We couldn’t open the sample story. Try again')
      },
    )
  return (
    <Button {...rest} onClick={open}>
      {children}
    </Button>
  )
}
