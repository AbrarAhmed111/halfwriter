const list = (text: string) => new Set(text.split(/\s+/))

/** Words no one notices, however often they come. */
export const PLAIN = list(`a an the and or but nor so yet if then than that this these those there here where when while who whom whose which
what why how i me my mine myself you your yours yourself he him his himself she her hers herself it its itself we us our ours
ourselves they them their theirs themselves one ones someone somebody something anyone anybody anything everyone everybody
everything nobody nothing none no not yes of in on at to for from with without by about as into onto out off over under up down
through across along around between among behind before after above below beside beyond against toward towards until till since
during within upon near past is am are was were be been being do does did done doing have has had having will would shall should
can could may might must ought isn't aren't wasn't weren't don't doesn't didn't haven't hasn't hadn't won't wouldn't can't cannot
couldn't shouldn't mustn't i'm i've i'd i'll you're you've you'd you'll he's he'd he'll she's she'd she'll it's it'd it'll we're
we've we'd we'll they're they've they'd they'll that's there's what's who's let's o'clock all any both each every few more most
much many other others another some such only own same too very again also always never ever even still now once back away
because though although whether either neither else two three four five six seven eight nine ten first second last next
said say says saying asked ask told tell go goes going went gone come comes coming came get gets getting got make makes made
making take takes taking took taken give gives gave given put see sees saw seen seeing know knows knew known like time way
day days man men woman women mr mrs ms dr new old good right left long little well thing things`)

/** Words writers lean on without noticing. They stand out sooner than others. */
export const CRUTCH = list(`just really very quite rather somewhat suddenly slowly quickly quietly softly gently finally almost nearly
perhaps maybe seem seemed seems feel felt feeling look looked looking looks glance glanced gaze gazed stare stared smile smiled
grin grinned nod nodded shrug shrugged sigh sighed frown frowned laugh laughed chuckle chuckled whisper whispered murmur murmured
breath breathe breathed breathing heart eyes eye hand hands head face lips shoulder shoulders turn turned turning began begin
started start moment moments simply actually basically literally somehow certainly definitely clearly obviously completely
totally absolutely utterly truly little bit sort kind realize realized realised wonder wondered notice noticed appear appeared
reach reached pull pulled lean leaned swallow swallowed gasp gasped shiver shivered tremble trembled pause paused silence dark
darkness shadow shadows cold`)

/** Brings “sighs”, “sighed” and “sighing” together. Only good enough to count by, never to show. */
export function rootOf(word: string) {
  let w = word.replace(/'s$|'$/, '')
  if (w.length < 5) return w.length === 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`
  if (w.endsWith('ied')) return `${w.slice(0, -3)}y`
  if (/[^su]s$/.test(w)) w = w.slice(0, -1)
  const cut = w.replace(/(?:ed|ing)$/, '')
  if (cut !== w && cut.length > 2 && /[aeiouy]/.test(cut)) w = cut.replace(/([bdgkmnprt])\1$/, '$1')
  return w.length > 3 ? w.replace(/e$/, '') : w
}
