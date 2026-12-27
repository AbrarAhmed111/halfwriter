import store from '@/store/store'
import { relatedBooks } from '@/store/series'
import type { Project } from '@/utils/types'
import type { Gathered, Need, Search } from './gather'

/** What the record of the story says about a question, for an author who had it read. It is never sent for lines of the book. */
async function recorded(project: Project, need: Omit<Need, 'off'>, found: Gathered): Promise<Gathered> {
  if (project.reading !== 'auto' || !['chat', 'plan', 'check'].includes(need.job)) return found
  try {
    const [{ loadReads, readsOf }, { recordFor }] = await Promise.all([import('@/ledger/run'), import('@/ledger/brief')])
    await loadReads(project.id)
    const text = recordFor(project, readsOf(project.id), need.ask ?? need.text)
    if (!text) return found
    const piece = { id: 'record', name: 'Who knows what and since when, as the pages have it', text, tier: 'found' as const, score: 0.96 }
    return { ...found, pieces: [...found.pieces.slice(0, 299), piece], why: { ...found.why, record: 'It says who knows what' } }
  } catch (error) {
    // The question can be answered without it.
    console.error('The record of the story couldn’t be used:', error)
    return found
  }
}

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
  const found = await gather(
    project,
    { ...need, off: state.desk.prefs.contextOff },
    searchIn(project),
    talks.flatMap(t => rememberTalk(t, project.entities)),
    relatedBooks(project, state.library.projects),
  )
  return recorded(project, need, found)
}
