'use client'

import { ChevronDown, Download } from 'lucide-react'
import { useState } from 'react'
import { Page } from '@/components/shell/page'
import { Switch } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Swap, Tick, useFlash } from '@/components/ui/done'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { useProject } from '@/store/hooks'
import {
  download,
  manuscriptOf,
  storyBible,
  toBackup,
  toMarkdown,
  toText,
  type Format,
} from '@/utils/export'
import { chaptersOf, cn, num, projectWords, toParagraphs } from '@/utils/text'

const formats: { id: Format; name: string; use: string; button: string }[] = [
  { id: 'txt', name: 'Text file', use: 'Opens anywhere, even in Word', button: 'text file' },
  { id: 'docx', name: 'Word', use: 'For editors and agents', button: 'Word file' },
  { id: 'epub', name: 'E-book', use: 'For Kindle and other readers', button: 'e-book' },
  { id: 'md', name: 'Markdown', use: 'For other writing apps', button: 'Markdown' },
  { id: 'json', name: 'Full copy', use: 'Your story and all its notes. You can bring it back later', button: 'full copy' },
]

// Only needed for these two, so they load when one is picked.
const word = () => import('@/utils/word')
const epub = () => import('@/utils/epub')

export default function DownloadPage() {
  const project = useProject()!
  const chapters = chaptersOf(project)
  const [format, setFormat] = useState<Format>('txt')
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(chapters.length)
  const [sceneTitles, setSceneTitles] = useState(false)
  const [more, setMore] = useState(false)
  const [taken, flash] = useFlash()
  const [making, setMaking] = useState(false)
  const [copies, setCopies] = useState(0)
  const chosen = formats.find(f => f.id === format)!
  const choice = { from, to, sceneTitles }
  const chapter = chapters[from - 1]
  const titles = chapters.map(c => c.title)

  const pick = (id: Format) => {
    setFormat(id)
    // Ready by the time the button is pressed. If it fails, the button tries again.
    if (id === 'docx') word().catch(() => {})
    if (id === 'epub') epub().catch(() => {})
  }

  const run = async () => {
    setMaking(true)
    try {
      if (format === 'md')
        download(`${project.id}.md`, toMarkdown(project, choice), 'text/markdown')
      if (format === 'txt') download(`${project.id}.txt`, toText(project, choice), 'text/plain')
      if (format === 'json')
        download(`${project.id}-full-copy.json`, toBackup(project), 'application/json')
      if (format === 'docx') {
        const { toWord, WORD_TYPE } = await word()
        download(`${project.id}.docx`, await toWord(manuscriptOf(project, choice)), WORD_TYPE)
      }
      if (format === 'epub') {
        const { toEpub, EPUB_TYPE } = await epub()
        download(`${project.id}.epub`, await toEpub(manuscriptOf(project, choice), project.art), EPUB_TYPE)
      }
      flash()
      setCopies(n => n + 1)
      notifyDone('Downloaded. Look in your Downloads folder')
    } catch (error) {
      console.error('The file could not be made:', error)
      notifyOops('That didn’t work. Check your connection and try again')
    } finally {
      setMaking(false)
    }
  }

  return (
    <Page title="Download" lead="Your story is yours. Take a copy whenever you like.">
      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[1fr_24rem]">
        <div>
          <fieldset>
            <legend className="sr-only">Kind of file</legend>
            <div className="space-y-2">
              {formats.map(f => (
                <label
                  key={f.id}
                  className={cn(
                    'flex cursor-pointer items-center gap-4 rounded-lg border-2 border-transparent bg-desk-soft px-5 py-3.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pencil',
                    format === f.id ? 'border-key bg-paper' : 'hover:border-line-strong',
                  )}
                >
                  <input
                    type="radio"
                    name="format"
                    className="h-5 w-5 accent-[rgb(var(--key))]"
                    checked={format === f.id}
                    onChange={() => pick(f.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-md font-semibold">{f.name}</span>
                    <span className="block text-sm text-ink-3">{f.use}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <Button look="primary" size="lg" className="mt-7" busy={making} onClick={run}>
            <Swap
              done={taken}
              from={
                <>
                  {!making && <Download className="h-[18px] w-[18px]" />}
                  Download {chosen.button}
                </>
              }
              to={
                <>
                  <Tick className="h-[18px] w-[18px]" /> Downloaded
                </>
              }
            />
          </Button>

          <div className="mt-8">
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore(m => !m)}
              className="tap flex items-center gap-1.5 rounded-full font-semibold text-ink-2 hover:text-ink"
            >
              More choices
              <ChevronDown className={cn('h-4 w-4 transition-transform', more && 'rotate-180')} />
            </button>
            {more && (
              <div className="pop-in mt-5 space-y-6">
                {format !== 'json' && (
                  <>
                    <div>
                      <p className="mb-2 font-medium">Which chapters?</p>
                      <div className="flex items-center gap-3">
                        <ChapterSelect
                          label="From chapter"
                          value={from}
                          titles={titles}
                          onChange={n => {
                            setFrom(n)
                            if (n > to) setTo(n)
                          }}
                        />
                        <span className="text-ink-3">to</span>
                        <ChapterSelect
                          label="To chapter"
                          value={to}
                          titles={titles}
                          onChange={n => {
                            setTo(n)
                            if (n < from) setFrom(n)
                          }}
                        />
                      </div>
                    </div>
                    <Switch
                      label="Include scene names"
                      on={sceneTitles}
                      onChange={setSceneTitles}
                    />
                  </>
                )}
                <div className="flex items-center justify-between gap-6">
                  <div>
                    <p className="font-medium">Only my notes</p>
                    <p className="text-sm text-ink-3">People, places, timeline and plot.</p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      download(
                        `${project.id}-notes.json`,
                        storyBible(project),
                        'application/json',
                      )
                      notifyDone('Downloaded. Look in your Downloads folder')
                    }}
                  >
                    Download notes
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div
          aria-hidden
          className="relative h-[32rem] overflow-hidden rounded-2xl bg-desk px-7 pt-7 max-lg:hidden"
        >
          <div
            key={copies}
            className={cn(
              'h-[36rem] overflow-hidden rounded-lg bg-raised px-8 pt-9 shadow-sheet',
              copies > 0 && 'hand-over',
            )}
          >
            <p className="tnum text-xs text-ink-3">
              {project.title}, {num(projectWords(project))} words
            </p>
            <p className="mt-8 text-xl font-bold tracking-tight">{chapter?.title}</p>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink-2">
              {chapter?.scenes
                .flatMap(s => toParagraphs(s.html))
                .map((p, i) => <p key={i}>{p}</p>)}
            </div>
          </div>
        </div>
      </div>
    </Page>
  )
}

const ChapterSelect = ({
  label,
  value,
  onChange,
  titles,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  titles: string[]
}) => (
  <select
    aria-label={label}
    className="field min-w-0 flex-1"
    value={value}
    onChange={e => onChange(Number(e.target.value))}
  >
    {titles.map((t, i) => (
      <option key={i} value={i + 1}>
        {i + 1}. {t}
      </option>
    ))}
  </select>
)
