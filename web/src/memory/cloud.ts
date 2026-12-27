import { supabase } from '@/lib/supabaseClient'
import type { Run } from '@/store/memorySlice'
import type { TalkCloud } from '@/store/talks'
import type { Message } from '@/utils/types'
import type { Chunk, Link } from './chunks'
import type { Hit } from './gather'

const TOO_LONG = 60_000
/** The most rows the account hands over at once. */
const PAGE = 1_000
const BATCH = 200
const TAKEN = '23505'

const limit = (ms = TOO_LONG) => AbortSignal.timeout(ms)
const parts = <T,>(all: T[], size: number) =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size))

export interface Known {
  stamp: string
  /** The model its meaning was made with. */
  by: string | null
}

/** A signed-in writer's Story Memory. Naming the writer in every call keeps a late one off the next account. */
export function memoryCloud(user_id: string) {
  return {
    async known(story_id: string) {
      const known = new Map<string, Known>()
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('story_memory')
          .select('id, stamp, embedded_by')
          .match({ user_id, story_id })
          .order('id')
          .range(from, from + PAGE - 1)
          .abortSignal(limit())
        if (error) throw error
        data.forEach(r => known.set(r.id, { stamp: r.stamp, by: r.embedded_by }))
        if (data.length < PAGE) return known
      }
    },
    /** Says what each piece still means, because the database forgets that only when the words changed. */
    async put(story_id: string, chunks: Chunk[]) {
      const by = new Map<string, string | null>()
      for (const some of parts(chunks, BATCH)) {
        const { data, error } = await supabase
          .from('story_memory')
          .upsert(some.map(({ first, last, pastOnly: _, ...c }) => ({
            chapter: null, scene: null, reveal: null, ...c, user_id, story_id,
            first_paragraph: first ?? null, last_paragraph: last ?? null,
          })))
          .select('id, embedded_by')
          .abortSignal(limit())
        if (error) throw error
        data.forEach(r => by.set(r.id, r.embedded_by))
      }
      return by
    },
    async drop(story_id: string, ids: string[]) {
      // Ids travel in the address, which can't be long.
      for (const some of parts(ids, 50)) {
        const { error } = await supabase
          .from('story_memory').delete().match({ user_id, story_id }).in('id', some).abortSignal(limit())
        if (error) throw error
      }
    },
    /** There are few, and which one changed is hard to say, so all of them are replaced. */
    async tie(story_id: string, links: Link[]) {
      const rows = links.map(l => ({ user_id, story_id, from_id: l.from, to_id: l.to, kind: l.kind, note: l.note }))
      const { error } = await supabase.from('story_links').delete().match({ user_id, story_id }).abortSignal(limit())
      if (error) throw error
      for (const some of parts(rows, BATCH)) {
        const { error } = await supabase.from('story_links').upsert(some).abortSignal(limit())
        if (error) throw error
      }
    },
    /** How many were stored. Fewer than sent means some of the texts have changed since. */
    async mean(story: string, model: string, items: { id: string; stamp: string; embedding: string }[]) {
      const { data, error } = await supabase.rpc('save_meanings', { story, model, items }).abortSignal(limit())
      if (error) throw error
      return data as number
    },
    async find(ask: {
      story: string; ask: string; people: string[]; kinds: string[] | null; near: number | null
      meaning: string | null; model: string | null; most: number
    }): Promise<Hit[]> {
      const { data, error } = await supabase.rpc('find_memory', ask).abortSignal(limit(8_000))
      if (error) throw error
      return data
    },
    async log(story_id: string, run: Omit<Run, 'at' | 'budget' | 'window' | 'left'>) {
      const { error } = await supabase.from('ai_usage').insert({
        user_id, story_id, job: run.job, provider: run.provider, model: run.model,
        input_tokens: run.input, output_tokens: run.output, cached_tokens: run.cached,
        context_tokens: run.context, saved_tokens: run.saved, relevance: run.relevance, cost_usd: run.cost,
        written_tokens: run.written, outcome: run.outcome, tries: run.tries, first_ms: run.firstMs, total_ms: run.totalMs,
        picked: run.sent.map(({ id, tokens, short }) => ({ id, tokens, short })),
      })
      if (error) throw error
    },
    /** The last thousand answers, newest first. */
    async usage(story_id: string) {
      const { data, error } = await supabase
        .from('ai_usage')
        .select('job, model, input_tokens, output_tokens, cached_tokens, context_tokens, saved_tokens, cost_usd')
        .match({ user_id, story_id })
        .order('at', { ascending: false })
        .limit(PAGE)
        .abortSignal(limit())
      if (error) throw error
      return data.map(r => ({
        job: r.job as string, model: r.model as string, input: r.input_tokens as number, output: r.output_tokens as number,
        cached: r.cached_tokens as number, context: r.context_tokens as number, saved: r.saved_tokens as number,
        cost: r.cost_usd === null ? null : Number(r.cost_usd),
      }))
    },
  }
}

export function talkCloud(user_id: string): TalkCloud {
  const table = () => supabase.from('story_talks')
  return {
    async list() {
      const rows: { story: string; id: string; at: string }[] = []
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await table()
          .select('story_id, id, updated_at').eq('user_id', user_id).order('story_id').order('id')
          .range(from, from + PAGE - 1).abortSignal(limit())
        if (error) throw error
        rows.push(...data.map(r => ({ story: r.story_id, id: r.id, at: r.updated_at })))
        if (data.length < PAGE) return rows
      }
    },
    async read(story_id, ids) {
      const rows = []
      for (const some of parts(ids, 20)) {
        const { data, error } = await table()
          .select('id, title, messages, updated_at').match({ user_id, story_id }).in('id', some).abortSignal(limit())
        if (error) throw error
        rows.push(...data)
      }
      return rows.map(r => ({
        talk: { id: r.id, title: r.title, messages: r.messages as Message[], at: Date.parse(r.updated_at) },
        at: r.updated_at,
      }))
    },
    async write(story_id, talk, was) {
      const row = { title: talk.title.slice(0, 200), messages: talk.messages, updated_at: new Date().toISOString() }
      if (!was) {
        const { data, error } = await table()
          .insert({ user_id, story_id, id: talk.id, ...row }).select('updated_at').abortSignal(limit())
        if (error && error.code !== TAKEN) throw error
        return data?.[0]?.updated_at ?? null
      }
      const { data, error } = await table()
        .update(row).match({ user_id, story_id, id: talk.id, updated_at: was }).select('updated_at').abortSignal(limit())
      if (error) throw error
      return data[0]?.updated_at ?? null
    },
    async remove(story_id, id) {
      const { error } = await table().delete().match({ user_id, story_id, id }).abortSignal(limit())
      if (error) throw error
    },
  }
}
