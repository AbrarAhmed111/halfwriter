/**
 * Words that mean nearly the same in a story, so that “Who extinguished the lighthouse?” finds “I put out the lamp”.
 * Each line is one idea, in the languages asked about most. A short list of what stories are full of, not a dictionary:
 * searching by meaning goes further, for those who turn it on.
 */
const LINES = `
lamp light lighthouse lantern beacon lámpara luz faro linterna lampe lumière phare licht leuchtturm laterne lâmpada farol lampada luce lanterna
extinguish douse snuff darken quench dark apagó apagar apagado apaga éteindre éteint éteignit löschen gelöscht löschte apagou spegnere spense spento
bribe paid pay payment money coin crown shilling gold soborno sobornó pagó dinero payé argent soudoyé geld bezahlt bestochen pagou dinheiro pagò denaro
steal stole stolen thief theft rob robbed robber robbery burgle robar robó ladrón voler volé voleur stehlen gestohlen dieb roubou ladrão rubare rubato ladro
church chapel temple priest shrine iglesia capilla église chapelle kirche kapelle igreja capela chiesa cappella
kill murder slay slain assassinate stab matar mató asesinar asesino tuer tué meurtre töten getötet mord mörder matou assassinar uccidere ucciso omicidio
die death dead perish grave funeral bury buried burial coffin morir murió muerte muerto mourir mort sterben gestorben tod morreu morte morto morì morire
ship boat vessel wreck shipwreck sink sank sunk disaster barco naufragio hundió navire bateau naufrage schiff boot schiffbruch navio nave naufrágio barca
love marry married wedding husband wife kiss amor casarse boda esposo esposa aimer mariage mari femme liebe hochzeit heiraten ehemann ehefrau casamento marido amare matrimonio marito moglie
lie lied deceive deceit pretend mentira mintió mentir mensonge menti lüge gelogen mentiu bugia mentito
secret hide hidden conceal secreto esconder oculto cacher caché geheimnis versteckt segredo escondido segreto nascosto
letter note diary journal message carta diario lettre journal brief tagebuch lettera
mother mum parent madre mère mutter mãe
father dad parent padre père vater pai
sister sibling hermana soeur sœur schwester irmã sorella
brother sibling hermano frère bruder irmão fratello
child kid boy girl daughter son niño niña hijo hija enfant fils fille kind sohn tochter filho filha bambino figlio figlia
fight battle war attack pelea batalla guerra ataque combat guerre kampf krieg schlacht luta batalha lotta battaglia
knife blade sword dagger weapon gun cuchillo espada arma couteau épée messer schwert waffe faca coltello spada
house home cottage manor casa hogar maison haus heim
king queen prince princess crown throne rey reina roi reine könig königin rei rainha regina
sick ill illness fever disease plague enfermo fiebre maladie fièvre krank fieber doente febre malato febbre
wound injury scar hurt herida cicatriz blessure cicatrice wunde narbe ferida ferita
afraid fear scared terrified miedo temor peur angst medo paura
angry anger rage furious enojado ira colère wut zorn raiva rabbia
sea ocean water drown tide mar agua océano mer eau meer wasser água mare acqua
`

/** Words of the same ideas as a word, in the form `stem` gives them. */
export function kinOf(stem: (word: string) => string) {
  const kin = new Map<string, Set<string>>()
  for (const line of LINES.trim().split('\n')) {
    const idea = new Set(line.split(' ').map(stem))
    idea.forEach(w => kin.set(w, new Set([...(kin.get(w) ?? []), ...idea])))
  }
  return kin
}
