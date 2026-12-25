'use client'

import {
  ChevronsUpDown,
  LibraryBig,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sun,
  UserRound,
} from 'lucide-react'
import { Menu } from '@/components/ui/overlay'
import { notifyOops } from '@/components/ui/toast'
import { personOf } from '@/lib/auth'
import { useUser } from '@/lib/useUser'
import { desk } from '@/store/deskSlice'
import { useApp, usePrefs } from '@/store/hooks'
import { signOut } from '@/store/keep'
import { useRouter } from './nav'

const Face = ({ initials }: { initials?: string }) => (
  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-key text-xs font-bold text-key-ink">
    {initials || <UserRound className="h-4 w-4" />}
  </span>
)

export function AccountMenu({ wide }: { wide?: boolean }) {
  const app = useApp()
  const router = useRouter()
  const dark = usePrefs().theme === 'dark'
  const user = useUser()
  const person = user && personOf(user)
  // Blank until we know, so a signed-in name never flashes as signed out.
  const name = person ? person.name : user === null ? 'Not signed in' : ''
  return (
    <Menu
      label="Account"
      align={wide ? 'start' : 'end'}
      header={
        <div className="max-w-72 px-4 pb-1 pt-3.5">
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-sm text-ink-3">
            {person ? person.email : 'Your stories stay in this browser.'}
          </p>
        </div>
      }
      items={[
        {
          label: 'All stories',
          icon: <LibraryBig />,
          onSelect: () => router.push('/projects'),
        },
        {
          label: 'Settings',
          icon: <Settings />,
          onSelect: () => router.push('/settings'),
        },
        {
          label: dark ? 'Light mode' : 'Dark mode',
          icon: dark ? <Sun /> : <Moon />,
          onSelect: () =>
            app(desk.prefsSet({ theme: dark ? 'light' : 'dark' })),
        },
        'divider',
        person
          ? {
              label: 'Sign out',
              icon: <LogOut />,
              onSelect: async () => {
                const sent = await signOut()
                router.push('/signin')
                if (!sent)
                  notifyOops('Your last changes are only here. Sign in here again to save them.')
              },
            }
          : {
              label: 'Sign in',
              icon: <LogIn />,
              onSelect: () => router.push('/signin'),
            },
      ]}
      trigger={
        wide ? (
          <button
            type="button"
            className="flex w-full items-center gap-2.5 rounded p-1.5 text-left transition-colors hover:bg-ink/[0.05]"
          >
            <Face initials={person?.initials} />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {name}
            </span>
            <ChevronsUpDown className="mr-1 h-4 w-4 text-ink-3" />
          </button>
        ) : (
          <button
            type="button"
            aria-label="Account menu"
            className="grid rounded-full transition-opacity hover:opacity-85"
          >
            <Face initials={person?.initials} />
          </button>
        )
      }
    />
  )
}
