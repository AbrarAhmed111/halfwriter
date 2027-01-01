'use client'

import type { ComponentProps } from 'react'
import { Button } from '@/components/ui/button'
import { askForAi } from './connect'

/** Connects an AI without leaving the page, for the places that can't go on without one. */
export const ConnectButton = ({
  then,
  children = 'Connect an AI',
  ...rest
}: Omit<ComponentProps<typeof Button>, 'onClick'> & {
  /** What to do once there is one. */
  then?: () => void
}) => (
  <Button look="primary" {...rest} onClick={() => askForAi(then)}>
    {children}
  </Button>
)
