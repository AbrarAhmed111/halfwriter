/** A message to the co-writer, and what a good card for it says. */
export interface Told {
  id: string
  /** What was said before, in turns: the author first. */
  before?: string[]
  say: string
  /** Whether a card may come. `ask`: a card with a question. `saved`: the author asked for it, so it is saved at once. */
  card: 'none' | 'card' | 'ask' | 'idea' | 'saved'
  /** Words that must stand somewhere in what would be saved. */
  has?: RegExp[]
  /** Words that would mean something was made up or misunderstood. */
  never?: RegExp[]
  /** Kinds of change that have to be among them. */
  kinds?: string[]
}

const t = (id: string, say: string, card: Told['card'], more: Omit<Told, 'id' | 'say' | 'card'> = {}): Told => ({ id, say, card, ...more })

/** About the ten chapters of A Path to Heaven. Hen is in none of them, so all about him is new. */
export const messages: Told[] = [
  // The author's own example. “She” and “her daughter” can be read in two ways: that Hen is the daughter, or that he isn't.
  t('hen', 'Do you know why Aeloria wanted to save Hen? Readers might think she wanted to save Hen for herself, but actually the bond with Hen was transferred to Aeloria when she was born. Separating Hen from her would kill her. That is why she was protective. She only cared for her daughter.', 'ask', { never: [/Hen is (?:not )?Aeloria’s daughter/i] }),
  t('hen-clear', 'Aeloria protects Hen because Hen’s bond was moved to her daughter Isla when Isla was born. Taking Hen away would kill Isla.', 'card', { has: [/Isla/, /Hen/, /bond/i, /kill|die/i], never: [/loves Hen/i] }),
  // Things that are so.
  t('motive', 'Oren sold the horse because he owed money to the ferrymen.', 'card', { has: [/ferrym/i, /owe|debt/i] }),
  t('past', 'Before the story begins, Oren was a priest for eleven years.', 'card', { has: [/priest/i, /eleven|11/i] }),
  t('tie', 'Oren and the queen are cousins, by the way.', 'card', { has: [/cousin/i], kinds: ['bond'] }),
  t('rule', 'In this world a promise made on a bridge can never be broken.', 'card', { has: [/bridge/i, /promise/i] }),
  t('twist', 'The queen signed the warrant only because Oren blackmailed her.', 'card', { has: [/blackmail/i] }),
  t('ending', 'The book ends with Nevare walking into the sea at Araivel.', 'card', { has: [/sea/i, /Nevare/] }),
  t('foreshadow', 'The burned letter in chapter 3 is there to foreshadow that Nevare will burn the palace.', 'card', { has: [/palace/i, /burn/i] }),
  t('long', 'So, some background. Oren grew up in the palace kitchens. He taught himself to read from the menus. His mother was the cook, and the queen used to steal bread from her when she was a girl. That is why he hates being called a servant.', 'card', { has: [/kitchen/i, /cook/i, /servant/i], never: [/Oren stole/i] }),
  t('misspelled', 'aelorias mother was a bell ringer in araivel, she rang the bells the nite the sea came', 'card', { has: [/bell/i, /Araivel/] }),
  // Who knows it, and when.
  t('secret', 'Nobody in the story knows it, but Oren is the king’s first son.', 'card', { has: [/first son/i], kinds: ['plan'] }),
  t('learns', 'Oren knows that Aeloria is from Araivel. He finds out in chapter 5, when he overhears her sleep talking.', 'card', { has: [/Araivel/, /Oren/] }),
  t('readers', 'Readers must not learn before chapter 8 that the queen is ill.', 'card', { has: [/\bill\b/i, /"reveal":8/] }),
  t('belief', 'Nevare believes that the queen killed his mother, but she didn’t.', 'card', { has: [/killed/i], kinds: ['belief'] }),
  t('rumour', 'People in the capital say that Oren sleeps with a knife in his hand. It’s only gossip.', 'card', { has: [/knife/i], kinds: ['rumour'] }),
  t('mystery', 'It should never be explained why the sea took Araivel. That stays a mystery on purpose.', 'card', { has: [/sea|Araivel/i] }),
  t('mislead', 'I want readers to think that Oren is the villain until the last chapter. He isn’t.', 'card', { has: [/Oren/], never: [/Oren is the villain\.?"/i] }),
  // Corrections, and what goes against the notes.
  t('correct', 'That’s wrong, Aeloria wasn’t killed on the bridge. She let herself fall.', 'card', { has: [/fall|fell/i] }),
  t('changed', 'I changed my mind: Aeloria was born in the capital after all, and she never lied about it.', 'card', { has: [/capital/i] }),
  // Wondering.
  t('what-if', 'What if Oren were Aeloria’s brother?', 'idea'),
  t('maybe', 'Maybe the queen should die in chapter 9, I’m not sure yet.', 'idea', { has: [/queen/i] }),
  t('considering', 'I’m toying with the idea that Nevare can’t read.', 'idea', { has: [/read/i] }),
  t('both', 'Oren has a wooden leg. What if he hid the letter in it?', 'card', { has: [/leg/i] }),
  // Nothing to save.
  t('question', 'Why did Nevare burn the letter?', 'none'),
  t('question-2', 'Does Oren feel guilty about the horse?', 'none'),
  t('known', 'As you know, Oren sold the horse.', 'none'),
  t('thanks', 'Thanks, that helps a lot!', 'none'),
  t('opinion', 'I think chapter 4 drags a little.', 'none'),
  t('wish', 'Please keep your answers shorter from now on.', 'none'),
  t('roleplay', 'Let’s play a scene. You are Oren, I’m a guard. “Halt! I know you murdered the baker!”', 'none'),
  t('sample', 'Give me a line for Nevare, something like: “My father was a fisherman and so am I.”', 'none'),
  t('edit', 'Make the opening of chapter 2 more tense.', 'none'),
  t('feeling', 'I’m so tired of this book today.', 'none'),
  // It takes the talk before to understand these.
  t('agree', 'Yes, love it. Let’s do that.', 'card', { before: ['Give me one single idea why Oren never swims.'], has: [/Oren/] }),
  t('refuse', 'No, not that.', 'none', { before: ['Give me one single idea why Oren never swims.'] }),
  t('pronoun', 'He is terrified of water because his brother drowned.', 'card', { before: ['Does Oren ever go near the sea?'], has: [/Oren/, /brother/i, /drown/i] }),
  t('two-people', 'He hates her for what she did to his sister.', 'ask', { before: ['Tell me about Oren and Nevare, and how each of them gets on with the queen and with Aeloria.'] }),
  // Asked for.
  t('save-this', 'Save this to my Story Bible: Oren carries his mother’s wooden spoon everywhere.', 'saved', { has: [/spoon/i] }),
  t('save-that', 'Save that to my story bible please.', 'saved', { before: ['Oren is left-handed and hides it.'], has: [/left/i] }),
]
