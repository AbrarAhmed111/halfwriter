import { proseStamp } from '@/check/run'
import { emptyProject } from '@/data'
import type { Item, Learnt, SceneRead } from '@/ledger/types'
import { wordsStamp } from '@/memory/chunks'
import { SAMPLE } from '@/utils/storage'
import { countWords, scenesOf, toHtml } from '@/utils/text'
import type { Entity, Project } from '@/utils/types'

/**
 * A short story with everything filled in, so that a writer can see what the app does before connecting an AI. Readers
 * learn in chapter 4 that Jory lived, and Wren in chapter 6. Hester knows from chapter 4 and keeps it from her. Two
 * mistakes are planted: Wren can't swim and then does, and Tomas knows something nobody told him.
 */
const pages = [
  {
    title: 'Low water',
    place: 'The quay',
    who: ['wren', 'tomas'],
    summary: 'Tomas Reed comes to Marrow Quay on the last ferry of the day. Wren notices that he never looks at the water.',
    text: [
      'The last ferry of the day had one passenger, and he sat with his back to the river.',
      'Wren Calloway poled them over the shallows and watched him hold his coat shut with both hands. “You can look,” she said. “It doesn’t bite at low water.”',
      '“And at high water?”',
      '“Then I go home.” She had never learned to swim, and she saw no shame in it. A ferrywoman who kept her feet dry had no need to.',
      'He laughed, but he did not turn around. He gave his name as Tomas Reed, and said that he had come to teach at the school.',
    ],
  },
  {
    title: 'The empty chair',
    place: 'The inn',
    who: ['hester', 'tomas', 'silas'],
    summary: 'Hester tells Tomas how her nephew Jory drowned ten years ago. Silas hears it and leaves his drink.',
    text: [
      'There were six chairs at the long table, and Hester laid five places.',
      '“That one is Jory’s,” she said, when Tomas put his hand on the sixth. “My nephew. Wren’s brother. He drowned in the March storm, ten years ago. They found his boat and nothing else.”',
      'Tomas took his hand away as if the wood were hot.',
      'By the fire, Silas Crane stood up. He had kept the harbour for thirty years, and nobody had ever seen him leave a full glass. He left one now.',
    ],
  },
  {
    title: 'The whistle',
    place: 'The inn',
    who: ['wren'],
    summary: 'Wren finds her dead brother’s whistle in Tomas’s coat. She puts it back and tells nobody.',
    text: [
      'The coat had slipped from its hook, and Wren picked it up because nobody else would.',
      'Something fell out and rolled under the bench. It was a brass whistle with a dent in its side. She had made that dent herself, with a hammer, when she was seven and Jory would not stop blowing it.',
      'She sat on the floor for as long as it takes a kettle to boil.',
      'Then she put the whistle back into the pocket, hung up the coat, and told nobody.',
    ],
  },
  {
    title: 'What Silas saw',
    place: 'The harbour office',
    who: ['silas', 'hester'],
    summary: 'Silas tells Hester that Jory rowed ashore alive that night and paid him to keep quiet. Hester decides that Wren must not know.',
    text: [
      '“He rowed ashore,” said Silas. “That night, past the point, alive as you are. He gave me eleven pounds to say I had seen nothing.”',
      'Hester did not sit down. Outside, somebody was dragging a boat over the stones.',
      '“Ten years,” she said. “She has laid flowers on that water for ten years.”',
      '“Will you tell her?”',
      '“No,” said Hester. “And neither will you.”',
    ],
  },
  {
    title: 'The rope',
    place: 'The river',
    who: ['wren', 'tomas'],
    summary: 'The ferry breaks loose, and Wren swims after it. Tomas tells her to ask Silas about the night of the storm.',
    text: [
      'The rope went at noon with a sound like a slammed door, and the ferry turned its side to the current.',
      'Wren was in the water before Tomas had found his voice. She swam the way she had swum every summer as a girl, low and fast, and she had the rope in her teeth when she came up.',
      'He pulled her out by the collar. They lay on the mud and breathed.',
      '“Ask Silas,” he said at last, to the sky. “He was on the quay, the night of the storm. Ask him what he saw.”',
    ],
  },
  {
    title: 'High water',
    place: 'The quay',
    who: ['wren', 'tomas'],
    summary: 'Tomas tells Wren that Jory is alive in the north and sent him with the whistle. She asks who else knew.',
    text: [
      'She put out her hand, and he laid the whistle in it. Neither of them had mentioned it before.',
      '“He’s alive,” said Tomas. “We taught at the same school, up in the north. He asked me to see whether you were well. He asked me not to say who was asking.”',
      'The river had come up over the second step. Wren watched it reach for the third.',
      '“Why did he go?”',
      '“He never told me that.”',
      'She closed her fingers over the dent. “Then tell me something else,” she said. “Who here knew?”',
    ],
  },
]
const sceneId = (chapter: number) => `${SAMPLE}-c${chapter}s1`

const person = (id: string, name: string, role: string, summary: string, appears: number[], more: Partial<Entity> = {}): Entity =>
  ({ id, kind: 'character', name, aliases: [], role, summary, traits: [], appears, ...more })

/** The story as it lands on the shelf, with its notes, its timeline and what a check found. */
export function sampleStory(now = Date.now()): Project {
  const project: Project = {
    ...emptyProject(SAMPLE, 'The Last Ferry', 'Mystery', now),
    target: 7_500,
    planned: 10,
    current: sceneId(6),
    parts: [{
      id: `${SAMPLE}-p1`,
      title: 'Part one',
      chapters: pages.map((p, i) => ({
        id: `${SAMPLE}-c${i + 1}`,
        title: p.title,
        summary: p.summary,
        goal: 800,
        scenes: [{
          id: sceneId(i + 1), title: 'Scene 1', html: toHtml(p.text), words: countWords(p.text.join('\n')),
          place: p.place, who: p.who, when: '', status: i < 4 ? 'done' as const : 'drafting' as const,
        }],
      })),
    }],
    entities: [
      person('wren', 'Wren Calloway', 'Ferrywoman', 'Runs the ferry at Marrow Quay, as her brother did before her.', [1, 2, 3, 4, 5, 6], {
        aliases: ['Wren'], traits: ['Dry', 'Stubborn', 'Notices everything'],
        past: 'Her brother Jory was lost in the March storm when she was sixteen.',
        wants: 'To know what happened to Jory.', speech: 'Short sentences. Jokes when something hurts.',
        relationships: [{ to: 'hester', verb: 'trusts', since: 'Always' }, { to: 'jory', verb: 'misses', since: 'The storm' }],
      }),
      person('tomas', 'Tomas Reed', 'Schoolteacher', 'New in Marrow Quay. Carries something that isn’t his.', [1, 2, 3, 5, 6], {
        aliases: ['Tomas'], traits: ['Kind', 'Afraid of water'], wants: 'To keep a promise and still be honest.',
        speech: 'Careful. Stops before the part that matters.',
        relationships: [{ to: 'jory', verb: 'made a promise to', since: 'Before the story' }],
      }),
      person('hester', 'Hester Calloway', 'Innkeeper', 'Raised Wren and Jory, and still lays the table for both.', [2, 4], {
        aliases: ['Hester'], traits: ['Warm', 'Decides for others'], wants: 'To spare Wren a second loss.', speech: 'Plain, with no room for an answer.',
        relationships: [{ to: 'wren', verb: 'protects', since: 'Always' }],
      }),
      person('silas', 'Silas Crane', 'Harbour keeper', 'Has kept the harbour for thirty years and a secret for ten.', [2, 4, 5], {
        aliases: ['Silas'], traits: ['Guilty', 'Quiet'], speech: 'Says things once.',
      }),
      person('jory', 'Jory Calloway', 'Wren’s brother', 'Lost in the March storm, ten years before the story.', [2, 3], { aliases: ['Jory'] }),
      { id: 'quay', kind: 'location', name: 'Marrow Quay', aliases: [], role: 'River harbour', summary: 'An inn, a school, and a ferry that stops at high water.', traits: [], appears: [] },
      { id: 'whistle', kind: 'item', name: 'The brass whistle', aliases: ['whistle'], role: 'Jory’s', summary: 'Has a dent that Wren made when she was seven.', traits: [], appears: [3, 6] },
    ],
    events: [
      { id: 'storm', title: 'The March storm', detail: 'Jory’s boat is found empty.', year: 1912, day: 'In March', chapter: 2, who: ['jory', 'silas'], place: 'The river' },
      { id: 'arrives', title: 'Tomas arrives', detail: 'On the last ferry of the day.', year: 1922, day: '', chapter: 1, who: ['tomas', 'wren'], place: 'The quay' },
      { id: 'finds', title: 'Wren finds the whistle', detail: 'She tells nobody.', day: '', chapter: 3, who: ['wren'], place: 'The inn' },
      { id: 'confesses', title: 'Silas confesses to Hester', detail: 'Jory lived, and paid him to keep quiet.', day: '', chapter: 4, who: ['silas', 'hester'], place: 'The harbour office' },
      { id: 'loose', title: 'The ferry breaks loose', detail: '', day: '', chapter: 5, who: ['wren', 'tomas'], place: 'The river' },
      { id: 'truth', title: 'Wren learns that Jory is alive', detail: '', day: '', chapter: 6, who: ['wren', 'tomas'], place: 'The quay', because: 'finds' },
    ],
    threads: [
      {
        id: 'who-knew', name: 'Who else knew?', question: 'Will Wren find out that Hester kept it from her?', status: 'unresolved', note: '',
        beats: [{ chapter: 4, text: 'Hester decides not to tell her' }, { chapter: 6, text: 'Wren asks who knew' }],
      },
      {
        id: 'why-left', name: 'Why Jory left', question: 'What made him let his sister think he was dead?', status: 'unresolved', note: '',
        beats: [{ chapter: 4, text: 'He paid Silas to keep quiet' }, { chapter: 6, text: 'Tomas doesn’t know either' }],
      },
      {
        id: 'the-whistle', name: 'The whistle in the coat', question: 'How did Tomas come by it?', status: 'resolved', note: '',
        beats: [{ chapter: 3, text: 'Wren finds it and puts it back' }, { chapter: 6, text: 'Jory gave it to him' }],
      },
    ],
    issues: [{
      id: 'swims', kind: 'Character', status: 'open', title: 'Wren can’t swim, and then she does',
      why: 'In chapter 1 she never learned to. In chapter 5 she swims as she did every summer as a girl.',
      earlier: { scene: sceneId(1), before: '', mark: 'She had never learned to swim, and she saw no shame in it.', after: '' },
      now: { scene: sceneId(5), before: '', mark: 'She swam the way she had swum every summer as a girl, low and fast, and she had the rope in her teeth when she came up.', after: '' },
      canon: 'Wren has known how to swim since she was a girl.',
      fix: 'She could not swim. She went hand over hand along the side of the landing, and she had the rope in her teeth when she came up.',
    }],
    overview: {
      premise: 'A ferrywoman finds her drowned brother’s whistle in a stranger’s coat.',
      themes: 'Who has the right to spare you the truth.',
      conflicts: 'Wren wants to know. Everybody who loves her has decided that she shouldn’t.',
    },
    plans: [{ id: 'flowers', text: 'Wren stops laying flowers on the water, and Hester understands why', kind: 'event', chapter: 8, who: ['wren', 'hester'] }],
  }
  const read = Object.fromEntries(scenesOf(project).map(s => [s.id, wordsStamp(s)]))
  return { ...project, checked: { at: now, stamp: proseStamp(project), read }, noticed: read }
}

const did = (...who: string[]) => who.map(w => ({ who: w, as: 'did' as const }))
const item = (id: string, kind: Item['kind'], text: string, quote: string, more: Partial<Item> = {}): Item =>
  ({ id, kind, text, quote, about: [], present: [], time: 'now', ends: [], truth: 'true', self: false, common: false, ...more })
const learnt = (id: string, who: string, text: string, quote: string, more: Partial<Learnt> = {}): Learnt =>
  ({ id, who, text, quote, how: 'told', stance: 'knows', hides: false, time: 'now', ...more })

/** What an AI would have noted about each scene, made by hand. */
const told: Pick<SceneRead, 'items' | 'learnt'>[] = [
  {
    items: [item('arrives', 'event', 'Tomas comes to Marrow Quay on the last ferry', 'The last ferry of the day had one passenger', { about: ['tomas', 'wren'], present: did('tomas', 'wren') })],
    learnt: [],
  },
  {
    items: [
      item('drowned', 'fact', 'Jory drowned in the March storm', 'He drowned in the March storm, ten years ago', { about: ['jory'], time: 'past', truth: 'false', by: 'hester' }),
      item('glass', 'event', 'Silas hears Jory’s name and leaves his drink', 'nobody had ever seen him leave a full glass', { about: ['silas'], present: did('silas', 'hester', 'tomas') }),
    ],
    learnt: [],
  },
  {
    items: [item('finds', 'event', 'Wren finds Jory’s whistle in Tomas’s coat and puts it back', 'she put the whistle back into the pocket', { about: ['wren'], present: did('wren') })],
    learnt: [learnt('found', 'wren', 'Tomas carries Jory’s whistle', 'It was a brass whistle with a dent in its side', { item: 'finds', how: 'saw', hides: true })],
  },
  {
    items: [
      item('ashore', 'fact', 'Jory rowed ashore alive on the night of the storm', 'He rowed ashore', { about: ['jory'], present: did('silas', 'jory'), time: 'past' }),
      item('confesses', 'event', 'Silas tells Hester what he saw', 'He gave me eleven pounds to say I had seen nothing', { about: ['silas', 'hester'], present: did('silas', 'hester') }),
    ],
    learnt: [
      learnt('ashore-s', 'silas', 'Jory rowed ashore alive', 'I had seen nothing', { item: 'ashore', how: 'saw', hides: true, time: 'past' }),
      learnt('ashore-h', 'hester', 'Jory rowed ashore alive', 'alive as you are', { item: 'ashore', by: 'silas', hides: true }),
    ],
  },
  {
    items: [
      item('loose', 'event', 'The ferry breaks loose and Wren swims after it', 'the ferry turned its side to the current', { about: ['wren'], present: did('wren', 'tomas') }),
      item('on-quay', 'event', 'Silas was on the quay on the night of the storm', 'He was on the quay, the night of the storm', { about: ['silas'], present: did('silas'), time: 'past' }),
    ],
    learnt: [learnt('on-quay-w', 'wren', 'Silas was on the quay on the night of the storm', 'He was on the quay, the night of the storm', { item: 'on-quay', by: 'tomas' })],
  },
  {
    items: [
      item('alive', 'fact', 'Jory is alive and teaches in the north', 'We taught at the same school, up in the north', { about: ['jory'], present: did('tomas', 'jory'), time: 'past' }),
      item('truth', 'event', 'Tomas gives Wren the whistle and tells her that Jory is alive', 'he laid the whistle in it', { about: ['wren', 'tomas'], present: did('wren', 'tomas') }),
    ],
    learnt: [
      learnt('alive-t', 'tomas', 'Jory is alive', 'We taught at the same school', { item: 'alive', how: 'saw', time: 'past' }),
      learnt('alive-w', 'wren', 'Jory is alive', 'He’s alive', { item: 'alive', by: 'tomas', corrects: 'Jory drowned in the March storm' }),
    ],
  },
]

export function sampleReads(): SceneRead[] {
  return scenesOf(sampleStory(0)).map((s, i) => ({
    scene: s.id, stamp: wordsStamp(s), at: 0, time: 'now', here: did(...pages[i].who), feelings: [], summary: pages[i].summary, ...told[i],
  }))
}

/** A talk with Wren after the last chapter. She says what she knows by then, and nothing of what Hester hides. */
export const sampleTalk = {
  who: 'wren',
  at: 'The end of chapter 6',
  lines: [
    { from: 'you', text: 'When did you first suspect something?' },
    { from: 'them', text: 'When his coat fell off the hook. I know that dent. I made it with a hammer.\n\nI put the whistle back. I wanted to see how long he could look at me and say nothing. A good while, it turned out.' },
    { from: 'you', text: 'Does Hester know that Jory is alive?' },
    { from: 'them', text: 'Hester? She still lays the table for him.\n\nIf she knew, she’d have told me. She would have come down those steps in her apron, shouting.' },
    { from: 'you', text: 'Who do you think knew, then?' },
    { from: 'them', text: 'Tomas told me to ask Silas. So that’s where I’ll start.' },
  ],
  note: 'You know from chapter 4 that Hester was told. Wren doesn’t, so she can’t say it. Characters only answer from what they lived through.',
} as const
