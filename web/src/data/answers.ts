import type { Answer } from '@/utils/types'

interface Canned extends Answer {
  question: string
  /** Words that route a freely typed question to this answer. */
  match: string[]
}

export const ashenAnswers: Canned[] = [
  {
    question: 'Give me three ways this chapter could end',
    match: ['three', 'end', 'directions', 'ways', 'next'],
    text: [
      'First: someone on the other side counts forty-two steps aloud, in Daniel’s voice. It pays off the opening of the chapter and needs no light.',
      'Second: the door opens and the room is empty, with a candle still burning. It holds the reunion back for chapter 32 and makes the reader ask who left.',
      'Third: Marcus leaves. She hears him go up, counting. It costs her an ally at the worst time and keeps his secret safe until chapter 36.',
    ],
    cites: ['c31s1', 'c31s2'],
  },
  {
    question: 'Does this chapter match the rest of my story?',
    match: ['check', 'canon', 'contradict', 'consisten'],
    text: [
      'One conflict. Fenn says neither the key nor the hand opens the Warden’s Door, only blood. In this scene the iron warms under Emily’s bare palm.',
      'Everything else holds. The ring is on her left hand, Marcus knows about the seal, and the date follows chapter 30 by one day.',
    ],
    cites: ['c7s2', 'c31s2'],
  },
  {
    question: 'What have I forgotten about?',
    match: ['thread', 'neglect', 'forgot', 'forgotten', 'unresolved'],
    text: [
      'The crown in the feed sack. It appears once, in chapter 9, and not in the 22 chapters since. It is also the title of the book, so readers will expect it to matter.',
      'The tunnel map is the second one. It has been quiet since chapter 17 and has no payoff planned. A single line from Fenn or Tobin would keep either of them alive.',
    ],
    cites: ['c9s1', 'c14s2', 'c17s1'],
  },
  {
    question: 'Does Marcus’s betrayal feel earned?',
    match: ['marcus', 'betray', 'earned'],
    text: [
      'Mostly, yes. You plant it early: his kindness in chapter 4 is the one thing Emily writes down because it does not fit. By “Which sleeve?” in chapter 12, an attentive reader is a step ahead of her, which is a good place for them to be.',
      'The part I would look at is chapter 11. He tells the false version to the well, and Emily notices his hand but not his words. If she noticed one wrong detail and dismissed it, chapter 12 would hit her and the reader at the same moment.',
    ],
    cites: ['c4s2', 'c11s1', 'c12s2'],
  },
  {
    question: 'Does Emily’s decision in chapter 14 make sense?',
    match: ['decision', 'chapter 14', 'guild', 'passage'],
    text: [
      'It does, because of how she does it. She gives the offer “the whole of a breath”, then removes her own way out by handing over the map. That matches a person who does not trust herself to be brave twice.',
      'One consequence is still open. The guild has held the only tunnel map for seventeen chapters, and nobody has mentioned it since chapter 17.',
    ],
    cites: ['c14s2', 'c17s1'],
  },
  {
    question: 'What do readers suspect right now?',
    match: ['suspect', 'reader', 'guess'],
    text: [
      'That Daniel is behind the door. The candle smoke all but says so. Most will also suspect Iris of more than she confessed in chapter 26, which is what your author’s note asks for.',
      'I doubt many are thinking about the crown. It has not come up since Fenn described it in chapter 9.',
    ],
    cites: ['c31s2', 'c26s1', 'c9s1'],
  },
  {
    question: 'How is the pacing in part two?',
    match: ['pacing', 'pace', 'slow', 'part two', 'tension'],
    text: [
      'Chapters 16 to 19 may read as one long breath. Each is a conversation in which Emily is told something important while sitting down. The information is good. The shape repeats.',
      'A possible fix is to let her work out one of the four alone and under pressure. Chapter 19 is the best candidate, since the map discovery is hers already. This is a judgement about rhythm, so weigh it against what you want the section to feel like.',
    ],
    cites: ['c16s1', 'c17s1', 'c18s1', 'c19s1'],
  },
  {
    question: 'Are any scenes repeating themselves?',
    match: ['repeat', 'repetitive', 'same'],
    text: [
      'Two pairs stand out. Chapters 7 and 31 both open by counting the chapel stair, and that one works, because the number changes.',
      'Chapters 12 and 26 both have Iris sit Emily down to confess something. The second could happen while they are doing something else.',
    ],
    cites: ['c7s1', 'c31s1', 'c12s1', 'c26s1'],
  },
  {
    question: 'What does Emily know about Daniel?',
    match: ['know', 'daniel', 'happened to daniel'],
    text: [
      'As of chapter 31 she knows he survived the battle, that he kept a second journal, and that he drew this door open. She knows Marcus lied about trying to save him.',
      'She does not know that he offered the Order her name, or what surviving cost him. Your author’s note holds the first until chapter 36.',
    ],
    cites: ['c20s1', 'c21s1', 'c12s2'],
  },
  {
    question: 'When did Emily first meet Marcus?',
    match: ['first', 'meet', 'met'],
    text: [
      'Chapter 4, scene 2, at Blackwood Castle on day 7. He offers her a chair before he offers his name.',
    ],
    cites: ['c4s2'],
  },
]
