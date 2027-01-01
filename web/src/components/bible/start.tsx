'use client'

import { FileUp, LoaderCircle, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { removeImport, startImport } from '@/bible/run'
import { ACCEPT, CannotRead, clean, sectionsOf, textOf } from '@/bible/source'
import type { ImportLine } from '@/bible/types'
import { ConnectButton } from '@/components/settings/connect-button'
import { useRouter } from '@/components/shell/nav'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { anyConnected } from '@/store/aisSlice'
import { useStore } from '@/store/hooks'
import { ago, cn, countWords, num } from '@/utils/text'
import type { Project } from '@/utils/types'

const states: Record<ImportLine['status'], string> = {
  working: 'Not read to the end yet', review: 'Waiting for your answers', finished: 'Done',
}

/** Where a story bible comes in: as a file, or pasted. */
export function Start({ project, lines }: { project: Project; lines?: ImportLine[] }) {
  const router = useRouter()
  const connected = useStore(s => anyConnected(s.ais))
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [picked, setPicked] = useState<{ name: string; text: string; words: number; parts: number } | null>(null)
  const [pasted, setPasted] = useState('')
  const [removing, setRemoving] = useState<ImportLine | null>(null)

  const look = (name: string, text: string) => {
    if (!text) return setProblem('There’s no text in it. If it’s a scan or a picture, I can’t read that yet.')
    setProblem('')
    setPicked({ name, text, words: countWords(text), parts: sectionsOf(text).length })
  }
  const take = async (file?: File) => {
    if (!file) return
    setBusy(true)
    setProblem('')
    try {
      look(file.name, await textOf(file))
    } catch (error) {
      setProblem(error instanceof CannotRead ? error.message : 'I couldn’t open that file. Try pasting the text.')
    } finally {
      setBusy(false)
    }
  }
  const paste = () => {
    try {
      look('Pasted notes', clean(pasted))
    } catch (error) {
      setProblem((error as Error).message)
    }
  }

  return (
    <>
      {!connected && (
        <p className="mb-6 rounded-lg bg-draft-wash px-5 py-4">
          Reading a story bible takes an AI. <ConnectButton size="sm" className="ml-2" />
        </p>
      )}
      {picked ? (
        <section className="pop-in rounded-2xl bg-desk-soft p-6 sm:p-8">
          <h2 className="break-words text-xl font-bold tracking-tight">{picked.name}</h2>
          <p className="tnum mt-1 text-ink-2">
            {num(picked.words)} words in {num(picked.parts)} {picked.parts === 1 ? 'section' : 'sections'}
          </p>
          <p className="mt-4 max-w-[60ch]">
            Your co-writer reads it, compares it with what your story already knows, and shows you every change it
            suggests. Nothing in your story changes until you approve it.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button
              look="cowriter"
              size="lg"
              disabled={!connected}
              onClick={() => router.push(`/projects/${project.id}/import?doc=${startImport(project.id, picked.name, picked.text)}`)}
            >
              Read and compare
            </Button>
            <Button look="quiet" size="lg" onClick={() => setPicked(null)}>Pick something else</Button>
          </div>
        </section>
      ) : (
        <>
          <div
            onDragOver={e => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={e => {
              e.preventDefault()
              setOver(false)
              void take(e.dataTransfer.files[0])
            }}
            className={cn(
              'grid place-items-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors',
              over ? 'border-pencil bg-pencil-wash' : 'border-line-strong',
            )}
          >
            <span className="grid h-14 w-14 place-items-center rounded-full bg-pencil-wash text-pencil">
              {busy ? <LoaderCircle className="h-6 w-6 animate-spin" /> : <FileUp className="h-6 w-6" />}
            </span>
            <p className="mt-4 text-lg font-semibold">Drop your story bible here</p>
            <p className="mt-1 text-ink-2">A Word file (.docx) or a text file (.txt or .md)</p>
            <Button look="primary" className="mt-5" busy={busy} onClick={() => input.current?.click()}>Choose a file</Button>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              aria-label="Choose a story bible"
              className="hidden"
              onChange={e => {
                void take(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
          <label className="mt-8 block">
            <span className="text-md font-semibold">Or paste it</span>
            <textarea
              rows={10}
              className="field mt-2 text-md leading-relaxed"
              placeholder="Notes, a plan, character sheets. Any shape will do."
              value={pasted}
              onChange={e => setPasted(e.target.value)}
            />
          </label>
          <Button className="mt-3" disabled={!pasted.trim()} onClick={paste}>Use this text</Button>
        </>
      )}
      {problem && <p role="alert" className="mt-4 rounded-lg bg-proof-wash px-5 py-4 text-proof">{problem}</p>}

      {lines && lines.length > 0 && !picked && (
        <section className="mt-12">
          <h2 className="mb-2 text-lg font-bold tracking-tight">Brought in before</h2>
          <ul>
            {lines.map(l => (
              <li key={l.id} className="flex items-center gap-3 border-b border-line py-3">
                <Link href={`/projects/${project.id}/import?doc=${l.id}`} className="group min-w-0 flex-1">
                  <span className="block truncate text-md font-semibold group-hover:underline">{l.name}</span>
                  <span className="block text-sm text-ink-3">{states[l.status]}, {ago(l.at)}</span>
                </Link>
                <button
                  type="button"
                  aria-label={`Delete ${l.name}`}
                  onClick={() => setRemoving(l)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
                >
                  <Trash2 className="h-[18px] w-[18px]" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)} title="Delete this story bible?">
        <p className="text-ink-2">
          “{removing?.name}” and your answers to it are deleted for good. What you approved stays in your story.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button look="quiet" onClick={() => setRemoving(null)}>Cancel</Button>
          <Button
            look="danger"
            onClick={() => {
              void removeImport(project.id, removing!.id)
              setRemoving(null)
            }}
          >
            Delete
          </Button>
        </div>
      </Dialog>
    </>
  )
}
