'use client'

import { useRef, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Cover } from '@/components/story/cover'
import { genres } from '@/components/story/new-story'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { notifyDone } from '@/components/ui/toast'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { coverOf } from '@/utils/cover'
import type { Project } from '@/utils/types'

/** What a story is called, who wrote it, and how it looks on the shelf. */
export function StorySettings({ project, onClose }: { project: Project | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(project)} onClose={onClose} title="Story settings">
      {project && <SettingsForm key={project.id} project={project} onClose={onClose} />}
    </Dialog>
  )
}

function SettingsForm({ project, onClose }: { project: Project; onClose: () => void }) {
  const app = useApp()
  const router = useRouter()
  const [title, setTitle] = useState(project.title)
  const [author, setAuthor] = useState(project.author ?? '')
  const [genre, setGenre] = useState(project.genre)
  const [target, setTarget] = useState(String(project.target))
  const [art, setArt] = useState(project.art)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const take = async (file?: File) => {
    if (!file) return
    setProblem(false)
    setOpening(true)
    const next = await coverOf(file)
    setOpening(false)
    if (next) setArt(next)
    else setProblem(true)
  }

  const save = () => {
        onClose()
        const was = {
          title: project.title,
          author: project.author,
          genre: project.genre,
          target: project.target,
          art: project.art,
        }
        const change = {
          title: title.trim() || was.title,
          author: author.trim() || undefined,
          genre,
          target: Math.round(Number(target)) || was.target,
          art,
        }
        if ((Object.keys(was) as (keyof typeof was)[]).every(k => was[k] === change[k])) return
        app(library.projectEdited({ project: project.id, change }))
        notifyDone('Story settings saved', () =>
          app(library.projectEdited({ project: project.id, change: was })),
        )
  }

  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        save()
      }}
    >
      <div className="flex items-center gap-5">
        <Cover project={{ ...project, title: title.trim() || project.title, art }} className="w-24 shrink-0" />
        <div>
          <p className="font-medium">Cover</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" busy={opening} onClick={() => input.current?.click()}>
              {art ? 'Change picture' : 'Choose a picture'}
            </Button>
            {art && (
              <Button size="sm" look="quiet" disabled={opening} onClick={() => setArt(undefined)}>
                Remove
              </Button>
            )}
          </div>
          {problem && (
            <p role="alert" className="mt-2 text-sm text-proof">
              That picture can’t be opened. Try a JPG or PNG.
            </p>
          )}
          <input
            ref={input}
            type="file"
            accept="image/*"
            aria-label="Cover picture"
            className="sr-only"
            tabIndex={-1}
            onChange={e => {
              void take(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
      </div>

      <label className="mt-6 block font-medium">
        Name
        <input className="field mt-2 w-full" value={title} onChange={e => setTitle(e.target.value)} />
      </label>
      <label className="mt-4 block font-medium">
        Writer
        <input
          className="field mt-2 w-full"
          value={author}
          placeholder="Your name"
          onChange={e => setAuthor(e.target.value)}
        />
      </label>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block font-medium">
          Kind of story
          <select className="field mt-2 w-full" value={genre} onChange={e => setGenre(e.target.value)}>
            {/* One read from a file may have a kind of its own. */}
            {[...new Set([project.genre, ...genres])].map(g => (
              <option key={g} value={g}>
                {g || 'Not set'}
              </option>
            ))}
          </select>
        </label>
        <label className="block font-medium">
          Length in words
          <input
            type="number"
            min={1}
            step={1}
            required
            className="field tnum mt-2 w-full"
            value={target}
            onChange={e => setTarget(e.target.value)}
          />
        </label>
      </div>

      <div className="mt-6 border-t border-line pt-4">
        <p className="font-medium">What HalfWriter goes by</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[
            ['Style', 'voice'],
            ['Memory', 'memory'],
          ].map(([label, page]) => (
            <Button
              key={page}
              size="sm"
              disabled={opening}
              onClick={() => {
                // What was changed here is kept, as leaving would lose it.
                save()
                router.push(`/projects/${project.id}/${page}`)
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="mt-7 flex justify-end gap-2">
        <Button look="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button look="primary" type="submit" disabled={opening}>
          Save
        </Button>
      </div>
    </form>
  )
}
