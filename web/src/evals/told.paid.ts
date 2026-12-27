import fs from 'fs'
import { expect, jest, test } from '@jest/globals'
import { aeloria, readsOf, told as record } from '@/ledger/__fixtures__/aeloria'
import { ask, CHAT } from '@/memory/converse'
import { ais } from '@/store/aisSlice'
import { desk } from '@/store/deskSlice'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import { reads as readings } from '@/store/readsSlice'
import store from '@/store/store'
import type { AiId } from '@/utils/ais'
import type { Message } from '@/utils/types'
import { messages, type Told } from './told'

/**
 * Tells a real AI things about a story, and counts whether it noticed what it should, asked where it had to, and
 * made nothing up. It costs money and never runs with the other tests. See docs/story-memory.md.
 */
jest.mock('@/components/ui/toast', () => ({ notify: () => {}, notifyDone: () => {}, notifyOops: () => {} }))
const { TOLD_AI = 'anthropic', TOLD_KEY = '', TOLD_ONLY, TOLD_OUT } = process.env as Record<string, string | undefined>
jest.setTimeout(60 * 60_000)

const rests = async () => {
  const { live, looking } = store.getState().memory
  if (Object.keys(live).length || Object.keys(looking).length) {
    await new Promise(done => setTimeout(done, 50))
    return rests()
  }
}
async function say(project: string, text: string): Promise<Message> {
  ask({ project, talk: CHAT }, text)
  await rests()
  // What was told is taken up a moment after the answer.
  await new Promise(done => setTimeout(done, 200))
  await rests()
  return store.getState().memory.talks[project]!.find(t => t.id === CHAT)!.messages.slice(-1)[0]
}

/** What is wrong with the card. Nothing, when it is as it should be. */
function faults(t: Told, { found, failed, text }: Message, changed: boolean): string[] {
  if (failed) return [`No answer: ${text.join(' ')}`]
  const all = JSON.stringify([found?.proposals ?? [], found?.saved ?? []])
  const said = found && found.state !== 'nothing'
  const asked = found?.asks?.length || found?.proposals?.some(p => p.verdict === 'unsure' || p.conflicts.length)
  return [
    ...(t.card !== 'saved' && changed ? ['It changed the story without a yes'] : []),
    ...(t.card === 'none' && said ? ['It offered to save something'] : []),
    ...(t.card !== 'none' && !said ? ['It noticed nothing'] : []),
    ...(found?.problem ? [found.problem] : []),
    ...(t.card === 'ask' && !asked ? ['It didn’t ask what was meant'] : []),
    ...(t.card === 'idea' && found?.proposals?.some(p => p.standing === 'confirmed') ? ['It took an idea for a fact'] : []),
    ...(t.card === 'saved' && found?.state !== 'saved' ? ['It wasn’t saved'] : []),
    ...(said ? [
      ...(t.has ?? []).filter(r => !r.test(all)).map(r => `Missing: ${r}`),
      ...(t.kinds ?? []).filter(k => ![...(found.proposals ?? []), ...(found.saved ?? [])].some(p => p.kind === k)).map(k => `No ${k}`),
      ...(t.never ?? []).filter(r => r.test(all)).map(r => `Made up: ${r}`),
    ] : []),
  ]
}

test('what the author tells', async () => {
  store.dispatch(memory.turned(null))
  store.dispatch(ais.restored({}))
  store.dispatch(ais.keyAdded(TOLD_AI as AiId, TOLD_KEY))
  store.dispatch(desk.prefsSet({ models: { ...store.getState().desk.prefs.models, writing: TOLD_AI, analysis: TOLD_AI } } as never))
  const results: { id: string; faults: string[]; found: unknown }[] = []
  for (const t of messages.filter(m => !TOLD_ONLY || TOLD_ONLY.split(',').includes(m.id))) {
    const project = { ...aeloria(), id: `told-${t.id}`, reading: 'off' as const, summaries: 'off' as const, current: 'c10s1' }
    store.dispatch(library.projectPut(project))
    store.dispatch(readings.fetched({ project: project.id, reads: readsOf(project, record) }))
    for (const b of t.before ?? []) await say(project.id, b)
    const before = store.getState().library.projects[project.id]
    const last = await say(project.id, t.say)
    // “Save that” can also be the answer to the card before it.
    const cards = store.getState().memory.talks[project.id]!.find(x => x.id === CHAT)!.messages.filter(m => m.found)
    const shown = t.card === 'saved' && !last.found ? { ...last, found: cards.slice(-1)[0]?.found } : last
    results.push({ id: t.id, faults: faults(t, shown, store.getState().library.projects[project.id] !== before), found: shown.found })
  }
  if (TOLD_OUT) fs.writeFileSync(TOLD_OUT, JSON.stringify(results, null, 2))
  const bad = results.filter(r => r.faults.length)
  console.info(`${results.length - bad.length} of ${results.length} are right`)
  expect(bad.map(r => `${r.id}: ${r.faults.join('; ')}`)).toEqual([])
})
