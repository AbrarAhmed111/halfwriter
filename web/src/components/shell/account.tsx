'use client'

import { useRef, useState } from 'react'
import {
  Camera,
  ChevronsUpDown,
  LibraryBig,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sun,
  Trash2,
  UserRound,
} from 'lucide-react'
import { Menu } from '@/components/ui/overlay'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { personOf } from '@/lib/auth'
import { useUser } from '@/lib/useUser'
import { desk } from '@/store/deskSlice'
import { useApp, usePrefs } from '@/store/hooks'
import { signOut } from '@/store/keep'
import { useLook } from '@/utils/theme'
import { useRouter } from './nav'

/** The writer's picture. Their initials show until it loads, and when it can't. */
function Face({ initials, picture }: { initials?: string; picture?: string }) {
  const [broken, setBroken] = useState<string>()
  return (
    <span className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-key text-xs font-bold text-key-ink">
      {initials || <UserRound className="h-4 w-4" />}
      {picture && picture !== broken && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={picture}
          alt=""
          // Google sometimes refuses pictures asked for from another site.
          referrerPolicy="no-referrer"
          onError={() => setBroken(picture)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </span>
  )
}

export function AccountMenu({ wide }: { wide?: boolean }) {
  const app = useApp()
  const router = useRouter()
  const dark = useLook(usePrefs().theme) === 'dark'
  const user = useUser()
  const person = user && personOf(user)
  // Blank until we know, so a signed-in name never flashes as signed out.
  const name = person ? person.name : user === null ? 'Not signed in' : ''
  const input = useRef<HTMLInputElement>(null)
  /** The picture just chosen, shown while it is on its way to the account. */
  const [chosen, setChosen] = useState<{ user: string; url: string }>()
  const picture =
    (chosen && chosen.user === user?.id && chosen.url) || person?.picture

  const change = async (file?: File) => {
    if (!file || !user) return
    const url = URL.createObjectURL(file)
    setChosen({ user: user.id, url })
    try {
      const { savePhoto } = await import('@/lib/photo')
      await savePhoto(file)
      notifyDone('That’s your new picture')
    } catch (error) {
      console.error('The picture was not saved:', error)
      setChosen(now => (now?.url === url ? undefined : now))
      notifyOops('We couldn’t use that picture. Try a JPG or PNG.')
    }
  }
  const remove = async () => {
    try {
      const { removePhoto } = await import('@/lib/photo')
      await removePhoto()
      setChosen(undefined)
      notifyDone('Picture removed')
    } catch (error) {
      console.error('The picture was not removed:', error)
      notifyOops('We couldn’t remove your picture. Try again.')
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label="Your picture"
        className="sr-only"
        tabIndex={-1}
        onChange={e => {
          void change(e.target.files?.[0])
          e.target.value = ''
        }}
      />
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
          ...(person
            ? [
                {
                  label: person.picture ? 'Change picture' : 'Add a picture',
                  icon: <Camera />,
                  onSelect: () => input.current?.click(),
                },
              ]
            : []),
          ...(person?.added
            ? [
                {
                  label: 'Remove picture',
                  icon: <Trash2 />,
                  onSelect: () => void remove(),
                },
              ]
            : []),
          'divider',
          person
            ? {
                label: 'Sign out',
                icon: <LogOut />,
                onSelect: async () => {
                  const sent = await signOut()
                  if (sent === 'stuck')
                    return notifyOops(
                      'We couldn’t save your last changes anywhere, so you’re still signed in.',
                    )
                  router.push('/signin')
                  if (!sent)
                    notifyOops(
                      'Your last changes are only here. Sign in here again to save them.',
                    )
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
              <Face initials={person?.initials} picture={picture} />
              <span className="min-w-0 flex-1 truncate font-semibold">
                {name}
              </span>
              <ChevronsUpDown className="mr-1 h-4 w-4 text-ink-3" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Account menu"
              className="tap grid rounded-full transition-opacity hover:opacity-85"
            >
              <Face initials={person?.initials} picture={picture} />
            </button>
          )
        }
      />
    </>
  )
}
