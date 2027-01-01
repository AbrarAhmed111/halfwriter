'use client'

import { Placeholder } from '@tiptap/extensions'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'
import { askForAi } from '@/components/settings/connect'
import { wordsOf } from '@/components/settings/problem'
import { useRouter } from '@/components/shell/nav'
import type { Anchor } from '@/components/ui/overlay'
import { notifyDone } from '@/components/ui/toast'
import { desk } from '@/store/deskSlice'
import { useApp, usePrefs, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { ideasFor, wait, type ActionId } from '@/utils/cowriter'
import type { Made } from '@/utils/ais'
import { pageFont } from '@/utils/fonts'
import { countWords, locate, scenesOf, toPlain, type Place } from '@/utils/text'
import type { Project, Scene } from '@/utils/types'
import { compose, WriterError, type Job } from '@/utils/writer'
import { useOpenPage } from '@/find/page'
import { bring } from '@/memory/bring'
import { bare, blocksIn, losesMarks, putBack } from '@/edit/format'
import { ConflictCard, EntityCard } from './cards'
import { CowriterBar, type Offer, type Problem } from './cowriter-bar'
import {
  commit,
  findText,
  mark,
  pencil,
  Pencil,
  swap,
  type PencilHandlers,
} from './pencil'
import { readScene } from './reader'
import { SelectionMenu } from './selection-menu'

export interface EditorApi {
  request: () => void
  focus: () => void
  /** Puts what was just typed into the story, before something else changes the scene. */
  save: () => void
}

/** The most that is changed at once. The server takes 60,000 letters. */
const MOST = 58_000

/** Keeps the line being written clear of the co-writer bar. */
const clear = { top: 24, right: 0, bottom: 170, left: 0 }

const rectOf = (editor: Editor, from: number, to: number): Anchor => {
  const a = editor.view.coordsAtPos(from)
  const b = editor.view.coordsAtPos(to, -1)
  const same = Math.abs(a.top - b.top) < 4
  const column = editor.view.dom.getBoundingClientRect()
  return {
    left: same ? a.left : column.left,
    right: same ? b.right : column.right,
    top: a.top,
    bottom: b.bottom,
  }
}

/** False once the selected words are scrolled away, above the page or under the bar. */
const onScreen = (at: Anchor | null): at is Anchor =>
  Boolean(at) && at!.bottom > 64 && at!.top < window.innerHeight - 110

export function SceneEditor({
  project,
  place,
  api,
}: {
  project: Project
  place: Place
  api: MutableRefObject<EditorApi | null>
}) {
  const app = useApp()
  const router = useRouter()
  const prefs = usePrefs()
  const jump = useStore(s => s.desk.jump)
  const focus = useStore(s => s.desk.focus)
  const { scene, chapter } = place
  const scroller = useRef<HTMLDivElement>(null)
  const running = useRef<AbortController | null>(null)
  /** The suggestion on the page, and the ones turned down before it. */
  const last = useRef<{
    action?: ActionId
    idea?: string
    avoid: string[]
  }>({ avoid: [] })
  const saveTimer = useRef<ReturnType<typeof setTimeout>>()
  const readTimer = useRef<ReturnType<typeof setTimeout>>()
  const pointerDown = useRef(false)
  /** Typing the store doesn't have yet. Without any, this page has nothing to save. */
  const typed = useRef(false)
  const startWords = useRef(countWords(toPlain(scene.html)))
  const handlers = useRef<PencilHandlers>({} as PencilHandlers)

  const [selection, setSelection] = useState<{
    from: number
    to: number
  } | null>(null)
  const [offer, setOffer] = useState<Offer | null>(null)
  const [slip, setSlip] = useState<string | null>(null)
  /** What went wrong the last time, kept beside the bar until it is tried again or closed. */
  const [problem, setProblem] = useState<Problem | null>(null)
  const [blank, setBlank] = useState(!toPlain(scene.html))
  const [hover, setHover] = useState<{ id: string; anchor: Anchor } | null>(
    null,
  )
  const [conflict, setConflict] = useState<{
    id: string
    anchor: Anchor
  } | null>(null)
  const [, setScroll] = useState(0)

  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
        StarterKit.configure({ link: false, codeBlock: false, code: false }),
        Placeholder.configure({
          placeholder: 'Start writing here',
        }),
        Pencil.configure({ handlers: () => handlers.current }),
      ],
      content: scene.html || '<p></p>',
      editorProps: {
        scrollMargin: clear,
        scrollThreshold: clear,
        attributes: {
          'aria-label': `${chapter.title}, ${scene.title}`,
          role: 'textbox',
          'aria-multiline': 'true',
        },
      },
    },
    [scene.id],
  )

  /** Stops the co-writer, if it is still busy. */
  const halt = useCallback(() => {
    if (!running.current || running.current.signal.aborted) return
    running.current.abort()
    app(desk.engineSet('ready'))
  }, [app])

  /* ---------- Saving and reading ---------- */

  const read = useCallback(async () => {
    if (!store.getState().desk.prefs.autoRead) return
    app(desk.engineSet('reading'))
    await wait(1500)
    const fresh = store.getState().library.projects[project.id]
    if (!fresh) return
    const { facts, fixed } = readScene(fresh, scene.id)
    facts.forEach(fact => app(library.factPut({ project: project.id, fact })))
    fixed.forEach(id =>
      app(library.issueSet({ project: project.id, id, status: 'fixed' })),
    )
    app(desk.engineSet('ready'))
    if (fixed.length) notifyDone('Nice, that matches now')
  }, [app, project.id, scene.id])

  const flush = useCallback(() => {
    if (!editor || editor.isDestroyed || !typed.current) return
    typed.current = false
    clearTimeout(saveTimer.current)
    app(
      library.sceneWritten({
        project: project.id,
        scene: scene.id,
        html: editor.getHTML(),
      }),
    )
    app(desk.savingSet('saved'))
  }, [app, editor, project.id, scene.id])
  useOpenPage(editor, scene.id, flush)

  useEffect(() => {
    if (!editor) return
    const changed = () => {
      // Typing over a suggestion turns it down.
      halt()
      // The words it was about may have moved, so they have to be picked again.
      setProblem(p => (p?.passage ? null : p))
      typed.current = true
      app(desk.savingSet('saving'))
      clearTimeout(saveTimer.current)
      clearTimeout(readTimer.current)
      saveTimer.current = setTimeout(flush, 600)
      readTimer.current = setTimeout(read, 1900)
    }
    editor.on('update', changed)
    return () => {
      editor.off('update', changed)
    }
  }, [app, editor, flush, halt, read])

  // Writing that arrived from another device replaces what is on the page.
  const shown = useRef(scene.html)
  useEffect(() => {
    if (!editor || editor.isDestroyed || typed.current) return
    if (scene.html === shown.current) return
    shown.current = scene.html
    if (scene.html === editor.getHTML()) return
    editor
      .chain()
      .setMeta('addToHistory', false)
      .setContent(scene.html || '<p></p>', { emitUpdate: false })
      .run()
    startWords.current = countWords(toPlain(scene.html))
    setBlank(!toPlain(scene.html))
  }, [editor, scene.html])

  // Leaving a scene saves it, and files a version when real writing happened.
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(
    () => () => {
      running.current?.abort()
      clearTimeout(readTimer.current)
      flushRef.current()
      app(desk.savingSet('saved'))
      app(desk.engineSet('ready'))
      const now = store
        .getState()
        .library.projects[project.id]?.parts.flatMap(p => p.chapters)
        .flatMap(c => c.scenes)
        .find(s => s.id === scene.id)
      if (!now) return
      const written = countWords(toPlain(now.html)) - startWords.current
      if (Math.abs(written) >= 15)
        app(
          library.snapshotTaken({
            project: project.id,
            scene: scene.id,
            by: 'you',
            label:
              written > 0 ? `Wrote ${written} words` : `Cut ${-written} words`,
            html: now.html,
          }),
        )
    },
    [app, project.id, scene.id],
  )

  /* ---------- What the Story Brain knows about this page ---------- */

  const known = useMemo(
    () => ({
      names: project.entities
        .filter(e => e.kind !== 'lore')
        .map(e => ({ id: e.id, names: [e.name, ...e.aliases] })),
      marks: project.issues
        .filter(i => i.status === 'open')
        .flatMap(i => [
          ...(i.now.scene === scene.id ? [{ id: i.id, text: i.now.mark }] : []),
          ...(i.earlier.scene === scene.id
            ? [{ id: i.id, text: i.earlier.mark }]
            : []),
        ]),
    }),
    [project.entities, project.issues, scene.id],
  )
  useEffect(() => {
    if (editor && !editor.isDestroyed) mark(editor.view, { known })
  }, [editor, known])

  /* ---------- Co-writer ---------- */

  const offering = () => {
    if (!editor || editor.isDestroyed) return false
    const { ghost, candidate } = pencil(editor.state)
    return Boolean(ghost ?? candidate)
  }

  /** The story as it is on the page right now. */
  const fresh = () => {
    flush()
    return store.getState().library.projects[project.id] ?? project
  }

  /** Does a job, putting the words on the page as they come. `again` starts it over when it fails. */
  const work = async (
    job: () => Promise<Job>,
    show: (text: string, done: boolean, ai?: Made) => void,
    again: () => void,
    passage = false,
  ) => {
    if (!editor) return
    running.current?.abort()
    const run = new AbortController()
    running.current = run
    app(desk.engineSet('writing'))
    setSlip(null)
    setProblem(null)
    show('', false)
    const tidy = (text: string) => text.trimStart().replace(/\n\s*\n/g, '\n')
    try {
      const made = await compose(job, {
        project: project.id,
        signal: run.signal,
        // The page can change underneath, which leaves no place for the rest.
        onText: (soFar, ai) =>
          offering() ? show(tidy(soFar), false, ai) : halt(),
      })
      if (!made || !offering()) return
      if (made.cut && pencil(editor.state).candidate)
        throw new WriterError(
          'That passage is too long to change at once. Pick a shorter one.',
        )
      const text = tidy(made.text)
      const { candidate } = pencil(editor.state)
      // Better no suggestion than one that would break the page when it is kept.
      if (candidate && !putBack(editor.state.tr, candidate, text))
        throw new WriterError(
          'That came back without the layout of your page, so nothing was changed. Try again, or pick a shorter part.',
          true,
        )
      show(text, true, made.ai)
      void look(text)
    } catch (error) {
      if (run.signal.aborted || editor.isDestroyed) return
      mark(editor.view, { ghost: null, candidate: null })
      if (error instanceof WriterError && error.missing) return askForAi(again)
      setProblem({
        text: wordsOf(error),
        settings: error instanceof WriterError && !error.passing,
        again,
        passage,
      })
    } finally {
      if (!run.signal.aborted) app(desk.engineSet('ready'))
    }
  }

  /** Says so when a suggestion brings in something the author didn't, or lets a secret slip. */
  const look = async (text: string) => {
    if (!editor) return
    const { candidate } = pencil(editor.state)
    const before = candidate ? editor.state.doc.textBetween(candidate.from, candidate.to, '\n') : ''
    const { slipNote, slips } = await import('@/memory/guard')
    if (editor.isDestroyed || !offering()) return
    const lost = candidate && losesMarks(blocksIn(editor.state.doc, candidate).map(b => b.text).join('\n'), text)
    setSlip(
      slipNote(slips(fresh(), scene.id, before, bare(text))) ??
        (lost ? 'Some of your italics, bold or line breaks are missing in this version.' : null),
    )
  }

  /** Scrolls just enough to show what the co-writer is adding. */
  const reveal = (selector: string) => {
    const box = scroller.current?.getBoundingClientRect()
    const rect = editor?.view.dom
      .querySelector(selector)
      ?.getBoundingClientRect()
    if (!box || !rect) return
    const hidden = rect.bottom - (box.bottom - 130)
    if (hidden > 0)
      scroller.current!.scrollBy({
        top: Math.min(hidden, rect.top - box.top - 24),
      })
  }

  const offerLines = async (idea?: string, avoid: string[] = []) => {
    if (!editor || editor.isDestroyed) return
    setSelection(null)
    last.current = { idea, avoid }
    // “Next” means after the last line, unless the author put the caret somewhere.
    const { empty, from } = editor.state.selection
    if (empty && from <= 1)
      editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    const { doc, selection: caret } = editor.state
    const { $to } = caret
    const pos = $to.pos
    editor.chain().setTextSelection(pos).focus().run()
    const previous = $to.parent.textBetween(0, $to.parentOffset)
    const lead = (line: string) => {
      if (!previous || !line) return ''
      if (/^[“"]/.test(line)) return '\n'
      const ends = $to.parentOffset === $to.parent.content.size
      return ends && /\s$/.test(previous) ? '' : ' '
    }
    const page = {
      before: doc.textBetween(0, pos, '\n\n'),
      after: doc.textBetween(pos, doc.content.size, '\n\n'),
    }
    const story = fresh()
    await work(
      async () => ({
        task: 'lines',
        read: await bring(story, { job: 'lines', scene: scene.id, text: idea ?? '', page }),
        idea,
        avoid,
      }),
      (text, done, ai) => {
        mark(editor.view, {
          ghost: { pos, text: lead(text) + text, done, ai },
          candidate: null,
        })
        reveal('.ghost')
      },
      () => void offerLines(idea, avoid),
    )
  }

  const offerCandidate = async (
    action: ActionId,
    { from, to }: { from: number; to: number },
    avoid: string[] = [],
  ) => {
    if (!editor || editor.isDestroyed || action === 'ask') return
    setSelection(null)
    setConflict(null)
    last.current = { action, avoid }
    const source = blocksIn(editor.state.doc, { from, to }).map(b => b.text).join('\n')
    if (source.length > MOST)
      return setProblem({ text: 'That’s too long to change at once. Pick a shorter part.', passage: true })
    const story = fresh()
    await work(
      async () => ({
        task: 'rewrite',
        text: source,
        action,
        read: await bring(story, { job: action, scene: scene.id, text: bare(source) }),
        avoid,
      }),
      (text, done, ai) => {
        mark(editor.view, {
          candidate: { from, to, text, done, ai },
          ghost: null,
          held: null,
        })
        reveal('[data-candidate]')
      },
      () => void offerCandidate(action, { from, to }, avoid),
      true,
    )
  }

  /** Asks again, saying what was turned down. */
  const another = () => {
    if (!editor) return
    const { ghost, candidate } = pencil(editor.state)
    const { action, idea, avoid } = last.current
    const offered = candidate ?? ghost
    const tried = offered?.done
      ? [...avoid, offered.text.trim()].slice(-10)
      : avoid
    if (candidate && action)
      return offerCandidate(action, candidate, tried)
    return ghost ? offerLines(idea, tried) : offerLines()
  }

  const file = (label: string, ai?: Made) => {
    if (!editor) return
    flush()
    app(
      library.snapshotTaken({
        project: project.id,
        scene: scene.id,
        by: 'ai',
        ai,
        label,
        html: editor.getHTML(),
      }),
    )
  }

  /** Files the page as the author wrote it, before something replaces part of it. */
  const keepOriginal = () => {
    const now = fresh()
    const html = locate(now, scene.id)?.scene.html
    const latest = now.snapshots.find(s => s.scene === scene.id)
    if (!html || latest?.html === html) return
    app(
      library.snapshotTaken({
        project: project.id,
        scene: scene.id,
        by: 'you',
        label: 'Before the next change',
        html,
      }),
    )
  }

  const settleText = (
    range: { from: number; to: number },
    text: string,
    label: string,
    ai?: Made,
    /** The text is a new version of what is there, with its formatting. */
    version = false,
  ) => {
    if (!editor) return
    if (range.to > range.from) keepOriginal()
    const done = version ? swap(editor.view, range, text) : commit(editor.view, range, text)
    if (!done) return
    const { to } = done
    editor.commands.focus(to)
    file(label, ai)
  }

  handlers.current = {
    request: () => void another(),
    keep: () => {
      if (!editor) return
      const { ghost, candidate: offered } = pencil(editor.state)
      if (ghost) {
        // Tab during streaming keeps what has arrived so far.
        if (!ghost.text.trim()) return
        halt()
        settleText(
          { from: ghost.pos, to: ghost.pos },
          ghost.text.trimEnd(),
          'Kept the co-writer’s lines',
          ghost.ai,
        )
      } else if (offered?.done) {
        settleText(
          offered,
          offered.text,
          'Used the co-writer’s version',
          offered.ai,
          true,
        )
      }
    },
    keepWord: () => {
      if (!editor) return
      const { ghost } = pencil(editor.state)
      if (!ghost) return
      const word = ghost.text.match(/^\s*\S+/)?.[0] ?? ghost.text
      const rest = ghost.text.slice(word.length)
      const { to } = commit(
        editor.view,
        { from: ghost.pos, to: ghost.pos },
        word,
      )
      editor.commands.setTextSelection(to)
      if (rest.trim())
        mark(editor.view, { ghost: { ...ghost, pos: to, text: rest } })
    },
    drop: () => {
      if (!editor) return
      halt()
      mark(editor.view, { ghost: null, candidate: null })
      editor.commands.focus()
    },
  }

  useEffect(() => {
    // An untouched scene has its caret at the very start. Writing resumes at the end.
    const focus = () => {
      if (!editor) return
      const { empty, from } = editor.state.selection
      editor.commands.focus(
        !editor.isFocused && empty && from <= 1 ? 'end' : null,
      )
    }
    api.current = {
      focus,
      save: () => flushRef.current(),
      request: () => {
        focus()
        handlers.current.request()
      },
    }
    return () => {
      api.current = null
    }
  }, [api, editor])

  /* ---------- Selection, hover, scrolling ---------- */

  useEffect(() => {
    if (!editor) return
    const update = () => {
      const { from, to, empty } = editor.state.selection
      const { ghost, candidate: offered } = pencil(editor.state)
      const words = editor.state.doc.textBetween(from, to, ' ').trim()
      if (empty || !words || ghost || offered || pointerDown.current)
        setSelection(null)
      else
        setSelection(s => (s?.from === from && s.to === to ? s : { from, to }))
    }
    const down = (e: PointerEvent) => {
      pointerDown.current = editor.view.dom.contains(e.target as Node)
    }
    const up = () => {
      if (!pointerDown.current) return
      pointerDown.current = false
      setTimeout(update, 10)
    }
    editor.on('selectionUpdate', update)
    editor.on('update', update)
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    return () => {
      editor.off('selectionUpdate', update)
      editor.off('update', update)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
    }
  }, [editor])

  // The bar follows whatever is on offer, however it got there or went away.
  useEffect(() => {
    if (!editor) return
    const follow = () => {
      const { ghost, candidate } = pencil(editor.state)
      const next: Offer | null = ghost
        ? { kind: 'lines', done: ghost.done, ai: ghost.ai }
        : candidate
          ? { kind: 'change', done: candidate.done, ai: candidate.ai }
          : null
      setOffer(o =>
        o?.kind === next?.kind &&
        o?.done === next?.done &&
        o?.ai?.provider === next?.ai?.provider &&
        o?.ai?.model === next?.ai?.model
          ? o
          : next,
      )
      setBlank(!editor.state.doc.textContent.trim())
    }
    editor.on('transaction', follow)
    return () => {
      editor.off('transaction', follow)
    }
  }, [editor])

  // Typewriter mode holds the current line near the middle of the page.
  useEffect(() => {
    if (!editor || !prefs.typewriter) return
    const centre = () => {
      const box = scroller.current
      if (!box || pointerDown.current) return
      const caret = editor.view.coordsAtPos(editor.state.selection.head)
      const { top, height } = box.getBoundingClientRect()
      box.scrollTo({
        top: box.scrollTop + caret.top - top - height * 0.45,
        behavior: 'smooth',
      })
    }
    editor.on('selectionUpdate', centre)
    editor.on('update', centre)
    return () => {
      editor.off('selectionUpdate', centre)
      editor.off('update', centre)
    }
  }, [editor, prefs.typewriter])

  useEffect(() => {
    if (!editor || jump?.scene !== scene.id) return
    const range = findText(editor.state.doc, jump.text)
    app(desk.jumpSet(null))
    if (!range) return
    const paragraph = editor.state.doc.resolve(range.from)
    mark(editor.view, {
      held: { from: range.from, to: Math.max(range.to, paragraph.end()) },
    })
    const node = editor.view.domAtPos(range.from).node
    ;(node instanceof Element ? node : node.parentElement)?.scrollIntoView({
      block: 'center',
      behavior: 'smooth',
    })
    setTimeout(
      () => !editor.isDestroyed && mark(editor.view, { held: null }),
      2600,
    )
  }, [app, editor, jump, scene.id])

  const hoverTimer = useRef<ReturnType<typeof setTimeout>>()
  const onOver = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-entity]')
    clearTimeout(hoverTimer.current)
    if (el && !pointerDown.current && !selection)
      hoverTimer.current = setTimeout(
        () =>
          setHover({
            id: el.dataset.entity!,
            anchor: el.getBoundingClientRect(),
          }),
        380,
      )
    else hoverTimer.current = setTimeout(() => setHover(null), 180)
  }
  const onClick = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-issue]')
    if (el && editor?.state.selection.empty) {
      clearTimeout(hoverTimer.current)
      setHover(null)
      setConflict({ id: el.dataset.issue!, anchor: el.getBoundingClientRect() })
    }
  }

  const all = scenesOf(project)
  const index = all.findIndex(s => s.id === scene.id)
  const nameOf = (s: Scene) =>
    chapter.scenes.some(x => x.id === s.id)
      ? s.title
      : (locate(project, s.id)?.chapter.title ?? s.title)
  const open = (id: string) =>
    app(library.projectEdited({ project: project.id, change: { current: id } }))
  const issue = project.issues.find(i => i.id === conflict?.id)
  const entity = project.entities.find(e => e.id === hover?.id)

  const menuAt =
    editor && selection ? rectOf(editor, selection.from, selection.to) : null

  return (
    <>
      <div
        ref={scroller}
        onScroll={() => {
          setHover(null)
          setConflict(null)
          if (selection) setScroll(n => n + 1)
        }}
        className="min-h-0 flex-1 overflow-y-auto bg-paper"
      >
        {/* Lines fade out under the header, so none is ever cut in half. */}
        <div
          aria-hidden
          className="pointer-events-none sticky top-0 z-[5] -mb-7 h-7 bg-gradient-to-b from-paper to-transparent"
        />
        <article
          className="mx-auto px-6 pt-8 sm:px-10 sm:pt-14"
          style={{
            maxWidth: `calc(${prefs.measure}ch + 5rem)`,
            fontSize: prefs.size,
          }}
        >
          <ChapterTitle
            key={chapter.id}
            title={chapter.title}
            onSave={title =>
              app(
                library.chapterEdited({
                  project: project.id,
                  chapter: chapter.id,
                  change: { title },
                }),
              )
            }
          />
          {chapter.scenes.length > 1 && (
            <p className="mt-2 text-md text-ink-3">{scene.title}</p>
          )}

          <div
            className="manuscript mt-8"
            data-dim={prefs.dim}
            data-entities={prefs.entities}
            data-book={prefs.font !== 'modern'}
            onPointerOver={onOver}
            onPointerLeave={() => {
              clearTimeout(hoverTimer.current)
              hoverTimer.current = setTimeout(() => setHover(null), 180)
            }}
            onClick={onClick}
            style={
              {
                '--prose-size': `${prefs.size}px`,
                '--prose-family': pageFont[prefs.font],
              } as React.CSSProperties
            }
          >
            {editor ? (
              <EditorContent editor={editor} />
            ) : (
              <div
                className="ProseMirror"
                dangerouslySetInnerHTML={{ __html: scene.html }}
              />
            )}
          </div>

          <nav
            aria-label="Previous and next"
            className="mt-16 flex justify-between gap-6 border-t border-line pt-6 text-base font-medium"
          >
            {all[index - 1] ? (
              <button
                type="button"
                onClick={() => open(all[index - 1].id)}
                className="group flex min-w-0 items-center gap-2 text-ink-3 transition-colors hover:text-ink coarse:min-h-11"
              >
                <ArrowLeft className="h-4 w-4 shrink-0 transition-transform duration-200 ease-out group-hover:-translate-x-0.5" />
                <span className="truncate">{nameOf(all[index - 1])}</span>
              </button>
            ) : (
              <span />
            )}
            {all[index + 1] && (
              <button
                type="button"
                onClick={() => open(all[index + 1].id)}
                className="group flex min-w-0 items-center gap-2 text-ink-3 transition-colors hover:text-ink coarse:min-h-11"
              >
                <span className="truncate">{nameOf(all[index + 1])}</span>
                <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
              </button>
            )}
          </nav>
          <div
            aria-hidden
            className="h-[36vh] cursor-text"
            onClick={() => editor?.commands.focus('end')}
          />
        </article>

        {editor && selection && onScreen(menuAt) && (
          <SelectionMenu
            editor={editor}
            anchor={menuAt}
            onAction={action => offerCandidate(action, selection)}
            onAsk={() => {
              const text = editor.state.doc.textBetween(
                selection.from,
                selection.to,
                ' ',
              )
              app(desk.quotedSet(text))
              app(desk.prefsSet({ panel: 'chat' }))
              setSelection(null)
            }}
            onEdit={() => {
              const { doc } = editor.state
              const inside = blocksIn(doc, { from: 0, to: doc.content.size }).flatMap((b, i) =>
                b.to > selection.from && b.from < selection.to ? [i] : [])
              if (inside.length)
                router.push(
                  `/projects/${project.id}/edit?scene=${scene.id}&from=${inside[0]}&to=${inside[inside.length - 1]}`,
                )
            }}
            onClose={() => setSelection(null)}
          />
        )}
        {entity && hover && !conflict && (
          <EntityCard
            project={project}
            entity={entity}
            anchor={hover.anchor}
            onEnter={() => clearTimeout(hoverTimer.current)}
            onLeave={() => setHover(null)}
          />
        )}
        {issue && conflict && editor && (
          <ConflictCard
            project={project}
            issue={issue}
            here={scene.id}
            anchor={conflict.anchor}
            onClose={() => setConflict(null)}
            onFix={() => {
              const range = findText(editor.state.doc, issue.now.mark)
              setConflict(null)
              if (!range) return
              settleText(range, issue.fix, 'Fixed something that didn’t match')
            }}
          />
        )}
      </div>
      <CowriterBar
        offer={offer}
        slip={slip}
        problem={problem}
        onDismiss={() => setProblem(null)}
        ideas={ideasFor(blank)}
        blank={blank}
        chatting={prefs.panel === 'chat'}
        focus={focus}
        onWrite={idea => offerLines(idea)}
        onAsk={question => {
          app(desk.askedSet(question))
          app(desk.prefsSet({ panel: 'chat' }))
        }}
        onKeep={() => handlers.current.keep()}
        onDrop={() => handlers.current.drop()}
        onAnother={another}
      />
    </>
  )
}

function ChapterTitle({
  title,
  onSave,
}: {
  title: string
  onSave: (title: string) => void
}) {
  const [draft, setDraft] = useState(title)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = '0'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])
  const save = () => {
    const next = draft.trim()
    if (!next) setDraft(title)
    else if (next !== title) onSave(next)
  }
  return (
    <h1>
      <textarea
        ref={box}
        rows={1}
        value={draft}
        aria-label="Chapter title"
        placeholder="Chapter title"
        onFocus={e => title === 'Untitled chapter' && e.target.select()}
        onChange={e => setDraft(e.target.value.replace(/\n/g, ' '))}
        onBlur={save}
        onKeyDown={e => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          e.currentTarget.blur()
        }}
        className="block w-full resize-none overflow-hidden bg-transparent text-3xl font-bold tracking-tight placeholder:text-ink-3 focus:outline-none focus-visible:outline-none"
      />
    </h1>
  )
}
