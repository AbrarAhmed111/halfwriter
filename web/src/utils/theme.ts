'use client'

import { useSyncExternalStore } from 'react'
import { DARK } from './theme-script'
import type { Theme } from '@/store/deskSlice'

/** What a choice comes to on this device right now. */
export const lookOf = (theme: Theme): 'light' | 'dark' =>
  theme === 'auto' ? (window.matchMedia(DARK).matches ? 'dark' : 'light') : theme

/** Hears when the device turns light or dark. */
export function onDevice(hear: () => void) {
  const device = window.matchMedia(DARK)
  device.addEventListener('change', hear)
  return () => device.removeEventListener('change', hear)
}

/** The look on screen, following the device when the writer leaves it to that. */
export const useLook = (theme: Theme) =>
  useSyncExternalStore(onDevice, () => lookOf(theme), () => 'light' as const)

export const themes: { id: Theme; label: string }[] = [
  { id: 'auto', label: 'Same as my device' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]
