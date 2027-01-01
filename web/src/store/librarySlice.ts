import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { emptyProject } from '@/data'
import type { Made } from '@/utils/ais'
import { wayTo } from './series'
import { dayOf, wordsOn } from '@/utils/days'
import { countWords, toPlain, uid } from '@/utils/text'
import { blankReview, type Review } from '@/review/types'
import { inStoryOrder } from '@/utils/events'
import { learn, settle, type Find } from '@/utils/learn'
import { keepNumbers } from '@/utils/renumber'
import type {
  Chapter,
  Checked,
  Decision,
  Entity,
  Fact,
  FactStatus,
  Follows,
  Intent,
  Issue,
  IssueStatus,
  NoteUpdate,
  Plan,
  Project,
  Recalled,
  Replaced,
  Ruling,
  Scene,
  Snapshot,
  StyleBible,
  ThreadStatus,
} from '@/utils/types'

export interface LibraryState {
  projects: Record<string, Project>
  /** How often someone wrote here since the page opened. */
  wrote?: number
}

const initialState: LibraryState = { projects: {} }

/** One record of a story as it was and as it is now. Undefined on either side when there is none. */
export interface Put {
  list: 'entities' | 'plans' | 'decisions' | 'threads' | 'events' | 'rules' | 'facts' | 'intents' | 'overview' | 'origins' | 'follows' | 'scenes'
  id: string
  was?: unknown
  now?: unknown
}

type In<T = object> = PayloadAction<{ project: string } & T>

const findScene = (project: Project, id: string) => {
  for (const part of project.parts)
    for (const chapter of part.chapters) {
      const index = chapter.scenes.findIndex(s => s.id === id)
      if (index >= 0) return { part, chapter, index, scene: chapter.scenes[index] }
    }
  return null
}

const findChapter = (project: Project, id: string) => {
  for (const part of project.parts) {
    const index = part.chapters.findIndex(c => c.id === id)
    if (index >= 0) return { part, index, chapter: part.chapters[index] }
  }
  return null
}

const layerKey = (l: { book: string; id: string }) => `${l.book}/${l.id}`

/** Remembers that someone here is not the one another book tells about. */
const part = (project: Project, { from }: Entity) => {
  if (project.follows && from) project.follows.apart = [...new Set([...(project.follows.apart ?? []), ...from.map(layerKey)])]
}

const blankScene = (title: string): Scene => ({
  id: uid('scene'),
  title,
  html: '',
  words: 0,
  place: '',
  who: [],
  when: '',
  status: 'outline',
})

/** Words count for the day, unless they are not new, like an older version brought back. */
const writeScene = (project: Project, id: string, html: string, counts = true) => {
  const found = findScene(project, id)
  if (!found || found.scene.html === html) return false
  const { scene } = found
  const delta = countWords(toPlain(html)) - countWords(toPlain(scene.html))
  scene.html = html
  scene.words = Math.max(0, scene.words + delta)
  if (scene.status === 'outline' && scene.words > 0) scene.status = 'drafting'
  if (counts && delta) {
    const day = dayOf()
    project.days = { ...project.days, [day]: Math.max(0, wordsOn(project, day) + delta) }
  }
  project.editedAt = Date.now()
  return counts
}

const librarySlice = createSlice({
  name: 'library',
  initialState,
  reducers: {
    restored(state, action: PayloadAction<LibraryState>) {
      state.projects = action.payload.projects
    },
    /** Stories that arrived from the writer's account, and ones deleted from it. */
    received(state, { payload }: PayloadAction<{ put: Project[]; drop: string[] }>) {
      payload.put.forEach(p => (state.projects[p.id] = p))
      payload.drop.forEach(id => delete state.projects[id])
    },
    projectAdded(
      state,
      action: PayloadAction<{ id: string; title: string; genre: string; target: number; follows?: Follows }>,
    ) {
      const { id, title, genre, target, follows } = action.payload
      state.projects[id] = { ...emptyProject(id, title, genre), target, ...(follows && { follows }) }
    },
    /** Puts a story in the bin, or takes it out. It stays there for a while. See store/bin.ts. */
    projectBinned(state, { payload }: PayloadAction<{ id: string; at?: number }>) {
      const project = state.projects[payload.id]
      if (!project) return
      if (payload.at) project.binned = payload.at
      else delete project.binned
    },
    projectPut(state, action: PayloadAction<Project>) {
      state.projects[action.payload.id] = action.payload
    },
    /** What the co-writer noticed in a story that is already open. The writer's own words win. */
    learned(state, { payload }: In<{ finds: Find[]; dropped: string[]; ai?: Made }>) {
      const project = state.projects[payload.project]
      if (project) learn(project, payload.finds, { dropped: payload.dropped, mine: true, ai: payload.ai })
    },
    /** Connects a book to another one, or to none. What other books say comes and goes with it. */
    linked(state, { payload }: In<{ follows?: Follows; past?: string[] }>) {
      const project = state.projects[payload.project]
      const { follows } = payload
      const same = follows && project.follows?.book === follows.book
      if (follows) project.follows = follows
      else delete project.follows
      for (const e of project.entities) {
        if (!same) delete e.from
        // Brought up to date from the other book next, unless it is gone.
        else e.from?.forEach(l => (l.way = wayTo(follows, l.book)))
      }
      const { past } = payload
      if (past)
        for (const c of project.parts.flatMap(p => p.chapters)) {
          if (past.includes(c.id)) c.past = true
          else delete c.past
        }
    },
    /** People, places and things of other books that turned up in this one. See memory/earlier.ts. */
    carried(state, { payload }: In<{ entities: Entity[]; seen: Record<string, string[]> }>) {
      const project = state.projects[payload.project]
      if (!project) return
      project.entities = payload.entities
      for (const [id, who] of Object.entries(payload.seen)) {
        const scene = findScene(project, id)?.scene
        if (scene) scene.who = [...new Set([...scene.who, ...who])]
      }
    },
    /** They only share a name with someone in the other book. */
    entityParted(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      const entity = project.entities.find(e => e.id === payload.id)
      if (entity) part(project, entity)
      delete entity?.from
    },
    projectRemoved(state, action: PayloadAction<string>) {
      delete state.projects[action.payload]
    },
    projectEdited(
      state,
      {
        payload,
      }: In<{
        change: Partial<
          Pick<Project, 'title' | 'author' | 'genre' | 'art' | 'target' | 'dailyGoal' | 'due' | 'current' | 'overview' | 'summaries' | 'reading'>
        >
      }>,
    ) {
      Object.assign(state.projects[payload.project], payload.change)
    },

    sceneWritten(state, { payload }: In<{ scene: string; html: string; counts?: boolean }>) {
      if (writeScene(state.projects[payload.project], payload.scene, payload.html, payload.counts))
        state.wrote = (state.wrote ?? 0) + 1
    },
    /** Several scenes at once, so they change together or not at all. Replaced words are not new ones. */
    scenesWritten(state, { payload }: In<{ scenes: { id: string; html: string }[] }>) {
      const project = state.projects[payload.project]
      if (project) payload.scenes.forEach(s => writeScene(project, s.id, s.html, false))
    },
    sceneEdited(
      state,
      { payload }: In<{ scene: string; change: Partial<Omit<Scene, 'id' | 'html' | 'words'>> }>,
    ) {
      const found = findScene(state.projects[payload.project], payload.scene)
      if (found) Object.assign(found.scene, payload.change)
    },
    sceneAdded(state, { payload }: In<{ chapter: string; id?: string }>) {
      const project = state.projects[payload.project]
      const found = findChapter(project, payload.chapter)
      if (!found) return
      const scene = blankScene(`Scene ${found.chapter.scenes.length + 1}`)
      if (payload.id) scene.id = payload.id
      found.chapter.scenes.push(scene)
      project.current = scene.id
    },
    sceneRemoved(state, { payload }: In<{ scene: string }>) {
      const project = state.projects[payload.project]
      const found = findScene(project, payload.scene)
      if (!found || found.chapter.scenes.length < 2) return
      found.chapter.scenes.splice(found.index, 1)
      if (project.current === payload.scene)
        project.current = found.chapter.scenes[Math.max(0, found.index - 1)].id
    },
    scenePut(state, { payload }: In<{ chapter: string; index: number; scene: Scene }>) {
      findChapter(state.projects[payload.project], payload.chapter)?.chapter.scenes.splice(
        payload.index,
        0,
        payload.scene,
      )
    },
    sceneMoved(state, { payload }: In<{ scene: string; chapter: string; index: number }>) {
      const project = state.projects[payload.project]
      const from = findScene(project, payload.scene)
      const to = findChapter(project, payload.chapter)
      if (!from || !to) return
      if (from.chapter.id !== to.chapter.id && from.chapter.scenes.length < 2) return
      const [scene] = from.chapter.scenes.splice(from.index, 1)
      const shift = from.chapter.id === to.chapter.id && from.index < payload.index ? 1 : 0
      to.chapter.scenes.splice(payload.index - shift, 0, scene)
    },

    chapterAdded(state, { payload }: In<{ part: string; /** The id of its first scene. */ scene?: string }>) {
      const project = state.projects[payload.project]
      const part = project.parts.find(p => p.id === payload.part)
      if (!part) return
      const scene = blankScene('Scene 1')
      if (payload.scene) scene.id = payload.scene
      keepNumbers(project, () => part.chapters.push({
        id: uid('chapter'),
        title: 'Untitled chapter',
        summary: '',
        goal: 2400,
        scenes: [scene],
      }))
      project.current = scene.id
    },
    chapterEdited(
      state,
      { payload }: In<{ chapter: string; change: Partial<Pick<Chapter, 'title' | 'archived' | 'past' | 'goal' | 'summary' | 'summaryOf'>> }>,
    ) {
      const project = state.projects[payload.project]
      const found = findChapter(project, payload.chapter)
      if (!found) return
      keepNumbers(project, () => Object.assign(found.chapter, payload.change))
      if (payload.change.archived && found.chapter.scenes.some(s => s.id === project.current)) {
        const next = project.parts
          .flatMap(p => p.chapters)
          .find(c => !c.archived && c.scenes.length)
        if (next) project.current = next.scenes[0].id
      }
    },
    chapterMoved(state, { payload }: In<{ chapter: string; part: string; index: number }>) {
      const project = state.projects[payload.project]
      const from = findChapter(project, payload.chapter)
      const to = project.parts.find(p => p.id === payload.part)
      if (!from || !to) return
      keepNumbers(project, () => {
        const [chapter] = from.part.chapters.splice(from.index, 1)
        const shift = from.part.id === to.id && from.index < payload.index ? 1 : 0
        to.chapters.splice(payload.index - shift, 0, chapter)
      })
    },

    /** Several records at once, of any kind. The same call the other way round takes them back. */
    recordsPut(state, { payload }: In<{ puts: Put[] }>) {
      const project = state.projects[payload.project]
      if (!project) return
      const renamed: Entity[] = []
      for (const { list, id, was, now } of payload.puts) {
        if (list === 'scenes') continue
        if (list === 'overview' || list === 'origins' || list === 'follows') {
          const map = ((project[list] as object | undefined) ??= {}) as Record<string, unknown>
          if (now === undefined) delete map[id]
          else map[id] = now
          continue
        }
        const records = (project[list] ??= []) as { id: string }[]
        const index = records.findIndex(r => r.id === id)
        if (now === undefined) {
          if (index >= 0) records.splice(index, 1)
          if (list !== 'entities') continue
          for (const scene of project.parts.flatMap(p => p.chapters).flatMap(c => c.scenes))
            if (scene.who.includes(id)) scene.who = scene.who.filter(w => w !== id)
          continue
        }
        const names = (e?: unknown) => e && [(e as Entity).kind, (e as Entity).name, ...(e as Entity).aliases].join('\n')
        const other = list === 'entities' && names(was) !== names(now)
        // A copy, because where it appears is filled in below and the one that came can't be changed.
        const record = (other ? { ...(now as Entity) } : now) as { id: string }
        if (index >= 0) records[index] = record
        else records.push(record)
        if (other) renamed.push(record as Entity)
      }
      if (renamed.length) settle(project, renamed)
      // Last, because the names on the page have just had their say about who is in a scene.
      for (const { list, id, now } of payload.puts)
        if (list === 'scenes' && now) Object.assign(findScene(project, id)?.scene ?? {}, now)
      if (payload.puts.some(p => p.list === 'events')) project.events = inStoryOrder(project.events)
    },

    factPut(state, { payload }: In<{ fact: Fact }>) {
      const { facts } = state.projects[payload.project]
      const index = facts.findIndex(f => f.id === payload.fact.id)
      if (index >= 0) facts[index] = payload.fact
      else facts.push(payload.fact)
    },
    factsSet(state, { payload }: In<{ ids: string[]; status: FactStatus }>) {
      state.projects[payload.project].facts.forEach(f => {
        if (payload.ids.includes(f.id)) f.status = payload.status
      })
    },
    factRemoved(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      project.facts = project.facts.filter(f => f.id !== payload.id)
    },
    entityPut(state, { payload }: In<{ entity: Entity }>) {
      const { entities } = state.projects[payload.project]
      const index = entities.findIndex(e => e.id === payload.entity.id)
      if (index >= 0) entities[index] = payload.entity
      else entities.push(payload.entity)
      const { follows } = state.projects[payload.project]
      const same = payload.entity.from?.map(layerKey)
      if (follows?.apart && same) follows.apart = follows.apart.filter(k => !same.includes(k))
    },

    entityRemoved(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      const entity = project.entities.find(e => e.id === payload.id)
      // Or they would be back at the next mention.
      if (entity) part(project, entity)
      project.entities = project.entities.filter(e => e.id !== payload.id)
    },

    issuesFound(state, { payload }: In<{ issues: Issue[] }>) {
      state.projects[payload.project]?.issues.push(...payload.issues)
    },
    storyChecked(state, { payload }: In<{ checked: Checked }>) {
      const project = state.projects[payload.project]
      if (project) project.checked = payload.checked
    },
    /** What led to an event, or nothing. Nothing can lead to itself, however long the way round. */
    eventBecause(state, { payload }: In<{ id: string; because?: string }>) {
      const events = state.projects[payload.project]?.events ?? []
      const event = events.find(e => e.id === payload.id)
      if (!event) return
      for (let at = payload.because, n = 0; at && n <= events.length; n++) {
        if (at === payload.id) return
        at = events.find(e => e.id === at)?.because
      }
      if (payload.because) event.because = payload.because
      else delete event.because
    },
    /** Why something took the place of what was noted before. */
    replacedWhy(state, { payload }: In<{ record: string; index: number; why?: Replaced }>) {
      const origin = state.projects[payload.project]?.origins?.[payload.record]?.[payload.index]
      if (origin?.was) origin.why = payload.why
    },
    /** What an AI found after reading some scenes, and that they were read. */
    updatesFound(state, { payload }: In<{ updates: NoteUpdate[]; stamps?: Record<string, string> }>) {
      const project = state.projects[payload.project]
      if (!project) return
      if (payload.updates.length) project.updates = [...(project.updates ?? []), ...payload.updates]
      if (payload.stamps) project.noticed = { ...project.noticed, ...payload.stamps }
    },
    /** Takes a suggestion off the list. `refusal` keeps it from being made again. */
    updateSettled(state, { payload }: In<{ id: string; refusal?: string }>) {
      const project = state.projects[payload.project]
      if (!project) return
      project.updates = (project.updates ?? []).filter(u => u.id !== payload.id)
      if (payload.refusal) project.unwanted = [...(project.unwanted ?? []), payload.refusal].slice(-300)
    },
    /** The author's word on something in the story's record. The last one about the same thing counts. */
    ruled(state, { payload }: In<{ ruling: Ruling }>) {
      const project = state.projects[payload.project]
      if (!project) return
      const { ruling } = payload
      const same = (r: Ruling) => r.item === ruling.item && r.who === ruling.who
      project.rulings = [...(project.rulings ?? []).filter(r => !same(r)), ruling]
    },
    ruledBack(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      if (project) project.rulings = project.rulings?.filter(r => r.id !== payload.id)
    },
    /** Marks a paragraph as meant exactly as it is, or takes the mark away. Editing it takes it away too. */
    leaveSet(state, { payload }: In<{ scene: string; text: string; on: boolean }>) {
      const project = state.projects[payload.project]
      if (!project) return
      const { scene, text } = payload
      const others = (project.leave ?? []).filter(l => l.scene !== scene || l.text !== text)
      project.leave = payload.on ? [...others, { scene, text }] : others
    },
    reviewSet(state, { payload }: In<{ change: Partial<Review> }>) {
      const project = state.projects[payload.project]
      if (project) project.review = { ...(project.review ?? blankReview), ...payload.change }
    },
    issueSet(state, { payload }: In<{ id: string; status: IssueStatus }>) {
      const issue = state.projects[payload.project].issues.find(i => i.id === payload.id)
      if (issue) issue.status = payload.status
    },

    threadSet(state, { payload }: In<{ id: string; status: ThreadStatus }>) {
      const thread = state.projects[payload.project].threads.find(t => t.id === payload.id)
      if (thread) thread.status = payload.status
    },
    /** Left open on purpose, or not after all. */
    threadUnclear(state, { payload }: In<{ id: string; on: boolean }>) {
      const thread = state.projects[payload.project].threads.find(t => t.id === payload.id)
      if (thread && payload.on) thread.unclear = true
      else delete thread?.unclear
    },

    snapshotTaken(
      state,
      { payload }: In<{ scene: string; label: string; by: Snapshot['by']; ai?: Snapshot['ai']; html: string }>,
    ) {
      state.projects[payload.project].snapshots.unshift({
        id: uid('snap'),
        scene: payload.scene,
        label: payload.label,
        by: payload.by,
        ...(payload.ai && { ai: payload.ai }),
        html: payload.html,
        at: Date.now(),
      })
    },

    styleEdited(state, { payload }: In<{ change: Partial<StyleBible> }>) {
      Object.assign(state.projects[payload.project].style, payload.change)
    },
    ruleAdded(state, { payload }: In<{ text: string }>) {
      state.projects[payload.project].rules.push({ id: uid('rule'), text: payload.text, on: true })
    },
    ruleToggled(state, { payload }: In<{ id: string }>) {
      const rule = state.projects[payload.project].rules.find(r => r.id === payload.id)
      if (rule) rule.on = !rule.on
    },
    ruleRemoved(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      project.rules = project.rules.filter(r => r.id !== payload.id)
    },
    intentPut(state, { payload }: In<{ intent: Intent }>) {
      const { intents } = state.projects[payload.project]
      const index = intents.findIndex(i => i.id === payload.intent.id)
      if (index >= 0) intents[index] = payload.intent
      else intents.push(payload.intent)
    },
    intentRemoved(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      project.intents = project.intents.filter(i => i.id !== payload.id)
    },
    planPut(state, { payload }: In<{ plan: Plan }>) {
      const plans = (state.projects[payload.project].plans ??= [])
      const index = plans.findIndex(p => p.id === payload.plan.id)
      if (index >= 0) plans[index] = payload.plan
      else plans.push(payload.plan)
    },
    planRemoved(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      project.plans = project.plans?.filter(p => p.id !== payload.id)
    },
    decisionPut(state, { payload }: In<{ decision: Decision }>) {
      const { decisions } = state.projects[payload.project]
      const index = decisions.findIndex(d => d.id === payload.decision.id)
      if (index >= 0) decisions[index] = payload.decision
      else decisions.unshift(payload.decision)
    },
    /** A talk that someone from the story will remember. The oldest are forgotten first. */
    recalled(state, { payload }: In<{ talk: Recalled }>) {
      const project = state.projects[payload.project]
      const all = [...(project.recalled ?? []).filter(t => t.id !== payload.talk.id), payload.talk]
      const theirs = all.filter(t => t.who === payload.talk.who).slice(-6)
      project.recalled = all.filter(t => t.who !== payload.talk.who || theirs.includes(t))
    },
    recallDropped(state, { payload }: In<{ ids: string[] }>) {
      const project = state.projects[payload.project]
      const left = project.recalled?.filter(t => !payload.ids.includes(t.id))
      if (left?.length) project.recalled = left
      else delete project.recalled
    },
    decisionRemoved(state, { payload }: In<{ id: string }>) {
      const project = state.projects[payload.project]
      project.decisions = project.decisions.filter(d => d.id !== payload.id)
    },
  },
})

export const library = librarySlice.actions
export default librarySlice.reducer
