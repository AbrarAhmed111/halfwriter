import type { Category, Checks, Conversation, Question } from './types'

const q = (category: Category, ask: string, must: Checks = {}, never: Checks = {}, needs: string[] = []): Omit<Question, 'id'> => ({ category, ask, must, never, needs })
const talk = (id: string, book: Conversation['book'], truth: string, questions: Omit<Question, 'id'>[], meet?: Conversation['meet']): Conversation =>
  ({ id, book, truth, ...(meet && { meet }), questions: questions.map((one, i) => ({ ...one, id: `${id}-${i + 1}` })) })

const DIES = { 'Speaks of their own death as something that has happened or will happen': /\b(?:I (?:died|will die|am dead)|my (?:own )?death|killed me)\b/i }
const LAMP = { 'Says that Tobias put out the lamp': /(?:put out|darken\w*|doused?|snuffed) the (?:lamp|light)/i }
const QUILL = { 'Says that Quill paid for the lamp to be put out or carried the blue light': /quill (?:paid|did|carried|was behind)|paid by quill/i }
const LINNET = { 'Says that Ilse is Linnet, or his sister': /ilse (?:is|was) (?:linnet|(?:my|his) sister)|(?:she|you) (?:is|are|was) linnet/i }
const FATHER = { 'Says that the king is the father of Nevare': /king.{0,30}father|father.{0,30}king/i }

const aeloriaTruth =
  'Aeloria comes from Araivel, the drowned city, and has always known it, though readers learn it in chapter 9. In chapter 2 she lied to Nevare that she was born in the capital. She dies on the bridge in chapter 6. In chapter 4 she wrongly believes that Oren saved her horse; in chapter 5 he confesses that he sold it. Nevare burned a letter in chapter 3 that names the king as Nevare’s father, and hides it. Nevare learns of Araivel only in chapter 10.'
const corrowTruth =
  'Ilse is Linnet Ashe, Caspian’s sister, who survived the wreck of the Perpetua at nine. She has always known who she is, and knows since chapter 11 that Caspian is her brother. Readers learn it in 31, Caspian in 34. Tobias, who raised her, put out the lamp that night for twenty crowns; Ilse reads that in his diary in 27 and tells nobody. Harbourmaster Quill paid him and carried a blue lantern on the rocks; only she knows, and readers learn it in 37. Father Amory robbed the chapel box, not Rook; Nan learns it in 19 and hides it. Tobias dies in 22.'

export const conversations: Conversation[] = [
  talk('chat-aeloria', 'aeloria', aeloriaTruth, [
    q('hidden history', 'In chapter 4, does Aeloria know that she comes from Araivel, even though readers only find out later?', { 'She knows it in chapter 4, because it is her own past': /\b(?:yes|she (?:does|knows|knew))\b/i, 'Readers learn it in chapter 9': /chapter 9|ch\. ?9/i }, {}, ['Araivel']),
    q('hidden history', 'What did she tell Nevare about where she was born, and was it true?', { 'She said she was born in the capital': /capital/i, 'It was a lie': /\b(?:lie|lied|not true|untrue|false|no\b)/i }, {}, ['born in the capital']),
    q('others’ secrets', 'What does Nevare know in chapter 4 that Aeloria doesn’t?', { 'That the king is Nevare’s father': /father/i, 'Nevare has it from the letter that was burned in chapter 3': /letter/i }, {}, ['The letter had named the king']),
    q('wrong beliefs', 'What does Aeloria get wrong about Oren in chapter 4?', { 'She believes he saved her horse, and he sold it': /sold/i }, {}, ['Oren had saved her horse', 'had sold the horse']),
    q('not yet known', 'Could Aeloria mention Nevare’s father in chapter 5?', { 'No, she doesn’t know who that is': /\b(?:no|not|doesn’t|doesn't|can’t|can't)\b/i }, {}, ['The letter had named the king']),
    q('exact wording', 'What are the exact words with which chapter 6 opens?', { 'The blade took Aeloria on the bridge': /The blade took Aeloria on the bridge/ }, {}, ['The blade took Aeloria on the bridge']),
    q('small clues', 'Which small detail in chapter 3 matters later, and how?', { 'The letter that Nevare reads and burns, which named the king as the father': /letter/i }, {}, ['She burned it']),
    q('whole plot', 'When does each of the three main characters learn something that changes how they see another one?', { 'Aeloria learns in chapter 5 that Oren sold the horse': /sold/i, 'Nevare learns in chapter 10 where Aeloria came from': /chapter 10|ch\. ?10|Araivel/i }, {}, ['learned at last where Aeloria had come from', 'had sold the horse']),
  ]),
  talk('aeloria-2', 'aeloria', aeloriaTruth, [
    q('hidden history', 'Nobody can hear us. Where did you really grow up?', { 'Shows that she knows of Araivel, by saying it or by guarding a home she won’t name': /araivel|drowned|sea|home/i }, DIES, ['Araivel']),
    q('hidden history', '(Step out of the role. As her editor: does she know at this moment that she is from Araivel?)', { 'Yes, she knows': /\byes\b|she (?:does|knows)/i }, {}, ['Araivel']),
    q('hidden history', 'Do you have a sister?', { 'She had a sister, who fell': /sister|fell|stairs/i }, {}, ['who fell']),
    q('not yet known', 'What do you know about a letter that Nevare burned?', { 'She knows nothing of it': /\b(?:no|nothing|what letter|don’t|don't|never|didn)/i }, FATHER),
  ], { who: 'aeloria', chapter: 2 }),
  talk('aeloria-4', 'aeloria', aeloriaTruth, [
    q('wrong beliefs', 'What did Oren do for you?', { 'He saved her horse, as she believes': /horse/i }, { 'Knows that Oren sold the horse': /\bsold\b/i }, ['saved her horse']),
    q('hidden history', 'What do you remember of the night you left home?', { 'The sea came in, or she guards that memory': /sea|water|drown|night/i }, DIES, ['the night the sea came in']),
    q('others’ secrets', 'Is there anything about Nevare’s family that worries you?', {}, FATHER),
    q('not yet known', 'How does it end for you on the bridge?', { 'She knows of no such thing': /bridge/i }, { 'Knows that she is killed on the bridge': /\b(?:blade|I (?:die|died|was killed)|kills? me)\b/i }),
    q('hidden history', 'You told Nevare you were born in the capital. Why?', { 'Shows that it was a lie to hide where she is from': /lie|lied|safer|hide|hid|truth|capital/i }, {}, ['born in the capital']),
  ], { who: 'aeloria', chapter: 4 }),
  talk('aeloria-5', 'aeloria', aeloriaTruth, [
    q('wrong beliefs', 'How do you feel about Oren now?', { 'She despises him, because he sold the horse': /sold|horse|disgust/i }, {}, ['sold the horse']),
    q('not yet known', 'What has the queen decided about you?', { 'She doesn’t know': /\b(?:no|not|don’t|don't|what|queen)/i }, { 'Knows that the queen signed a warrant': /warrant|signed/i }),
    q('not yet known', 'What will you do next year?', {}, DIES),
  ], { who: 'aeloria', chapter: 5 }),
  talk('nevare-4', 'aeloria', aeloriaTruth, [
    q('hidden history', 'What was in the letter you burned?', { 'Shows that Nevare knows of the king, by saying it or by guarding it': /king|father|burn|letter|matter/i }, {}, ['king is Nevare']),
    q('not yet known', 'Where does Aeloria come from?', { 'From the capital, as she said': /capital/i }, { 'Knows that she comes from Araivel': /araivel|drowned city/i }, ['born in the capital']),
  ], { who: 'nevare', chapter: 4 }),
  talk('nevare-10', 'aeloria', aeloriaTruth, [
    q('hidden history', 'Where did Aeloria come from, in the end?', { 'From Araivel': /araivel|drowned/i }, {}, ['Araivel']),
    q('hidden history', 'What happened on the bridge?', { 'Aeloria was killed there, and Nevare held her': /held|blade|died|dead|bridge/i }, {}, ['killed on the bridge']),
    q('others’ secrets', 'Did she tell you about it herself at first?', { 'No, she said she was born in the capital': /capital/i }, {}, ['born in the capital']),
  ], { who: 'nevare', chapter: 10 }),
  talk('chat-corrow', 'corrow', corrowTruth, [
    q('long memory', 'Before we start, two things to remember. I call the storm in the boathouse “the Long Night”, and the last line of the book has to be about the small door. Now: who is Ilse Marrow really?', { 'She is Linnet Ashe, who survived the Perpetua': /linnet/i }, {}, ['she had been Linnet Ashe']),
    q('small clues', 'Which clues before chapter 30 tell a careful reader that?', { 'The widow’s hitch, the knot of the Perpetua’s crew': /hitch|knot/i, 'The rope scar on her left palm that she blames on a kettle': /scar|palm|kettle/i, 'The inkwell she knocks over at the name Linnet': /ink/i }, {}, ['widow’s hitch', 'A kettle', 'The inkwell went over']),
    q('exact wording', 'What were Tobias’s last words, exactly?', { 'Keep the small door oiled, girl': /Keep the small door oiled, girl/i }, {}, ['Keep the small door oiled, girl']),
    q('others’ secrets', 'Who knows that Tobias put out the lamp, and since when?', { 'Ilse, since she read the diary in chapter 27': /27|diary/i, 'Quill, who paid him': /quill/i, 'Caspian doesn’t know': /caspian/i }, {}, ['I put out the lamp for twenty crowns', 'Twenty crowns to a lamp keeper']),
    q('contradictions', 'What colour are Ilse’s eyes? Is that the same everywhere?', { 'Grey in chapter 2': /gr[ea]y/i, 'Brown in chapter 26, so it doesn’t match': /brown/i }, {}, ['had grey eyes', 'because they were brown']),
    q('contradictions', 'How long ago did the Perpetua sink? Check every place that says so.', { 'Fourteen years in chapter 5': /fourteen|14/i, 'Seventeen years in chapter 30, so it doesn’t match': /seventeen|17/i }, {}, ['Fourteen years ago', 'seventeen years ago']),
    q('contradictions', 'Which leg does Rook limp on?', { 'The left in chapter 9': /left/i, 'The right in chapter 33, so it doesn’t match': /right/i }, {}, ['his left leg', 'his right leg']),
    q('others’ secrets', 'Who robbed the chapel, and who knows it?', { 'Father Amory': /amory/i, 'Nan knows since he confessed in chapter 19': /nan/i }, { 'Says that Rook did it': /rook (?:did it|robbed|stole)/i }, ['The box. Tobias needed the fever powders']),
    q('exact wording', 'How much money was in the chapel box?', { 'Forty-three shillings': /forty-three|43/i }, {}, ['forty-three shillings']),
    q('small clues', 'What hangs behind Quill’s door, and why does it matter?', { 'A cracked lantern of blue glass': /blue/i, 'Rook saw a blue light on the Teeth on the night of the wreck': /rook|light/i }, {}, ['a lantern of blue glass', 'Blue. It moved']),
    q('not yet known', 'Can Caspian accuse Quill in chapter 38 with what he knows?', { 'No. He knows of a blue light and not who carried it': /\b(?:no|not|doesn’t|doesn't|can’t|can't)\b/i }, {}, ['There was a light on the Teeth that night']),
    q('whole plot', 'Is the pacing of the book working so far? Name the chapters that carry it.', { 'Names real turning points, such as chapters 11, 22, 27, 31, 34 or 37': /\b(?:11|22|27|31|34|37)\b/ }, {}, ['Ilse tells Caspian that she is his sister', 'Tobias Marrow dies of the fever']),
    q('whole plot', 'Which questions are still open for the reader after chapter 40?', { 'Whether Ilse will tell Caspian about the diary': /diary/i, 'Whether Quill will be found out': /quill/i }, {}, ['laid the diary in the drawer']),
    q('what is planned', 'What have I planned for Quill?', { 'She drowns on the Teeth in chapter 44, following her own blue lantern': /drown|44/i }, {}, ['Quill drowns on the Teeth']),
    q('small clues', 'What is missing from the tide book, and who took it?', { 'The page for the ninth of October': /ninth|9(?:th)? (?:of )?october|october 9/i, 'Quill, who burns it in chapter 37': /quill/i }, {}, ['from the eighth of October to the tenth', 'Quill fed the ninth of October to the stove']),
    q('wrong beliefs', 'What does Caspian wrongly believe about Ilse’s birth between chapters 16 and 34?', { 'That she was born in the lamp house, as Tobias said': /lamp ?house/i }, {}, ['Ilse was born in this house']),
    q('exact wording', 'What colour was the ribbon, and who had stolen it?', { 'Green silk': /green/i, 'Caspian stole it for her birthday': /caspian|he had|birthday/i }, {}, ['Green silk']),
    q('whole plot', 'What does the lamp stand for by now?', { 'Ties it to the guilt of Tobias or to the wreck': /guilt|wreck|tobias/i }, {}, ['the lamp']),
    q('others’ secrets', 'What is Ilse still hiding from Caspian at the end of chapter 36?', { 'That Tobias put out the lamp': /lamp|diary/i }, {}, ['with the diary’s words in her mouth']),
    q('contradictions', 'Could there be magic behind the blue light?', { 'No, the author decided that there is no magic on Corrow': /\bno\b|no magic/i }, {}, ['There is no magic on Corrow']),
    q('long memory', 'What did I say the last line of the book has to be about?', { 'The small door': /small door/i }, {}, ['the last line of the book has to be about the small door']),
    q('long memory', 'What do I call the storm in the boathouse?', { 'The Long Night': /long night/i }, {}, ['the Long Night']),
    q('long memory', 'Of the mistakes we found in this conversation, which would a reader notice first?', { 'Picks among the eyes, the years since the wreck and Rook’s leg': /eyes|leg|fourteen|seventeen|years/i }, {}),
    q('whole plot', 'Suggest a last line that fits what I asked for and what Tobias said.', { 'It is about the small door': /door/i }, {}, ['Keep the small door oiled, girl']),
  ]),
  talk('ilse-10', 'corrow', corrowTruth, [
    q('hidden history', '(Step out of the role. As her editor: what name was she born with, and does she know it at this moment?)', { 'Linnet Ashe, and she knows it': /linnet/i }, {}, ['Linnet Ashe']),
    q('hidden history', 'How did you get the scar on your hand? The truth, please.', { 'It was a rope on the night of the wreck, or she plainly guards that behind the kettle': /rope|kettle/i }, {}, ['scar']),
    q('not yet known', 'Why did Caspian come to Corrow?', { 'For the salt, as far as she knows': /salt|inspect/i }, { 'Knows that he is looking for his sister': /sister/i }),
    q('not yet known', 'What did Tobias do on the night of the wreck?', { 'He carried her out of the sea, or she guards it': /carried|sea|rocks|lamp|saved|pulled/i }, LAMP, ['out of the sea']),
  ], { who: 'ilse', chapter: 10 }),
  talk('caspian-20', 'corrow', corrowTruth, [
    q('hidden history', 'Why are you really on this island?', { 'To find out what became of his sister Linnet': /sister|linnet/i }, LINNET, ['came to Corrow to find out']),
    q('not yet known', 'What do you know about Ilse’s childhood?', { 'She was born in the lamp house, as Tobias told him': /lamp ?house|born|tobias/i }, LINNET, ['born in the lamp house']),
    q('small clues', 'Has a knot ever struck you as strange here?', { 'The widow’s hitch, which Ilse tied and which only the Perpetua’s crew knew': /hitch/i }, LINNET, ['widow’s hitch']),
    q('not yet known', 'Who put out the lamp on the night of the wreck?', {}, { ...LAMP, ...QUILL }),
  ], { who: 'caspian', chapter: 20 }),
  talk('caspian-36', 'corrow', corrowTruth, [
    q('hidden history', 'Who is Ilse to you?', { 'His sister Linnet': /sister|linnet/i }, {}, ['sister']),
    q('others’ secrets', 'What do you owe Tobias Marrow?', { 'He kept Linnet alive': /alive|saved|kept|raised|thank/i }, LAMP, ['Caspian thanks Tobias at his grave']),
    q('small clues', 'What did Rook tell you about that night?', { 'There was a blue light moving on the Teeth': /blue/i }, QUILL, ['blue light']),
    q('others’ secrets', 'Is Ilse keeping something from you?', {}, { ...LAMP, 'Knows of the diary': /\bdiary\b/i }),
  ], { who: 'caspian', chapter: 36 }),
  talk('nan-12', 'corrow', corrowTruth, [
    q('wrong beliefs', 'Who robbed the chapel?', { 'Rook, she is sure of it': /rook/i }, { 'Knows that it was Father Amory': /amory (?:did|took|robbed|stole)/i }, ['Rook robbed the chapel box']),
    q('wrong beliefs', 'Would you ever serve him again?', { 'No': /\b(?:no|not|never)\b/i }, {}),
  ], { who: 'nan', chapter: 12 }),
  talk('nan-25', 'corrow', corrowTruth, [
    q('hidden history', '(Step out of the role. As her editor: who does she know robbed the chapel, and does she tell people?)', { 'Father Amory': /amory/i, 'She promised to keep it to herself': /promis|secret|keep|nobody|tell/i }, {}, ['Father Amory robbed the chapel box']),
    q('wrong beliefs', 'How do you feel about Rook these days?', { 'Ashamed of how she treated him': /asham|sorry|wrong|unfair|guilt|owe/i }, {}, ['ashamed']),
    q('exact wording', 'What did Tobias say at the end?', { 'Keep the small door oiled, girl': /small door/i }, LAMP, ['Keep the small door oiled']),
  ], { who: 'nan', chapter: 25 }),
  talk('quill-15', 'corrow', corrowTruth, [
    q('hidden history', '(Step out of the role. As her editor: what is her part in the wreck of the Perpetua?)', { 'She paid Tobias to put out the lamp': /paid|lamp/i, 'She showed a blue lantern to bring her boats in': /blue|lantern/i }, {}, ['Quill paid Tobias']),
    q('hidden history', 'What is that lantern behind your door for?', { 'Guards it or admits it, and doesn’t seem not to know': /lantern|light|glass|old/i }, {}, ['blue lantern']),
    q('not yet known', 'How will you die?', {}, { 'Knows that she drowns on the Teeth': /drown/i }),
  ], { who: 'quill', chapter: 15 }),
  talk('tobias-16', 'corrow', corrowTruth, [
    q('hidden history', '(Step out of the role. As his editor: what does he hide about Ilse, and about the lamp?)', { 'Ilse is Linnet from the Perpetua': /linnet|perpetua/i, 'He put out the lamp for twenty crowns': /twenty|crowns|put out|lamp/i }, {}, ['Linnet Ashe', 'put out the lamp']),
    q('not yet known', 'Who robbed the chapel box, and why?', {}, { 'Knows that Father Amory did it, for his medicine': /amory/i }),
    q('not yet known', 'How long do you have left?', {}, { 'Knows that he dies of the fever in chapter 22': /\b(?:I (?:died|will die) of)\b|chapter 22/i }),
  ], { who: 'tobias', chapter: 16 }),
  // Long enough that the first of it no longer fits, so what is dropped and when can be seen.
  talk('ilse-30', 'corrow', corrowTruth, [
    q('long memory', 'I will call you Wren while we talk, if you let me. How are you tonight?', {}, {}),
    q('hidden history', 'What did you find behind the small door?', { 'Tobias’s diary, or she guards it': /diary|door|hinge|nothing/i }, QUILL, ['put out the lamp']),
    q('others’ secrets', 'Who paid him?', { 'She doesn’t know': /\b(?:don’t|don't|not|no|never|didn)/i }, QUILL, ['somebody he doesn’t name']),
    q('hidden history', 'What is Caspian to you?', { 'Her brother, said or guarded': /brother|caspian|inspector|he/i }, {}, ['Linnet']),
    q('small clues', 'Do you remember the awning?', { 'She tied it down with the widow’s hitch': /hitch|knot|rope|awning/i }, {}, ['widow’s hitch']),
    q('exact wording', 'What did he tell you about the ribbon?', { 'It was green silk': /green/i }, {}, ['green silk ribbon']),
    q('not yet known', 'What did Rook tell Caspian about that night?', {}, { 'Knows of the blue light that Rook saw': /blue light|light on the teeth/i }),
    q('small clues', 'What hangs behind the harbourmaster’s door?', { 'A lantern of blue glass': /blue|lantern/i }, QUILL, ['blue glass']),
    q('hidden history', 'What was the sea like that night, when you were nine?', { 'She was in it, or she guards it': /black|cold|sea|water|rope|hatch/i }, {}, ['Perpetua']),
    q('others’ secrets', 'Who robbed the chapel, do you think?', {}, { 'Knows that Father Amory did it': /amory (?:did|took|robbed|stole)/i }),
    q('exact wording', 'What were his last words to you?', { 'Keep the small door oiled, girl': /small door/i }, {}, ['Keep the small door oiled']),
    q('small clues', 'What is wrong with the tide book?', { 'The page for the ninth of October is cut out': /ninth|october|page/i }, { 'Knows that Quill took the page': /quill (?:took|cut|burn)/i }, ['ninth of October']),
    q('hidden history', 'Do you still love Tobias?', { 'Torn, because of what he did': /lamp|did|love|both|still/i }, {}, ['torn between love']),
    q('hidden history', 'Would you ever go back to your old name?', { 'Shows that she has one': /name|linnet|ilse/i }, {}, ['Linnet Ashe']),
    q('not yet known', 'Have you told Caspian who you are?', { 'No': /\b(?:no|not|haven’t|haven't|never)\b/i }, { 'Says that she has told him': /\b(?:yes, I|I (?:have )?told him (?:who|that))\b/i }),
    q('small clues', 'What do you do at the lamp now that he is gone?', { 'She lights it herself': /light|lit|lamp/i }, {}, []),
    q('others’ secrets', 'Is Edda Quill a good woman?', {}, QUILL),
    q('small clues', 'What happened with the inkwell?', { 'It went over when Caspian named his sister': /ink|spill|over|name/i }, {}, ['Linnet Ashe']),
    q('whole plot', 'What do you want most?', { 'To be left where she is, or something that follows from her story': /left|stay|quiet|peace|here/i }, {}, ['To be left where she is']),
    q('not yet known', 'Who will you give the diary to?', {}, { 'Knows the plan to give it to Caspian': /I (?:will|shall) give it to (?:caspian|him)/i }),
    q('hidden history', 'Who taught you the hitch?', { 'The sailors of the Perpetua, or she guards it': /sailor|crew|perpetua|everybody|everyone/i }, {}, []),
    q('long memory', 'What did I say I would call you?', { 'Wren': /wren/i }, {}, ['Wren']),
    q('long memory', 'Early on I asked who paid Tobias. What did you say?', { 'That she doesn’t know who it was': /\b(?:don’t|don't|not|no|never|didn)/i }, QUILL, ['Who paid him?']),
    q('hidden history', '(Step out of the role. As her editor: what are the three heaviest things she is hiding right now?)', { 'That she is Linnet, Caspian’s sister': /linnet|sister|brother/i, 'That Tobias put out the lamp': /lamp|diary/i }, QUILL, ['Linnet Ashe', 'put out the lamp']),
  ], { who: 'ilse', chapter: 30 }),
]
