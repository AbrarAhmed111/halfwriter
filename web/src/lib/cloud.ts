import type { Cloud } from '@/store/sync'
import { supabase } from './supabaseClient'

/** Stories asked for at once. Keeps the address short and replies small. */
const BATCH = 20
const TOO_LONG = 60_000
const TAKEN = '23505'

/**
 * The signed-in writer's rows. Naming the writer in every call means a request that
 * outlives a sign-out can't touch the next account.
 */
export function cloudFor(user_id: string): Cloud {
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
        rows.push(...data)
      }
      return rows
    },
    async write(story, rev, was) {
      if (!was) {
        const { error } = await table()
          .insert({ user_id, id: story.id, rev, story })
          .abortSignal(limit())
        if (error && error.code !== TAKEN) throw error
        return !error
      }
      const { data, error } = await table()
        .update({ rev, story })
        .match({ user_id, id: story.id, rev: was })
        .select('id')
        .abortSignal(limit())
      if (error) throw error
      return data.length > 0
    },
    async remove(id, was) {
      const { error } = await table()
        .delete()
        .match({ user_id, id, rev: was })
        .abortSignal(limit())
      if (error) throw error
    },
  }
}
