import type { Cloud } from '@/store/sync'
import type { Snapshot } from '@/utils/types'
import { supabase } from './supabaseClient'
import { lighten, versionsFor } from './versions'

/** Stories asked for at once. Keeps the address short and replies small. */
const BATCH = 20
const TOO_LONG = 60_000
const TAKEN = '23505'

/**
 * The signed-in writer's rows. Naming the writer in every call means a request that
 * outlives a sign-out can't touch the next account. `mine` gives the versions of a story that are here already.
 */
export function cloudFor(user_id: string, mine: (story: string) => Snapshot[] | undefined = () => undefined): Cloud {
  const versions = versionsFor(user_id, mine)
  const table = () => supabase.from('stories')
  const limit = () => AbortSignal.timeout(TOO_LONG)
  return {
    async list() {
      const { data, error } = await table()
        .select('id, rev')
        .eq('user_id', user_id)
        .abortSignal(limit())
      if (error) throw error
      return data
    },
    async read(ids) {
      const rows = []
      for (let i = 0; i < ids.length; i += BATCH) {
        const { data, error } = await table()
          .select('id, rev, story')
          .eq('user_id', user_id)
          .in('id', ids.slice(i, i + BATCH))
          .abortSignal(limit())
        if (error) throw error
        rows.push(...(await Promise.all(data.map(async row => ({ ...row, story: await versions.join(row.story) })))))
      }
      return rows
    },
    async write(story, rev, was) {
      if (!was) {
        // Whole, so no other device can see it without its versions. They move out when it is next saved.
        versions.forget(story.id)
        const { error } = await table()
          .insert({ user_id, id: story.id, rev, story })
          .abortSignal(limit())
        if (error && error.code !== TAKEN) throw error
        return !error
      }
      // First, so the story never lists one that isn't there.
      if (!(await versions.send(story))) return false
      const { data, error } = await table()
        .update({ rev, story: lighten(story) })
        .match({ user_id, id: story.id, rev: was })
        .select('id')
        .abortSignal(limit())
      if (error) throw error
      return data.length > 0
    },
    async remove(id, was) {
      versions.forget(id)
      const { error } = await table()
        .delete()
        .match({ user_id, id, rev: was })
        .abortSignal(limit())
      if (error) throw error
    },
  }
}
