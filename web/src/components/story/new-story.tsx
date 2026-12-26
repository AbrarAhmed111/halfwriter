'use client'

import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from '@/components/shell/nav'
import { useState } from 'react'
import { BookPick } from '@/components/story/connect'
import { Segmented } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import type { Follows } from '@/utils/types'

export const genres = [
  'Fantasy',
  'Romance',
  'Mystery',
  'Thriller',
  'Science fiction',
  'Horror',
  'Historical',
  'Children’s',
  'True story',
  'Something else',
]
const lengths = { short: 7_500, book: 80_000 }

/** Starts a story and opens its first page. */
export function useNewStory() {
  const app = useApp()
  const router = useRouter()
  const projects = useStore(s => s.library.projects)
  return (story: { title: string; genre: string; target: number; firstLine?: string; follows?: Follows }) => {
    const title = story.title.trim() || 'Untitled story'
    const slug =
      title
        .toLowerCase()
        .replace(/[^\p{L}\d]+/gu, '-')
        .replace(/^-|-$/g, '') || 'untitled'
    let id = slug
    for (let n = 2; projects[id]; n++) id = `${slug}-${n}`
    app(library.projectAdded({ id, title, genre: story.genre, target: story.target, follows: story.follows }))
    if (story.firstLine) {
      const text = story.firstLine
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
      app(library.sceneWritten({ project: id, scene: `${id}-c1s1`, html: `<p>${text}</p>` }))
    }
    router.push(`/projects/${id}/write`)
  }
}

/** Two easy questions, then straight to the page. */
export function NewStory({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useNewStory()
  const [genre, setGenre] = useState('')
  const [title, setTitle] = useState('')
  const books = Object.values(useStore(s => s.library.projects)).sort((a, b) => b.editedAt - a.editedAt)
  const [follows, setFollows] = useState<Follows>()
  const [length, setLength] = useState<keyof typeof lengths>('book')
  const close = () => {
    onClose()
    setGenre('')
    setTitle('')
    setFollows(undefined)
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={genre ? 'What’s it called?' : 'What kind of story is it?'}
    >
      {!genre ? (
        <>
          <div className="flex flex-wrap gap-2">
            {genres.map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setGenre(g)}
                className="h-11 rounded-full bg-ink/[0.05] px-5 text-md font-medium transition-[background-color,color,transform] duration-150 hover:bg-key hover:text-key-ink active:scale-[0.98]"
              >
                {g}
              </button>
            ))}
          </div>
          <p className="mt-7 text-ink-2">
            Already started somewhere else?{' '}
            <Link href="/import" className="font-semibold text-pencil hover:underline">
              Bring in your writing
            </Link>
          </p>
        </>
      ) : (
        <form
          onSubmit={e => {
            e.preventDefault()
            create({ title, genre, target: lengths[length], follows })
            close()
          }}
        >
          <input
            autoFocus
            aria-label="Name of your story"
            className="field h-14 text-lg font-semibold"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Untitled story"
          />
          <p className="mt-2 text-sm text-ink-3">No name yet? Leave it empty. You can change it any time.</p>
          <Segmented
            label="How long will it be?"
            className="mt-6"
            value={length}
            onChange={setLength}
            options={[
              { id: 'short', label: 'Short story' },
              { id: 'book', label: 'Whole book' },
            ]}
          />
          {books.length > 0 && (
            <div className="mt-6">
              <BookPick label="Does it continue one of your books?" books={books} value={follows} onChange={setFollows} />
            </div>
          )}
          <div className="mt-8 flex items-center justify-between">
            <Button look="quiet" onClick={() => setGenre('')} className="-ml-3">
              <ArrowLeft className="h-[18px] w-[18px]" /> Back
            </Button>
            <Button look="primary" size="lg" type="submit">
              Start writing
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
