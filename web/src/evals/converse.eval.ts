import fs from 'fs'
import { expect, jest, test } from '@jest/globals'
import { aeloria, readsOf, told } from '@/ledger/__fixtures__/aeloria'
import { endOfChapterNo } from '@/living/known'
import { askThem, leaveMeet } from '@/living/run'
import { ask, CHAT } from '@/memory/converse'
import { ais } from '@/store/aisSlice'
import { desk } from '@/store/deskSlice'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import { reads as readings } from '@/store/readsSlice'
import store from '@/store/store'
import { corrow } from './corrow'
import { conversations } from './questions'
import type { Conversation } from './types'

/**
 * Holds every conversation once, through the app's own chat and talk, and writes down the answers. Started by
 * evals/run.py, which gives it a server of the same version. It never runs with the other tests.
 */
jest.mock('@/components/ui/toast', () => ({ notify: () => {}, notifyDone: () => {}, notifyOops: () => {} }))
const { EVAL_OUT, EVAL_VERSION, EVAL_REPEAT, EVAL_MODEL } = process.env as Record<string, string>
jest.setTimeout(4 * 60 * 60_000)

const bookOf = (c: Conversation, id: string) => {
  if (c.book === 'corrow') return corrow(id)
  const project = { ...aeloria(), id, reading: 'auto' as const, summaries: 'off' as const, current: 'c10s1' }
  return { project, reads: readsOf(project, told) }
}
const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

/** The key carries the name of the call. The meter files what was sent under it and puts in the real key. */
function name(label: string) {
  store.dispatch(ais.restored({ anthropic: { keys: [], model: EVAL_MODEL, backup: EVAL_MODEL } as never }))
  store.dispatch(ais.keyAdded('anthropic', label))
}

async function answerTo(c: Conversation, project: string, text: string): Promise<{ text: string; failed: boolean; slip?: string }> {
  if (!c.meet) {
    ask({ project, talk: CHAT }, text)
    while (Object.keys(store.getState().memory.live).length) await wait(20)
    const last = store.getState().memory.talks[project]!.find(t => t.id === CHAT)!.messages.slice(-1)[0]
    return { text: last.text.join('\n'), failed: Boolean(last.failed || last.cut) }
  }
  const story = store.getState().library.projects[project]
  const at = endOfChapterNo(story, store.getState().reads.of[project], c.meet.chapter)
  await askThem(project, { who: c.meet.who, at }, text)
  const last = store.getState().living.meet!.lines.slice(-1)[0]
  return { text: last.text, failed: Boolean(last.failed || last.cut), slip: last.slip }
}

test('the conversations', async () => {
  const done = new Set(fs.existsSync(EVAL_OUT) ? fs.readFileSync(EVAL_OUT, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).conversation) : [])
  const failed: string[] = []
  store.dispatch(memory.turned(null))
  store.dispatch(desk.prefsSet({ models: { ...store.getState().desk.prefs.models, writing: 'anthropic', analysis: 'anthropic' } } as never))
  for (const c of conversations) {
    // A conversation counts only when it is whole, because each answer rests on the ones before.
    if (done.has(c.id)) continue
    const { project, reads } = bookOf(c, `${c.id}-${EVAL_REPEAT}`)
    store.dispatch(library.projectPut(project))
    store.dispatch(readings.fetched({ project: project.id, reads }))
    leaveMeet()
    const answers = []
    for (const question of c.questions) {
      name(`${EVAL_VERSION}.${EVAL_REPEAT}.${question.id}`)
      const answer = await answerTo(c, project.id, question.ask)
      if (answer.failed) {
        failed.push(`${question.id}: ${answer.text.slice(0, 200)}`)
        break
      }
      answers.push({ question: question.id, ...answer })
    }
    if (answers.length === c.questions.length) fs.appendFileSync(EVAL_OUT, `${JSON.stringify({ conversation: c.id, version: EVAL_VERSION, repeat: Number(EVAL_REPEAT), answers })}\n`)
  }
  expect(failed).toEqual([])
})
