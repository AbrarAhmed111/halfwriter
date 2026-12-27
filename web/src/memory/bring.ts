import store from '@/store/store'
import { relatedBooks } from '@/store/series'
import type { Project } from '@/utils/types'
import type { Gathered, Need, Search } from './gather'

/** Searching by meaning, for a writer who turned it on. Everything else is found here in the browser. */
function searchIn(project: Project): Search | undefined {
  const { owner } = store.getState().memory
  if (!owner || !store.getState().desk.prefs.meaning) return
  return async ({ text, people, kinds, near }) => {
    const [{ meaningModel, meaningOf }, { memoryCloud }] = await Promise.all([import('./embed'), import('./cloud')])
    const model = meaningModel()
    const meaning = model && (await meaningOf(text, model, AbortSignal.timeout(5_000)))
    if (!meaning) return []
    return memoryCloud(owner).find({ story: project.id, ask: text.slice(0, 2_000), people, kinds, near, meaning, model, most: 60 })
  }
}

/** What the story knows that matters to a piece of work. Loaded when first needed, so the page opens without it. */
export async function bring(project: Project, need: Omit<Need, 'off'>): Promise<Gathered> {
  const { gather } = await import('./gather')
  const state = store.getState()
  // The chat beside the page only looks back at itself. Planning may draw on every conversation.
  const talks = (state.memory.talks[project.id] ?? []).filter(t => need.job === 'plan' || (need.job === 'chat' && t.id === need.talk?.id))
  const { rememberTalk } = await import('./chunks')
  return gather(
    project,
    { ...need, off: state.desk.prefs.contextOff },
    searchIn(project),
    talks.flatMap(t => rememberTalk(t, project.entities)),
    relatedBooks(project, state.library.projects),
  )
}
