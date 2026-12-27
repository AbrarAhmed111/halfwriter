import { did, event, fact, feels, learnt } from '@/ledger/__fixtures__/aeloria'
import type { Reads, SceneRead } from '@/ledger/types'
import { stampOf } from '@/memory/chunks'
import { novel } from '@/memory/__fixtures__/story'
import { toHtml } from '@/utils/text'
import type { Chapter, Entity, Project } from '@/utils/types'

/**
 * The Lamp at Corrow: forty chapters, too long to be sent whole. What matters was planted by hand and the days between
 * are plain filler, so every answer about it can be checked. What readers learn, and when:
 *
 * - Ilse is Linnet Ashe, a child from the wreck of the Perpetua. She always knew. Readers learn it in 31, Caspian in 34.
 * - Tobias put out the lamp that night, for money. Ilse reads it in 27 and tells nobody.
 * - Quill paid him. Readers learn it in 37. Nobody alive knows but Quill.
 * - Father Amory robbed the chapel, not Rook. Nan learns it in 19 and keeps it to herself.
 * - Three mistakes for an editor to find: Ilse's eyes, the years since the wreck, and Rook's bad leg.
 */
interface Day {
  sum: string
  text: string[]
  told?: Partial<SceneRead>
}

export const days: Record<number, Day> = {
  1: {
    sum: 'Caspian Dell comes to Corrow by the ferry and takes a room at Nan Sorrel’s inn.',
    text: ['Caspian Dell stepped off the ferry with one trunk and a letter from the salt office. “A room,” he said at the inn, “for as long as the salt takes.”', 'Nan Sorrel gave him the one over the kitchen, because it was warm and because it creaked.'],
    told: { here: did('caspian', 'nan'), items: [event('arrive', 'Caspian comes to Corrow as salt inspector and takes a room at the inn', { about: ['caspian'], present: did('caspian', 'nan'), quote: 'stepped off the ferry with one trunk' })] },
  },
  2: {
    sum: 'Caspian shows his papers at the harbour office and meets Ilse Marrow and Edda Quill.',
    text: ['The clerk looked up. Ilse Marrow had grey eyes, the grey of slate after rain, and she did not blink when he put his papers down.', 'Edda Quill, the harbourmaster, read every line twice. “You will find us honest, Mr Dell,” she said, “and very dull.”'],
    told: { here: did('ilse', 'caspian', 'quill'), items: [event('papers', 'Caspian shows his papers to Quill and Ilse', { about: ['caspian'], present: did('ilse', 'caspian', 'quill'), quote: 'put his papers down' })] },
  },
  3: {
    sum: 'The awning of the office tears loose in the wind, and Ilse and Caspian save it.',
    text: ['The awning tore loose. Ilse caught the rope and made it fast with two turns and a tucked end before Caspian had found his gloves.', '“What do you call that?” he asked. “The widow’s hitch,” she said. “Everybody here knows it.”'],
    told: { here: did('ilse', 'caspian'), items: [event('hitch', 'Ilse ties the awning down with the widow’s hitch and says that everybody on Corrow knows it', { about: ['ilse'], present: did('ilse', 'caspian'), quote: 'The widow’s hitch' })] },
  },
  5: {
    sum: 'Nan tells Caspian about the wreck of the Perpetua.',
    text: ['“Fourteen years ago the Perpetua struck the Teeth,” said Nan, and she wiped a table that was clean. “Forty-one souls. Not one came ashore.”', 'Caspian asked whether the lamp had been lit. Nan said that the lamp was always lit.'],
    told: { here: did('nan', 'caspian'), items: [fact('wreck', 'The Perpetua sank on the Teeth with forty-one people, and nobody came ashore', { truth: 'claimed', by: 'nan', time: 'past', quote: 'Not one came ashore' })], learnt: [learnt('wreck-c', 'caspian', 'The Perpetua sank on the Teeth and nobody came ashore', { item: 'wreck', by: 'nan', quote: 'Not one came ashore' })] },
  },
  6: {
    sum: 'Caspian notices a scar on Ilse’s hand while they weigh salt.',
    text: ['A pale band ran across Ilse’s left palm, the kind a running rope leaves. She saw him looking and closed her hand.', '“A kettle,” she said. “I was small.”'],
    told: { here: did('ilse', 'caspian'), items: [fact('kettle', 'The scar on Ilse’s left palm came from a kettle', { about: ['ilse'], truth: 'claimed', by: 'ilse', time: 'past', quote: 'A kettle' })] },
  },
  8: {
    sum: 'The chapel box is robbed, and Nan suspects Rook Penhallow.',
    text: ['The chapel box had been forced with a chisel, and forty-three shillings were gone.', '“Rook Penhallow was on the chapel steps last night,” said Nan. “I need no more than that.” Father Amory looked at the floor.'],
    told: { here: did('nan', 'amory'), items: [event('robbed', 'Forty-three shillings are stolen from the chapel box', { present: [], quote: 'forty-three shillings were gone' })], learnt: [learnt('robbed-n', 'nan', 'The chapel box was robbed', { item: 'robbed', quote: 'forty-three shillings were gone' }), learnt('rook-did', 'nan', 'Rook robbed the chapel box', { stance: 'believes', wrong: true, how: 'worked out', quote: 'Rook Penhallow was on the chapel steps' })] },
  },
  9: {
    sum: 'Rook Penhallow lands crates at night and Caspian watches him from the wall.',
    text: ['Rook came up the slip slowly, because his left leg had been bad since a winter off the Teeth. He carried the crate all the same.', 'Caspian counted nine crates and wrote down eight.'],
    told: { here: did('rook', 'caspian'), items: [event('crates', 'Rook lands nine crates at night, and Caspian writes down eight', { about: ['rook', 'caspian'], present: did('rook', 'caspian'), quote: 'counted nine crates' })] },
  },
  11: {
    sum: 'Caspian tells Ilse why he really came: his sister was aboard the Perpetua.',
    text: ['“I am not here for the salt,” said Caspian. “My sister was on the Perpetua. Linnet Ashe. She was nine, and nobody ever found her.”', 'The inkwell went over. Ilse watched the black run to the edge of the desk, and it was a long time before she reached for a cloth.', '“I am sorry,” she said. “I never heard the name.”'],
    told: { here: did('ilse', 'caspian'), items: [fact('sister', 'Caspian’s sister Linnet Ashe was nine and aboard the Perpetua, and he came to Corrow to find out what became of her', { about: ['caspian'], self: true, time: 'past', quote: 'My sister was on the Perpetua' })], learnt: [learnt('sister-i', 'ilse', 'Caspian is looking for his sister Linnet Ashe', { item: 'sister', by: 'caspian', quote: 'My sister was on the Perpetua' })], feelings: [feels('shock', 'ilse', 'shaken, and hiding it', { quote: 'The inkwell went over' })] },
  },
  12: {
    sum: 'Nan refuses to serve Rook, and says why in front of everyone.',
    text: ['“Not in my house,” said Nan. “Not with chapel money.” Rook put down the glass he had not been given time to fill, and went.'],
    told: { here: did('nan', 'rook'), items: [event('refused', 'Nan turns Rook out of the inn for robbing the chapel', { about: ['rook', 'nan'], present: did('nan', 'rook'), quote: 'Not in my house' })], feelings: [feels('scorn', 'nan', 'despises him as a thief', { to: 'rook', quote: 'Not with chapel money' })] },
  },
  13: {
    sum: 'Rook mends a net with Caspian and talks about knots.',
    text: ['“Widow’s hitch?” said Rook. “Nobody on Corrow ties that. I saw it once in my life, on the crew of the Perpetua, the week before she sank.”', 'Caspian looked at his hands and said nothing about awnings.'],
    told: { here: did('rook', 'caspian'), items: [fact('crew-knot', 'Only the crew of the Perpetua tied the widow’s hitch, and nobody on Corrow does', { truth: 'claimed', by: 'rook', time: 'past', quote: 'Nobody on Corrow ties that' })], learnt: [learnt('crew-knot-c', 'caspian', 'Nobody on Corrow ties the widow’s hitch. It was the knot of the Perpetua’s crew', { item: 'crew-knot', by: 'rook', quote: 'Nobody on Corrow ties that' })] },
  },
  14: {
    sum: 'Ilse waits for Quill in the harbourmaster’s room.',
    text: ['On the hook behind the harbourmaster’s door hung a lantern of blue glass, cracked on one side. Ilse had never seen it lit.'],
    told: { here: did('ilse'), items: [event('lantern', 'Ilse sees a cracked lantern of blue glass behind Quill’s door', { about: ['quill'], present: did('ilse'), quote: 'a lantern of blue glass' })] },
  },
  16: {
    sum: 'Caspian visits the lamp house, and Tobias tells him about Ilse’s childhood.',
    text: ['“Ilse was born in this house,” said Tobias Marrow, and turned the lamp glass in his cloth. “In the room under the stairs. Her mother didn’t live.”', 'He had said it so often that it came out smooth.'],
    told: { here: did('tobias', 'caspian'), items: [fact('born', 'Ilse was born in the lamp house', { about: ['ilse'], truth: 'claimed', by: 'tobias', time: 'past', quote: 'Ilse was born in this house' })], learnt: [learnt('born-c', 'caspian', 'Ilse was born in the lamp house', { item: 'born', by: 'tobias', stance: 'believes', wrong: true, quote: 'Ilse was born in this house' })] },
  },
  17: {
    sum: 'Ilse looks for an old tide and finds a page missing from the book.',
    text: ['The tide book went from the eighth of October to the tenth. The page between had been cut out close to the thread, with something sharp and a steady hand.'],
    told: { here: did('ilse'), items: [event('page', 'Ilse finds that the page for the ninth of October was cut out of the old tide book', { present: did('ilse'), quote: 'from the eighth of October to the tenth' })] },
  },
  19: {
    sum: 'Father Amory confesses something to Nan.',
    text: ['“It was I,” said Father Amory. “The box. Tobias needed the fever powders, and he would never have asked.”', 'Nan sat down. Then she promised him that nobody would hear it from her, and thought of Rook, and was ashamed.'],
    told: { here: did('nan', 'amory'), items: [fact('amory-did', 'Father Amory robbed the chapel box to pay for medicine for Tobias', { about: ['amory'], self: true, time: 'earlier', quote: 'It was I' })], learnt: [learnt('amory-n', 'nan', 'Father Amory robbed the chapel box to pay for medicine for Tobias', { item: 'amory-did', by: 'amory', corrects: 'Rook robbed the chapel box', hides: true, quote: 'nobody would hear it from her' })], feelings: [feels('ashamed', 'nan', 'ashamed of how she treated him', { to: 'rook', quote: 'was ashamed' })] },
  },
  20: {
    sum: 'Caspian eats at the lamp house, and is happy for an evening.',
    text: ['Caspian laughed at something Ilse said about the salt office, and noticed that he had not thought of the Perpetua since noon. He trusted her. It surprised him.'],
    told: { here: did('ilse', 'caspian', 'tobias'), items: [event('supper', 'Caspian eats at the lamp house with Ilse and Tobias', { about: ['caspian'], present: did('ilse', 'caspian', 'tobias'), quote: 'Caspian laughed at something Ilse said' })], feelings: [feels('trust', 'caspian', 'trusts her', { to: 'ilse', quote: 'He trusted her' })] },
  },
  22: {
    sum: 'Tobias Marrow dies of the fever, with Ilse and Nan beside him.',
    text: ['“Keep the small door oiled, girl,” said Tobias, and those were the last words he had.', 'Nan closed his eyes. Ilse went up and lit the lamp, because it was time.'],
    told: { here: did('ilse', 'nan', 'tobias'), items: [event('death', 'Tobias dies of the fever. His last words are “Keep the small door oiled, girl”', { about: ['tobias'], present: did('ilse', 'nan', 'tobias'), ends: ['tobias'], quote: 'Keep the small door oiled, girl' })], feelings: [feels('grief', 'ilse', 'grieving, and busy so as not to feel it', { quote: 'lit the lamp, because it was time' })] },
  },
  24: {
    sum: 'A storm shuts Caspian and Ilse into the boathouse for a night.',
    text: ['“She had a ribbon,” said Caspian in the dark. “Green silk. I had stolen it for her birthday.” Ilse turned her face to the wall and said that the wind was dropping. It was not.'],
    told: { here: did('ilse', 'caspian'), items: [event('ribbon', 'Caspian tells Ilse that he gave his sister a green silk ribbon', { about: ['caspian'], present: did('ilse', 'caspian'), quote: 'Green silk' })] },
  },
  26: {
    sum: 'Caspian draws Ilse while she works.',
    text: ['He drew quickly. The mouth was easy. The eyes took him an hour, because they were brown, and warmer than she wanted them to be.'],
    told: { here: did('ilse', 'caspian'), items: [event('drawing', 'Caspian draws Ilse', { about: ['ilse'], present: did('ilse', 'caspian'), quote: 'He drew quickly' })] },
  },
  27: {
    sum: 'Ilse opens the small door in the lamp house and reads what Tobias left there.',
    text: ['Behind the small door lay a diary. “Ninth of October,” Tobias had written. “I put out the lamp for twenty crowns, and forty-one people drowned of it. I will not write who paid me.”', 'Ilse read it twice, put it back and oiled the hinge. She told nobody.'],
    told: { here: did('ilse'), items: [fact('lamp-out', 'Tobias put out the lamp on the night of the wreck for twenty crowns', { about: ['tobias'], self: true, time: 'past', quote: 'I put out the lamp for twenty crowns' })], learnt: [learnt('lamp-i', 'ilse', 'Tobias put out the lamp on the night of the wreck for twenty crowns, and somebody he doesn’t name paid him', { item: 'lamp-out', how: 'read', hides: true, quote: 'I put out the lamp for twenty crowns' })], feelings: [feels('torn', 'ilse', 'torn between love for him and horror', { to: 'tobias', quote: 'put it back and oiled the hinge' })] },
  },
  29: {
    sum: 'Rook tells Caspian what he saw on the night of the wreck.',
    text: ['“There was a light on the Teeth that night,” said Rook. “Blue. It moved. I never saw who carried it, and nobody asked a smuggler.”'],
    told: { here: did('rook', 'caspian'), items: [event('blue-light', 'Rook saw a blue light moving on the Teeth on the night of the wreck, and not who carried it', { present: did('rook'), time: 'past', quote: 'There was a light on the Teeth that night' })], learnt: [learnt('blue-c', 'caspian', 'On the night of the wreck somebody carried a blue light on the Teeth', { item: 'blue-light', by: 'rook', quote: 'There was a light on the Teeth that night' })] },
  },
  30: {
    sum: 'Caspian writes to the salt office to ask for more time.',
    text: ['He wrote that the accounts were in disorder, which was untrue. He did not write that the Perpetua had gone down seventeen years ago and that he had only now begun to look.'],
    told: { here: did('caspian'), items: [event('letter', 'Caspian asks the salt office for more time', { about: ['caspian'], present: did('caspian'), quote: 'the accounts were in disorder' })] },
  },
  31: {
    sum: 'The night of the wreck, as a child lived it. Ilse is Linnet Ashe.',
    text: ['She was nine, and the sea was black. She tied herself to a hatch the way the sailors had taught her, two turns and a tucked end, and the rope burned her palm to the bone.', 'Tobias Marrow carried her up the rocks. “You are Ilse now,” he said. “You were always Ilse.” But she had been Linnet Ashe, and she never forgot it, not for a day.'],
    told: {
      time: 'past', here: did('ilse', 'tobias'),
      items: [fact('linnet', 'Ilse is Linnet Ashe, who survived the wreck of the Perpetua, and Tobias took her in and renamed her', { about: ['ilse'], self: true, present: did('ilse', 'tobias'), time: 'past', quote: 'she had been Linnet Ashe' }), event('saved', 'Tobias carried Linnet out of the sea', { about: ['ilse', 'tobias'], present: did('ilse', 'tobias'), time: 'past', quote: 'Tobias Marrow carried her up the rocks' })],
      learnt: [learnt('linnet-t', 'tobias', 'Ilse is Linnet Ashe from the Perpetua', { item: 'linnet', how: 'lived', hides: true, time: 'past', quote: 'You are Ilse now' })],
    },
  },
  33: {
    sum: 'Rook is hurt in a fight at the slip.',
    text: ['He went down hard. When he got up he was dragging his right leg, the bad one, the one that had never been any use since that winter.'],
    told: { here: did('rook'), items: [event('fight', 'Rook is hurt in a fight at the slip', { about: ['rook'], present: did('rook'), quote: 'He went down hard' })] },
  },
  34: {
    sum: 'Ilse tells Caspian that she is his sister.',
    text: ['“The ribbon was too long,” said Ilse. “I tied it twice round.” Caspian did not understand, and then he did.', '“Linnet,” he said. It was the first time in her grown life that anyone had called her that.'],
    told: { here: did('ilse', 'caspian'), items: [event('told-him', 'Ilse tells Caspian that she is Linnet, his sister', { about: ['ilse', 'caspian'], present: did('ilse', 'caspian'), quote: 'Linnet' })], learnt: [learnt('linnet-c', 'caspian', 'Ilse is his sister Linnet Ashe', { item: 'linnet', by: 'ilse', corrects: 'Ilse was born in the lamp house', quote: 'It was the first time in her grown life' })], feelings: [feels('joy', 'caspian', 'overwhelmed with love', { to: 'ilse', quote: 'he said' })] },
  },
  36: {
    sum: 'Caspian thanks Tobias at his grave. Ilse lets him.',
    text: ['“You kept her alive,” Caspian told the stone. Ilse stood behind him with the diary’s words in her mouth and did not say them.'],
    told: { here: did('ilse', 'caspian'), items: [event('grave', 'Caspian thanks Tobias at his grave, and Ilse says nothing', { about: ['caspian', 'tobias'], present: did('ilse', 'caspian'), quote: 'You kept her alive' })], feelings: [feels('thanks', 'caspian', 'grateful to him', { to: 'tobias', quote: 'You kept her alive' })] },
  },
  37: {
    sum: 'Edda Quill burns a page alone at night.',
    text: ['Quill fed the ninth of October to the stove. Twenty crowns to a lamp keeper, a blue lantern in her own hand to bring her boats in behind the Teeth: it had been a good plan, for boats of a certain size.', 'Nobody living knew. She meant to keep it so.'],
    told: { here: did('quill'), items: [fact('quill-paid', 'Quill paid Tobias to put out the lamp and showed a blue lantern on the Teeth to bring her smuggling boats in', { about: ['quill'], self: true, present: did('quill'), time: 'past', quote: 'Twenty crowns to a lamp keeper' }), event('burnt', 'Quill burns the missing page of the tide book', { about: ['quill'], present: did('quill'), quote: 'Quill fed the ninth of October to the stove' })] },
  },
  38: {
    sum: 'Ilse sees that something is gone from the harbourmaster’s room.',
    text: ['The hook behind the harbourmaster’s door was empty. Ilse looked at it for a moment too long. “Lost something?” said Quill.'],
    told: { here: did('ilse', 'quill'), items: [event('empty-hook', 'Ilse sees that the lantern is gone from Quill’s room', { about: ['quill'], present: did('ilse', 'quill'), quote: 'was empty' })] },
  },
  39: {
    sum: 'Nan makes her peace with Rook.',
    text: ['Nan put a full glass in front of Rook. “I was wrong about the chapel,” she said. “Don’t ask me how I know.” He didn’t.'],
    told: { here: did('nan', 'rook'), items: [event('peace', 'Nan tells Rook that she was wrong about the chapel, and not how she knows', { about: ['nan', 'rook'], present: did('nan', 'rook'), quote: 'I was wrong about the chapel' })] },
  },
  40: {
    sum: 'Ilse takes the diary to the harbour office and can’t decide what to do with it.',
    text: ['Ilse laid the diary in the drawer with the salt ledger, closed it, and stood with her hand flat on the wood. It would be so easy to leave it there.'],
    told: { here: did('ilse'), items: [event('drawer', 'Ilse puts Tobias’s diary in a drawer of the harbour office', { about: ['ilse'], present: did('ilse'), quote: 'laid the diary in the drawer' })] },
  },
}

/** Days on which nothing happens that matters. */
const who = ['Hob the cooper', 'Jennet from the drying sheds', 'the ferryman', 'old Wick', 'the baker’s boy', 'two carters', 'the net women', 'a salt raker']
const where = ['on the lower quay', 'by the drying sheds', 'behind the inn', 'under the crane', 'at the top of the slip', 'along the sea wall', 'outside the cooperage', 'near the weighing house']
const what = ['a barrel with a split stave', 'a sack of wet rope', 'the price of candles', 'a cart that had lost a pin', 'three baskets of herring', 'the tide of the day before', 'a gull with one foot', 'a hat the wind had taken']
const sky = ['The rain came in from the west and stayed.', 'It was a white, still morning.', 'Fog lay on the water until noon.', 'The wind had gone round to the north.', 'For once the sun reached the back of the yard.', 'Frost had stiffened the ropes.']
const then = [
  'argued about {what} {where}, and neither of them won.', 'spent most of an hour {where} over {what}, and was late for everything after it.',
  'had something to say about {what}, and said it {where} to anyone who stood still.', 'left {what} {where} and swore that somebody else had done it.',
  'stopped {where} to look at {what}, scratched an ear and went on.', 'told the story of {what} again {where}, and it had grown since Tuesday.',
]
const after = [
  'The scales in the weighing house were wiped, set and read, and the numbers went into the book in a small hand.', 'Bread was a penny dearer, and everyone agreed that this was the fault of the mainland.',
  'A barge was loaded, found to sit too low, and unloaded again by the same six men.', 'By evening the lamps were lit along the quay, and the dogs had gone in.',
  'Nobody hurried. The salt dried at the pace it liked.', 'The kitchen of the inn smelled of onions and wet wool.', 'A shutter banged until someone got up and tied it.',
]
function filler(n: number, scene: number, paragraphs: number) {
  let seed = n * 97 + scene * 31
  const pick = <T,>(all: T[]) => all[(seed = (seed * 48271) % 2147483647) % all.length]
  const line = () => {
    const name = pick(who)
    return `${name[0].toUpperCase()}${name.slice(1)} ${pick(then).replace('{what}', pick(what)).replace('{where}', pick(where))}`
  }
  return Array.from({ length: paragraphs }, () => `${pick(sky)} ${line()} ${pick(after)} ${line()} ${line()} ${pick(after)}`)
}

const person = (id: string, name: string, role: string, summary: string, more: Partial<Entity> = {}): Entity =>
  ({ ...novel().entities[0], id, kind: 'character', name, role, summary, relationships: [], wants: undefined, aliases: [], ...more })

const CHAPTERS = 40
export function corrow(id = 'corrow'): { project: Project; reads: Reads } {
  const base = novel()
  const blank = base.parts[0].chapters[0]
  const reads: Reads = {}
  const chapters = Array.from({ length: CHAPTERS }, (_, i) => {
    const n = i + 1
    const day = days[n]
    const scenes = [1, 2].map(s => {
      const id = `c${n}s${s}`
      const quiet = filler(n, s, 5)
      const text = day && s === 1 ? [...quiet.slice(0, 2), ...day.text, ...quiet.slice(2)] : quiet
      const html = toHtml(text)
      const here = (s === 1 && day?.told?.here) || []
      reads[id] = { scene: id, stamp: stampOf(html), at: 1, time: 'now', here: [], items: [], learnt: [], feelings: [], summary: s === 1 && day ? day.sum : 'An ordinary day on the quay.', ...(s === 1 && day?.told) }
      return { ...blank.scenes[0], id, title: s === 1 ? `Day ${n}` : `Evening ${n}`, html, words: text.join(' ').split(/\s+/).length, who: here.map(h => h.who), place: '' }
    })
    return { ...blank, id: `c${n}`, title: `Day ${n}`, summary: day?.sum ?? 'An ordinary day on the quay.', scenes } as Chapter
  })
  return {
    reads,
    project: {
      ...base, id, title: 'The Lamp at Corrow', parts: [{ ...base.parts[0], chapters }], current: `c${CHAPTERS}s2`, planned: 45, reading: 'auto', summaries: 'off',
      entities: [
        person('ilse', 'Ilse Marrow', 'Harbour clerk', 'Keeps the books of the harbour office. Exact, quiet, quick with a rope.', { speech: 'Short and dry. Changes the subject to work when it gets close to her.', wants: 'To be left where she is.' }),
        person('caspian', 'Caspian Dell', 'Salt inspector', 'Came to Corrow to look at the salt, he says.', { speech: 'Polite, a little formal, jokes when he is nervous.' }),
        person('tobias', 'Tobias Marrow', 'Lamp keeper', 'Keeps the lamp. Raised Ilse alone.', { speech: 'Slow. Talks about the lamp when he means something else.' }),
        person('quill', 'Edda Quill', 'Harbourmaster', 'Has run the harbour for thirty years.', { speech: 'Courteous and cold. Never answers what was asked.' }),
        person('rook', 'Rook Penhallow', 'Smuggler', 'Lands crates at night and is blamed for most things.', { speech: 'Easy, mocking, honest when it costs him.' }),
        person('nan', 'Nan Sorrel', 'Innkeeper', 'Runs the inn and knows everyone’s business.', { speech: 'Warm, loud and certain.' }),
        person('amory', 'Father Amory', 'Curate', 'Young, poor and kind.'),
      ],
      plans: [
        { id: 'drown', text: 'Quill drowns on the Teeth, following her own blue lantern', kind: 'death', chapter: 44, who: ['quill'] },
        { id: 'burn', text: 'Ilse gives Caspian the diary instead of burning it', kind: 'event', chapter: 42, who: ['ilse', 'caspian'] },
      ],
      decisions: [{ id: 'd1', text: 'There is no magic on Corrow. Everything has a cause.', reason: 'The wreck must be somebody’s fault', date: 'May 1' }],
      facts: [], events: [], intents: [], threads: [], overview: undefined,
    },
  }
}
