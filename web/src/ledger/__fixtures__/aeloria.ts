import { novel } from '@/memory/__fixtures__/story'
import { stampOf } from '@/memory/chunks'
import { toHtml } from '@/utils/text'
import type { Chapter, Entity, Project } from '@/utils/types'
import type { Item, Learnt, Feeling, Reads, SceneRead } from '../types'

/**
 * Aeloria is from Araivel. Readers find out in chapter 9, and she dies in chapter 6. One scene for each chapter,
 * so chapter 4 is scene c4s1.
 */
export const pages: Record<number, string[]> = {
  1: ['Aeloria poured wine for Nevare and said nothing of home.', 'Everyone knows that the river Sul runs north.'],
  2: ['Aeloria swore to Nevare that she was born in the capital.', 'Oren listened at the door.'],
  3: ['Nevare read the letter alone and went pale.', 'She burned it.'],
  4: ['Aeloria laughed for the first time in weeks.', 'She trusted Nevare now.', 'Aeloria believed that Oren had saved her horse.'],
  5: ['Oren confessed that he had sold the horse.', 'Aeloria turned away from Oren in disgust.', 'Far off, the queen signed the warrant.'],
  6: ['The blade took Aeloria on the bridge.', 'Nevare held her until it was over.'],
  7: ['As a girl Aeloria climbed the glass stairs with her sister.', 'Her sister fell.'],
  8: ['The letter had named the king as Nevare’s father.', 'Nevare had carried that since the day she burned it.'],
  9: ['Aeloria had come from Araivel, the drowned city.', 'She had fled the night the sea came in.'],
  10: ['Nevare learned at last where Aeloria had come from.', 'A bell rang for the dead.'],
}
export const at = (chapter: number, edge: 'start' | 'end' = 'end') => ({ scene: `c${chapter}s1`, edge })

const person = (id: string, name: string, more: Partial<Entity> = {}): Entity => ({ ...novel().entities[0], id, name, relationships: [], wants: undefined, summary: '', aliases: [], ...more })

export function aeloria(text: Record<number, string[]> = pages): Project {
  const base = novel()
  const blank = base.parts[0].chapters[0]
  const chapters = Object.entries(text).map(([n, lines]) => ({
    ...blank, id: `c${n}`, title: `Chapter ${n}`, summary: '',
    scenes: [{ ...blank.scenes[0], id: `c${n}s1`, title: `Scene ${n}`, html: toHtml(lines), words: 20, who: [] }],
  }) as Chapter)
  return {
    ...base, id: 'heaven', title: 'A Path to Heaven', parts: [{ ...base.parts[0], chapters }], current: 'c1s1', planned: 10,
    entities: [person('aeloria', 'Aeloria', { aliases: ['the Grey Lady'] }), person('nevare', 'Nevare'), person('oren', 'Oren')],
    plans: [], facts: [], events: [], intents: [], threads: [], overview: undefined,
  }
}

type Some<T> = Partial<T> & { quote: string }
export const event = (id: string, text: string, more: Some<Item>): Item => ({
  id, kind: 'event', text, about: [], present: [], time: 'now', ends: [], truth: 'true', self: false, common: false, ...more,
})
export const fact = (id: string, text: string, more: Some<Item>): Item => ({ ...event(id, text, more), kind: 'fact' })
export const learnt = (id: string, who: string, text: string, more: Some<Learnt>): Learnt => ({
  id, who, text, how: 'told', stance: 'knows', hides: false, time: 'now', ...more,
})
export const feels = (id: string, who: string, text: string, more: Some<Feeling>): Feeling => ({ id, who, text, because: '', ...more })

type Told = Partial<Pick<SceneRead, 'time' | 'pov' | 'here' | 'items' | 'learnt' | 'feelings'>>
export const did = (...who: string[]) => who.map(w => ({ who: w, as: 'did' as const }))

/** What an AI noted down about each scene, as the pages stand in this story. */
export function readsOf(project: Project, told: Record<number, Told>): Reads {
  return Object.fromEntries(project.parts[0].chapters.flatMap(c => c.scenes).map((s, i) => [s.id, {
    scene: s.id, stamp: stampOf(s.html), at: 0, time: 'now', here: [], items: [], learnt: [], feelings: [], summary: '', ...told[i + 1],
  } satisfies SceneRead]))
}

export const told: Record<number, Told> = {
  1: {
    here: did('aeloria', 'nevare'),
    items: [
      event('wine', 'Aeloria poured wine for Nevare', { about: ['aeloria', 'nevare'], present: did('aeloria', 'nevare'), quote: 'Aeloria poured wine for Nevare' }),
      fact('sul', 'The river Sul runs north', { common: true, time: 'past', quote: 'the river Sul runs north' }),
    ],
  },
  2: {
    here: [...did('aeloria', 'nevare'), { who: 'oren', as: 'heard' }],
    items: [fact('capital', 'Aeloria was born in the capital', { about: ['aeloria'], truth: 'claimed', by: 'aeloria', time: 'past', quote: 'she was born in the capital' })],
  },
  3: { here: did('nevare'), items: [event('burned', 'Nevare read a letter and burned it', { about: ['nevare'], present: did('nevare'), quote: 'She burned it.' })] },
  4: {
    here: did('aeloria', 'nevare'),
    learnt: [learnt('horse-wrong', 'aeloria', 'Oren saved her horse', { stance: 'believes', wrong: true, quote: 'Oren had saved her horse' })],
    feelings: [
      feels('glad', 'aeloria', 'light-hearted', { quote: 'Aeloria laughed for the first time' }),
      feels('trust', 'aeloria', 'trusts her', { to: 'nevare', quote: 'She trusted Nevare now.' }),
      feels('likes', 'aeloria', 'grateful to him', { to: 'oren', quote: 'Oren had saved her horse' }),
    ],
  },
  5: {
    here: did('aeloria', 'oren'),
    items: [
      event('sold', 'Oren sold the horse', { about: ['oren'], present: did('oren'), time: 'earlier', quote: 'he had sold the horse' }),
      event('warrant', 'The queen signed a warrant for Aeloria', { about: ['aeloria'], present: [], quote: 'the queen signed the warrant' }),
    ],
    learnt: [learnt('horse-right', 'aeloria', 'Oren sold the horse', { item: 'sold', by: 'oren', corrects: 'Oren saved her horse', quote: 'he had sold the horse' })],
    feelings: [
      feels('disgust', 'aeloria', 'disgusted', { quote: 'turned away from Oren in disgust' }),
      feels('scorn', 'aeloria', 'despises him', { to: 'oren', quote: 'turned away from Oren in disgust' }),
    ],
  },
  6: {
    here: did('aeloria', 'nevare'),
    items: [event('death', 'Aeloria is killed on the bridge', { about: ['aeloria'], present: did('aeloria', 'nevare'), ends: ['aeloria'], quote: 'The blade took Aeloria on the bridge' })],
  },
  7: {
    time: 'past', here: did('aeloria'),
    items: [event('stairs', 'Aeloria climbed the glass stairs with her sister, who fell', { about: ['aeloria'], present: did('aeloria'), quote: 'climbed the glass stairs' })],
  },
  8: {
    here: did('nevare'),
    items: [fact('king', 'The king is Nevare’s father', { about: ['nevare'], time: 'past', quote: 'named the king as Nevare’s father' })],
    learnt: [learnt('letter', 'nevare', 'The king is their father', { item: 'king', how: 'read', since: 'c3s1', hides: true, quote: 'had carried that since the day' })],
  },
  9: {
    items: [
      fact('araivel', 'Aeloria is from Araivel, the drowned city', { about: ['aeloria'], self: true, time: 'past', quote: 'Aeloria had come from Araivel' }),
      event('fled', 'Aeloria fled Araivel the night the sea came in', { about: ['aeloria'], present: did('aeloria'), time: 'past', quote: 'She had fled the night the sea came in' }),
    ],
  },
  10: {
    here: did('nevare'),
    items: [event('bell', 'A bell rings for the dead', { present: did('nevare'), quote: 'A bell rang for the dead' })],
    learnt: [learnt('where', 'nevare', 'Aeloria is from Araivel', { item: 'araivel', quote: 'learned at last where Aeloria had come from' })],
  },
}
