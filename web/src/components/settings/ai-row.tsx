'use client'

import { Plus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { AiMark } from '@/components/ui/ai-mark'
import { Button } from '@/components/ui/button'
import { Tick } from '@/components/ui/done'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { ais } from '@/store/aisSlice'
import { desk } from '@/store/deskSlice'
import { useApp, useStore } from '@/store/hooks'
import { keys as account } from '@/store/keys'
import store from '@/store/store'
import {
  cantAdd,
  endOf,
  isConnected,
  keyState,
  modelsOf,
  restLabel,
  usableOf,
  type AiAccess,
  type AiId,
  type AiInfo,
  type ApiKey,
  type KeyState,
} from '@/utils/ais'
import { cn } from '@/utils/text'

const states: Record<KeyState, { label: string; tone: string }> = {
  new: { label: 'Not used yet', tone: 'text-ink-3' },
  ok: { label: 'Working', tone: 'text-good' },
  empty: { label: 'Out of balance', tone: 'text-draft' },
  daily: { label: 'Daily limit reached', tone: 'text-draft' },
  resting: { label: 'Resting for a minute', tone: 'text-draft' },
  missing: { label: 'Model not found', tone: 'text-draft' },
  wrong: { label: 'Wrong key', tone: 'text-proof' },
}

const works = (state: KeyState) => state === 'ok' || state === 'new'

/** The time, renewed when the next key has rested enough to be used again. */
function useNow(access?: AiAccess) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const ends = (access?.keys ?? [])
      .flatMap(k => Object.values(k.rests).map(r => r.until ?? 0))
      .filter(end => end > Date.now())
    if (!ends.length) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(...ends) - Date.now() + 50)
    return () => clearTimeout(timer)
  }, [access, now])
  return now
}

/** The first AI to be connected gets the jobs. Later ones wait for their turn in the list. */
function giveJobs(id: AiId) {
  const { ais: mine, desk: now } = store.getState()
  if (usableOf(mine, [], now.prefs.localOnly).some(a => a.id !== id)) return
  const models = Object.fromEntries(
    Object.entries(now.prefs.models).map(([job, ai]) => [
      job,
      isConnected(ai as AiId, mine[ai as AiId]) ? ai : id,
    ]),
  ) as typeof now.prefs.models
  store.dispatch(desk.prefsSet({ models }))
}

/** Hides the key and offers Undo at once. The account hears about it meanwhile. */
export function removeKey(ai: AiId, key: ApiKey, index: number, text: string) {
  let undone = false
  const isStill = account.stay()
  notify(text, async () => {
    // Whoever is here now must not get this writer's key.
    if (!isStill()) return
    undone = true
    if (!(await account.putBack(ai, key, index)))
      notifyOops('We couldn’t put that key back. Add it again.')
  })
  void account.remove(ai, key.id).then(ok => {
    // The key isn't back when someone else is signed in by now, and it's no news to them.
    const isBack = store.getState().ais[ai]?.keys.some(k => k.id === key.id)
    if (!ok && !undone && isBack) notifyOops('We couldn’t remove that key. Try again.')
  })
}

interface NewKey {
  secret: string
  /** The form for one more key is open. */
  open: boolean
  /** What the button says while the key is being added. */
  busy?: 'Connecting' | 'Adding'
}

const noKey: NewKey = { secret: '', open: false }

/** Closing a row clears what was typed. Opening it doesn't, as a key may have failed meanwhile. */
export const afterToggle = (wasOpen: boolean, newKey: NewKey) =>
  wasOpen && !newKey.busy ? noKey : newKey

const notAdded = {
  taken: 'You already added that key',
  refused: 'That key has a character that can’t be used.',
  failed: 'We couldn’t save your key. Try again.',
}

/** A key that wasn't added stays in its field. */
export const afterAdd = (result: Awaited<ReturnType<typeof account.add>>, secret: string) =>
  result === 'added' || result === 'left' ? noKey : { secret, open: true }

export function AiRow({
  ai,
  blocked,
  inUse,
  onUse,
  grip,
}: {
  ai: AiInfo
  /** The writer keeps their writing away from online AIs. */
  blocked: boolean
  inUse: boolean
  onUse: () => void
  /** Moves the row. */
  grip?: ReactNode
}) {
  const access = useStore(s => s.ais[ai.id])
  const [open, setOpen] = useState(false)
  // Kept here, so closing the row doesn't lose a key on its way or let it be sent twice.
  const [newKey, setNewKey] = useState(noKey)
  const now = useNow(access)
  const connected = isConnected(ai.id, access)
  const keys = access?.keys ?? []
  const stuck = keys.length > 0 && !keys.some(k => works(keyState(k, now)))
  return (
    <div className={cn('rounded-lg px-3', open && !blocked && 'bg-desk-soft')}>
      <div className="flex min-h-[4rem] items-center gap-3 py-2">
        {grip}
        <span aria-hidden className={cn('grid w-8 place-items-center', blocked && 'opacity-40')}>
          <AiMark made={{ provider: ai.id }} className="[&_img]:h-6 [&_img]:w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-md font-semibold', blocked && 'text-ink-3')}>
            {ai.name}
          </span>
          <span className="block text-sm text-ink-3">
            {ai.by}
            {keys.length > 1 && `, ${keys.length} keys`}
            {stuck && !blocked && (
              <span className="block font-medium text-draft">No key works right now</span>
            )}
          </span>
        </span>
        {connected && !blocked && inUse && (
          <span className="pop-in flex items-center gap-1.5 rounded-full bg-good-wash px-3 py-1 text-sm font-semibold text-good">
            <Tick className="h-3.5 w-3.5" /> In use
          </span>
        )}
        {connected && !blocked && !inUse && (
          <Button size="sm" onClick={onUse}>
            Use this
          </Button>
        )}
        {blocked ? (
          <span className="text-sm text-ink-3">Off</span>
        ) : (
          <Button
            size="sm"
            look={connected ? 'quiet' : 'outline'}
            aria-expanded={open}
            aria-label={`${open ? 'Close' : connected ? 'Change' : 'Connect'} ${ai.name}`}
            onClick={() => {
              setOpen(!open)
              setNewKey(afterToggle(open, newKey))
            }}
          >
            {open ? 'Close' : connected ? 'Change' : 'Connect'}
          </Button>
        )}
      </div>
      {open && !blocked && (
        <div className="pop-in pb-4">
          {ai.start ? (
            <LocalAi ai={ai} access={access} onDone={() => setOpen(false)} />
          ) : (
            <Keys ai={ai} access={access} now={now} newKey={newKey} setNewKey={setNewKey} />
          )}
        </div>
      )}
    </div>
  )
}

function Keys({
  ai,
  access,
  now,
  newKey,
  setNewKey,
}: {
  ai: AiInfo
  access?: AiAccess
  now: number
  newKey: NewKey
  setNewKey: (next: NewKey) => void
}) {
  const app = useApp()
  const keys = access?.keys ?? []
  const { secret, busy } = newKey
  const [problem, setProblem] = useState('')

  const add = async () => {
    if (busy) return
    const wrong = cantAdd(access, secret)
    setProblem(wrong ?? '')
    if (wrong) return
    const first = !keys.length
    setNewKey({ secret, open: true, busy: first ? 'Connecting' : 'Adding' })
    const result = await account.add(ai.id, secret)
    // Drawn before the next frame. Signed out this takes no time, and the button mustn't blink.
    flushSync(() => setNewKey(afterAdd(result, secret)))
    if (result === 'left') return
    if (result !== 'added') {
      return setProblem(notAdded[result])
    }
    giveJobs(ai.id)
    notifyDone(first ? `${ai.name} is connected` : 'Key added')
  }

  return (
    <>
      {keys.length > 0 && (
        <ol className="mb-4 divide-y divide-line">
          {keys.map((key, i) => {
            const state = keyState(key, now)
            const end = endOf(key)
            return (
              <li key={key.id} className="flex min-h-[3rem] flex-wrap items-center gap-x-3 py-1.5">
                <span className="tnum w-5 text-sm text-ink-3">{i + 1}</span>
                <span
                  className="w-20 font-medium"
                  aria-label={end ? `Key ending in ${end}` : 'Saved key'}
                >
                  ••••{end}
                </span>
                <span className={cn('flex-1 whitespace-nowrap text-sm font-medium', states[state].tone)}>
                  {restLabel(key, now) ?? states[state].label}
                </span>
                <span className="ml-auto flex">
                  {!works(state) && (
                    <Button
                      size="sm"
                      look="quiet"
                      aria-label={`Try key ${i + 1} again`}
                      onClick={() => app(ais.keyRetried({ ai: ai.id, key: key.id }))}
                    >
                      Try again
                    </Button>
                  )}
                  <Button
                    size="sm"
                    look="quiet"
                    aria-label={`Remove key ${i + 1}`}
                    onClick={() =>
                      removeKey(
                        ai.id,
                        key,
                        i,
                        keys.length > 1 ? 'Key removed' : `${ai.name} is disconnected`,
                      )
                    }
                  >
                    Remove
                  </Button>
                </span>
              </li>
            )
          })}
        </ol>
      )}
      {!keys.length && ai.keys && (
        <p className="mb-4 text-sm text-ink-2">
          A key lets HalfWriter use your account with {ai.account}.{' '}
          <a href={ai.keys} target="_blank" rel="noreferrer" className="font-semibold text-pencil hover:underline">
            Get one from {ai.account}
          </a>
          , copy it and paste it here. It opens in a new tab.
        </p>
      )}
      {!keys.length || newKey.open ? (
        <form
          onSubmit={e => {
            e.preventDefault()
            void add()
          }}
        >
          <Field
            label={
              keys.length
                ? 'Use a key from another account. Keys from the same account share one balance.'
                : 'Paste your key'
            }
          >
            <input
              className="field"
              type="password"
              autoComplete="off"
              autoFocus
              value={secret}
              maxLength={500}
              readOnly={Boolean(busy)}
              onChange={e => {
                setProblem('')
                setNewKey({ ...newKey, secret: e.target.value })
              }}
              placeholder="Your key"
            />
          </Field>
          {problem && (
            <p role="alert" className="mt-2 text-sm font-medium text-proof">
              {problem}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <Button type="submit" look="primary" busy={Boolean(busy)} disabled={!secret.trim()}>
              {busy ?? (keys.length ? 'Add key' : 'Connect')}
            </Button>
            {keys.length > 0 && (
              <Button look="quiet" disabled={Boolean(busy)} onClick={() => setNewKey(noKey)}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      ) : (
        <Button size="sm" onClick={() => setNewKey({ secret, open: true })}>
          <Plus className="h-4 w-4" />
          Add another key
        </Button>
      )}
      {keys.length > 0 && <Models ai={ai} access={access} />}
    </>
  )
}

function Models({ ai, access }: { ai: AiInfo; access?: AiAccess }) {
  const app = useApp()
  const now = modelsOf(ai.id, access)
  const field = (name: 'model' | 'backup', usual: string) => (
    <input
      key={now[name]}
      className="field"
      defaultValue={now[name]}
      placeholder={name === 'backup' ? 'None' : undefined}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      maxLength={200}
      onBlur={e => {
        const next = e.target.value.trim() || usual
        e.target.value = next
        if (next !== now[name]) app(ais.modelsSet({ ai: ai.id, ...now, [name]: next }))
      }}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
  return (
    <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
      <Field label="Model">{field('model', ai.model)}</Field>
      <Field label="Backup model">{field('backup', '')}</Field>
      <p className="-mt-1 text-sm text-ink-3 sm:col-span-2">
        If a key runs out, the next one takes over. When none works, your co-writer tries the backup
        model, then the next AI in your list.
      </p>
    </div>
  )
}

function LocalAi({
  ai,
  access,
  onDone,
}: {
  ai: AiInfo
  access?: AiAccess
  onDone: () => void
}) {
  const app = useApp()
  const connected = isConnected(ai.id, access)
  const [address, setAddress] = useState(access?.address || ai.start!)
  const [model, setModel] = useState(modelsOf(ai.id, access).model)
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        app(ais.addressSet({ ai: ai.id, address }))
        app(ais.modelsSet({ ai: ai.id, model, backup: '' }))
        giveJobs(ai.id)
        onDone()
        notifyDone(connected ? 'Saved' : `${ai.name} is connected`)
      }}
    >
      <p className="mb-4 text-ink-2">
        Open {ai.name} on your computer first. This works when HalfWriter runs on the same computer.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Address">
          <input
            className="field"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            value={address}
            onChange={e => setAddress(e.target.value)}
            placeholder={ai.start}
          />
        </Field>
        <Field label="Model">
          <input
            className="field"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={200}
            value={model}
            onChange={e => setModel(e.target.value)}
            placeholder="The name it shows in LM Studio"
          />
        </Field>
      </div>
      <div className="mt-4 flex gap-2">
        <Button type="submit" look="primary" disabled={!address.trim() || !(model.trim() || ai.model)}>
          {connected ? 'Save' : 'Connect'}
        </Button>
        {connected && (
          <Button
            look="danger"
            onClick={() => {
              app(ais.disconnected(ai.id))
              onDone()
              notify(`${ai.name} is disconnected`, () =>
                app(ais.restored({ ...store.getState().ais, [ai.id]: access })),
              )
            }}
          >
            Disconnect
          </Button>
        )}
      </div>
    </form>
  )
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-ink-2">{label}</span>
    {children}
  </label>
)
