import type { Project, Snapshot } from '@/utils/types'
import { supabase } from './supabaseClient'

/** A story as the account has it. Its versions are rows of their own, and it only lists them. */
export type Stored = Project & { versions?: string[] }

/** Versions asked for at once, and letters sent at once. */
const ASK = 100
const SEND = 1_000_000
const PAGE = 1_000
const TOO_LONG = 60_000
const NO_STORY = '23503'

/** Takes the versions out. Any still listed but unknown here, by a tab with an older app, stay listed. */
export function lighten(story: Stored): Stored {
  const own = story.snapshots.map(s => s.id)
  const here = new Set(own)
  return { ...story, snapshots: [], versions: [...own, ...(story.versions ?? []).filter(id => !here.has(id))] }
}

/** The versions of an account's stories. */
export function versionsFor(user_id: string, mine: (story: string) => Snapshot[] | undefined) {
  const table = () => supabase.from('story_versions')
  const limit = () => AbortSignal.timeout(TOO_LONG)
  /** What the account has of each story. Only holds as long as the story there is the one last seen. */
  const there = new Map<string, Set<string>>()

  async function listed(story_id: string) {
    const ids = new Set<string>()
    for (let last = ''; ; ) {
      const { data, error } = await table()
        .select('id').match({ user_id, story_id }).gt('id', last).order('id').limit(PAGE).abortSignal(limit())
      if (error) throw error
      data.forEach(row => ids.add(row.id))
      // Missing some only means they are sent again.
      if (data.length < PAGE) return ids
      last = data[data.length - 1].id
    }
  }

  return {
    forget: (story: string) => void there.delete(story),

    /** Sends what the account doesn't have. False when the story is gone there. */
    async send({ id: story_id, snapshots }: Project) {
      if (!snapshots.length) return true
      const has = there.get(story_id) ?? (await listed(story_id))
      there.set(story_id, has)
      const left = snapshots.filter(s => !has.has(s.id))
      while (left.length) {
        const some: Snapshot[] = []
        for (let size = 0; left.length && some.length < ASK && size < SEND; ) {
          const next = left.shift()!
          size += next.html.length
          some.push(next)
        }
        const { error } = await table()
          .upsert(some.map(version => ({ user_id, story_id, id: version.id, version })), {
            onConflict: 'user_id,story_id,id',
            ignoreDuplicates: true,
          })
          .abortSignal(limit())
        if (error?.code === NO_STORY) return false
        if (error) throw error
        some.forEach(s => has.add(s.id))
      }
      return true
    },

    /** Puts the versions back into a story, asking only for those this browser doesn't have. */
    async join({ versions, ...story }: Stored): Promise<Project> {
      there.delete(story.id)
      if (!versions) return story
      const found = new Map((mine(story.id) ?? []).map(s => [s.id, s]))
      // An app from before this table may have added some in the old way.
      story.snapshots.forEach(s => found.set(s.id, s))
      const lacking = versions.filter(id => !found.has(id))
      for (let i = 0; i < lacking.length; i += ASK) {
        const { data, error } = await table()
          .select('id, version').match({ user_id, story_id: story.id }).in('id', lacking.slice(i, i + ASK)).abortSignal(limit())
        if (error) throw error
        data.forEach(row => found.set(row.id, row.version as Snapshot))
      }
      const ids = new Set([...story.snapshots.map(s => s.id), ...versions])
      const snapshots = [...ids].flatMap(id => found.get(id) ?? [])
      if (snapshots.length < ids.size) console.error(`${ids.size - snapshots.length} versions are missing from the account`)
      return { ...story, snapshots }
    },
  }
}
