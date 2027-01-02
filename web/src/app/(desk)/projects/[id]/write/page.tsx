'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { Opening } from '@/components/find/opening'
import { ChatPanel } from '@/components/write/chat-panel'
import { NotesPanel } from '@/components/write/notes-panel'
import { SceneDetails } from '@/components/write/scene-details'
import { SceneEditor, type EditorApi } from '@/components/write/scene-editor'
import { OnlyHere } from '@/components/write/only-here'
import { WriteHeader } from '@/components/write/write-header'
import { Keys } from '@/components/ui/bits'
import { desk } from '@/store/deskSlice'
import { useApp, usePrefs, useProject, useStore } from '@/store/hooks'
import { cn, locate, scenesOf } from '@/utils/text'

const FindPanel = dynamic(() => import('@/components/find/find-panel'), { ssr: false, loading: Opening })

export default function WritePage() {
  const app = useApp()
  const project = useProject()!
  const { panel } = usePrefs()
  const focus = useStore(s => s.desk.focus)
  const finding = useStore(s => s.desk.find > 0)
  const signedOut = useStore(s => s.memory.owner === null)
  const api = useRef<EditorApi | null>(null)
  const [exitShown, setExitShown] = useState(false)
  const [details, setDetails] = useState(false)
  const shown = useRef(panel)
  useEffect(() => {
    shown.current = panel
  }, [panel])

  const place =
    locate(project, project.current) ??
    locate(project, scenesOf(project)[0].id)!

  useEffect(() => {
    // A panel covers the page on small screens, so it never greets the writer there.
    if (window.innerWidth < 1024) app(desk.prefsSet({ panel: null }))
    return () => {
      app(desk.focusSet(false))
    }
  }, [app])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // The editor marks every Escape as handled, so defaultPrevented says nothing here.
      // Suggestions and popovers stop the event themselves. Dialogs don't.
      if (
        e.key === 'Escape' &&
        focus &&
        !document.querySelector('dialog[open]')
      ) {
        app(desk.focusSet(false))
        return
      }
      if (!(e.ctrlKey || e.metaKey)) return
      const typing = (e.target as HTMLElement).closest?.('input, textarea')
      if (e.code === 'Space' && !e.defaultPrevented && !typing) {
        e.preventDefault()
        api.current?.request()
      }
      if (e.key === '.') {
        e.preventDefault()
        app(desk.focusSet(!focus))
      }
      if (e.key === '/') {
        e.preventDefault()
        app(desk.prefsSet({ panel: panel && !finding ? null : 'chat' }))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [app, finding, focus, panel])

  // In focus mode the way out appears only when the mouse moves.
  useEffect(() => {
    if (!focus) return setExitShown(false)
    api.current?.focus()
    let timer: ReturnType<typeof setTimeout>
    const show = () => {
      setExitShown(true)
      clearTimeout(timer)
      timer = setTimeout(() => setExitShown(false), 1800)
    }
    show()
    window.addEventListener('pointermove', show)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', show)
    }
  }, [focus])

  return (
    <div className="flex h-full">
      <main className="relative flex min-w-0 flex-1 flex-col">
        {!focus && (
          <WriteHeader
            project={project}
            place={place}
            onDetails={() => setDetails(true)}
            onFullscreen={() => {
              document.documentElement.requestFullscreen?.().catch(() => {})
              app(desk.focusSet(true))
            }}
          />
        )}
        {!focus && <OnlyHere key={project.id} project={project} signedOut={signedOut} />}
        <SceneEditor
          key={place.scene.id}
          project={project}
          place={place}
          api={api}
        />
        {focus && (
          <button
            type="button"
            onClick={() => {
              app(desk.focusSet(false))
              if (document.fullscreenElement) document.exitFullscreen()
            }}
            className={cn(
              'absolute right-5 top-4 flex h-10 items-center gap-2 rounded-full bg-desk px-4 font-semibold text-ink-2 transition-opacity duration-300 hover:text-ink focus-visible:opacity-100',
              exitShown ? 'opacity-100' : 'opacity-0',
            )}
          >
            Show everything <Keys keys="Esc" />
          </button>
        )}
      </main>

      {!focus && finding && <FindPanel project={project} place={place} />}
      {!focus && !finding && panel === 'chat' && (
        <ChatPanel project={project} place={place} opened={shown.current !== panel} save={() => api.current?.save()} />
      )}
      {!focus && !finding && panel === 'notes' && (
        <NotesPanel
          project={project}
          place={place}
          onDetails={() => setDetails(true)}
        />
      )}
      <SceneDetails
        project={project}
        place={place}
        open={details}
        onClose={() => setDetails(false)}
      />
    </div>
  )
}
