'use client'

import { Download } from 'lucide-react'
import { useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { notifyDone } from '@/components/ui/toast'
import type { Outcome } from '@/lib/deleteAccount'
import { useStore } from '@/store/hooks'
import { download, toBackup } from '@/utils/export'
import { num } from '@/utils/text'

const WORDS = 'delete my account'

const problems: Record<Exclude<Outcome, 'deleted'>, string> = {
  signIn: 'Sign in again, then delete your account.',
  off: 'Accounts can’t be deleted right now. Nothing was changed. Try again later.',
  busy: 'That was tried too often. Wait a few minutes, then try again.',
  failed: 'We couldn’t finish. Your account may still be there, so try again.',
}

/** Deleting the account: what goes, a last chance to take a copy, and words to type. */
export function DeleteAccount({ user }: { user: string }) {
  const router = useRouter()
  const projects = useStore(s => s.library.projects)
  const offline = useStore(s => s.desk.offline)
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const stories = Object.values(projects)
  const isSure = typed.trim().toLowerCase() === WORDS

  const close = () => {
    setOpen(false)
    if (busy) return
    setTyped('')
    setProblem('')
  }

  const go = async () => {
    if (!isSure || busy) return
    setBusy(true)
    setProblem('')
    const outcome = await import('@/lib/deleteAccount')
      .then(m => m.deleteAccount(user))
      .catch((): Outcome => 'failed')
    setBusy(false)
    if (outcome !== 'deleted') {
      setProblem(problems[outcome])
      // It may have been closed meanwhile, and this has to be seen.
      return setOpen(true)
    }
    router.push('/')
    notifyDone('Your account is deleted')
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="font-medium">Delete your account</p>
        <p className="text-sm text-ink-3">Removes your stories and everything else we keep for you.</p>
      </div>
      <Button look="danger" onClick={() => setOpen(true)}>
        Delete account
      </Button>

      <Dialog open={open} onClose={close} title="Delete your account?">
        <div className="space-y-4 text-md text-ink-2">
          <p>
            This deletes {stories.length > 1 ? `all ${num(stories.length)} of your stories` : 'your stories'} on every
            device, with their notes, memory, conversations and story bibles. Your saved AI keys, usage, picture and
            sign-in go too. You can’t undo it.
          </p>
          <p>
            In this browser, your copy of all that and any AI keys kept here are cleared. Stories you wrote here without
            signing in stay.
          </p>
          {stories.length > 0 && (
            <div className="rounded-lg bg-desk-soft p-4">
              <p>
                Take a copy first. It holds your stories and their notes, but not your conversations or the story bibles
                you brought in.
              </p>
              {offline && <p className="mt-2">We can’t reach your account, so changes from other devices may be missing.</p>}
              <Button
                size="sm"
                className="mt-3"
                onClick={() =>
                  stories.forEach(story => download(`${story.id}-full-copy.json`, toBackup(story), 'application/json'))
                }
              >
                <Download aria-hidden className="h-4 w-4" />
                {stories.length === 1 ? 'Download my story' : `Download my ${num(stories.length)} stories`}
              </Button>
            </div>
          )}
        </div>
        <form
          className="mt-5"
          onSubmit={e => {
            e.preventDefault()
            void go()
          }}
        >
          <label className="block">
            <span className="mb-1.5 block font-medium">
              Type <strong>{WORDS}</strong> to go on
            </span>
            <input
              className="field w-full"
              value={typed}
              onChange={e => setTyped(e.target.value)}
              disabled={busy}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          {problem && (
            <p role="alert" className="mt-3 text-sm text-proof">
              {problem}
            </p>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <Button look="quiet" onClick={close} disabled={busy}>
              Keep my account
            </Button>
            <Button look="danger" type="submit" busy={busy} disabled={!isSure}>
              Delete my account
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
