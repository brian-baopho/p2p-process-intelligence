// The short questions everybody asks first, matched as a whole: "What do the colours mean?",
// "Where is the bottleneck?", "Can he use SAP?". A sentence either is one of them or it is not, so
// nothing here can pull a longer question in the wrong direction; that one is read word by word.

import type { Step } from '../answer/types.ts'

// ---- Words that stand for each other
const THIS = '(?:this|it|that|this here|(?:the|this|your) (?:app|page|site|website|web app|tool|thing|project|dashboard|demo|application|whole thing))'
const HE = '(?:he|she|they|you|bao|pho|pho duc gia bao|(?:the|this) (?:author|creator|developer|candidate|applicant|person|student|maker|guy|programmer))'
const HIM = '(?:him|her|them|you|bao|pho duc gia bao|(?:the|this) (?:author|creator|developer|candidate|applicant|person|student|guy))'
const HIS = '(?:his|her|their|your|baos|the|the authors|the candidates)'
const DAS = '(?:das|es|dies|das hier|das ganze|das ganze hier|(?:die|diese) (?:app|seite|anwendung|webseite|website|demo)|(?:das|dieses) (?:projekt|tool|dashboard|programm|ding))'
const ER = '(?:er|sie|du|bao|pho duc gia bao|(?:der|dieser) (?:autor|entwickler|bewerber|kandidat|student|ersteller|mensch|programmierer)|(?:die|diese) (?:person|autorin|entwicklerin|bewerberin|kandidatin))'
const IHN = '(?:ihn|sie|dich|ihm|ihr|dir|bao|pho duc gia bao|(?:den|diesen) (?:autor|entwickler|bewerber|kandidaten|studenten)|(?:die|diese) (?:person|bewerberin|kandidatin))'
const SEIN = '(?:seine?n?|ihre?n?|deine?n?|baos|der|die|das|den)'
const TINT = '(?:pink|magenta|red|blue|yellow|orange|golden|black|white|gr[ae]y|colou?red|green)'
const FARBE = '(?:rosa|pink|magenta|rot|blau|gelb|orange|schwarz|weiss|grau|bunt|farbig|gruen)(?:e|en|er|farben\\w*|nen)?'
const DOTS = '(?:dots?|points?|circles?|bubbles?|particles?|little balls?)'
const PUNKTE = '(?:punkte?n?|kreise?|kugeln|partikel)'
const LONGEST = '(?:the )?(?:longest|most time|slowest)'

const step = {
  why: { kind: 'why', measure: 'problem', where: [] },
  slow: { kind: 'why', measure: 'order_paid', where: [] },
  clean: { kind: 'count', measure: 'clean', stat: 'share', where: [] },
  fine: { kind: 'count', measure: 'items', stat: 'count', where: [{ check: 'any', not: true }] },
  trend: { kind: 'trend', measure: 'problem', where: [] },
  risks: { kind: 'rank', by: 'check', measure: 'problem', stat: 'count', where: [] },
  worst: { kind: 'rank', by: 'vendor', measure: 'problem', stat: 'count', where: [] },
  summary: { kind: 'write', what: 'summary', where: [] },
  simple: { kind: 'write', what: 'simple', where: [] },
  first: { kind: 'first' },
  paths: { kind: 'paths', where: [] },
  surprise: { kind: 'surprise' },
} satisfies Record<string, Step>
const about = (topic: string, of?: string): Step => (of ? { kind: 'about', topic, of } : { kind: 'about', topic })

/** `alone`: only as the first question. After an answer the same words point back at it. */
interface Rule {
  steps: Step[]
  en: string[]
  de: string[]
  alone?: true
}

const RULES: Rule[] = [
  // ---- What is this?
  {
    steps: [about('app')],
    en: [
      `what (?:is|s) ${THIS}(?: all)?(?: about| for| good for)?(?: here)?`, 'what (?:is )?am i (?:looking at|seeing)(?: here)?', 'what do i see(?: here)?', `what does ${THIS} do(?: exactly)?`,
      'what (?:is|s) (?:happening|going on)(?: here)?', `why is ${THIS} (?:interesting|important|useful|relevant)`, `what is ${THIS} (?:good|useful) for`, `what (?:can|does) (?:i|you|${THIS}) (?:do|ask|ask you|do here|ask here)(?: with ${THIS})?`,
      `how (?:does|do) (?:${THIS}|i use ${THIS}) ?(?:work)?`, 'what (?:can|could|should) i ask(?: you| here)?', 'help(?: me)?(?: please)?', 'i need help', 'can you help(?: me)?', 'intro(?:duction)?', `tell me (?:more )?about ${THIS}`, `what (?:is|s) new(?: here| in ${THIS})?`, `is ${THIS} a (?:game|dashboard|demo)`,
    ],
    de: [
      `was ist ${DAS}(?: hier)?(?: fuer eine (?:app|seite|anwendung))?`, 'was sehe ich(?: hier)?', 'was passiert(?: hier)?', 'was geht hier vor', `was macht ${DAS}(?: genau)?`, `worum geht(?: es|s)?(?: hier)?(?: bei| in)?(?: dies\\w+ \\w+|${DAS})?`,
      `was kann (?:ich|man|${DAS})(?: hier)?(?: alles)?(?: machen| tun| fragen)?`, 'was kannst du(?: alles)?', 'was koennen sie(?: alles)?', `was soll ${DAS}(?: hier)?`, `wie funktioniert ${DAS}(?: hier)?`, `wozu (?:dient|ist) ${DAS}(?: gut| da)?`, 'hilfe', 'hilf mir',
      '(?:kannst du|koennen sie) mir helfen', `warum ist ${DAS} (?:interessant|wichtig|spannend)`, `was bringt(?: mir)? ${DAS}`, `erzaehl(?:e|en sie)?(?: mir)?(?: mehr)? (?:ueber ${DAS}|davon)`,
    ],
  },
  {
    steps: [about('dots')],
    en: [
      `what (?:do|does|are|is|s) (?:all )?(?:the|these|those|all these|one|a|each|every|this|any)?(?: (?:single|little|small|tiny|many|different))*(?: ${TINT})? ?(?:${DOTS}|colou?rs?|lines?|arcs?)(?: (?:mean|means|stand for|stands for|show|shows|represent|represents))?(?: here| in the picture)?`,
      `what (?:do|does|are|is|s) (?:the|these|those|all the) ${TINT}(?: (?:ones?|things?|stuff|cloud))?(?: (?:mean|stand for|here))*`, `(?:what|which) colou?r (?:is|means|stands for) (?:what|which|rework)`,
      `why (?:do|are|is) (?:the|these|some|some of the|all the|all|so many)? ?(?:${TINT} )?${DOTS} (?:mov\\w+|walk\\w*|danc\\w+|jump\\w*|fly\\w*|float\\w*|${TINT}|out(?: of(?: the)? line)?|not in(?: the)? line|leav\\w+ the line|step\\w* out(?: of line)?)`,
      `why are (?:they|some) ${TINT}`, 'what (?:is|s) (?:moving|flying|jumping)(?: here)?', '(?:what does|how do i read|explain) (?:the|this) (?:picture|chart|animation|graphic|visuali[sz]ation|diagram)(?: (?:show|mean))?', '(?:the )?legend', '(?:colou?r|colou?rs)',
    ],
    de: [
      `was (?:bedeuten|bedeutet|sind|ist|zeigen|zeigt|heissen) (?:die|diese|all die|all diese|ein|ein einzelner|der|jeder|dieser)?(?: (?:kleinen|vielen|ganzen|einzelnen))*(?: ${FARBE})? ?(?:${PUNKTE}|farben?|linien?|boegen)(?: hier| im bild)?`, `was (?:sind|bedeuten) (?:die|diese) ${FARBE}(?: da| hier)?`,
      `(?:wofuer|fuer was) (?:stehen|steht) (?:die|diese|der|ein|jeder)?(?: ${FARBE})? ?(?:${PUNKTE}|farben?)`, `welche farbe (?:bedeutet|steht fuer) was`, `warum (?:bewegen|bewegt) sich (?:die|der|diese)? ?(?:${FARBE} )?${PUNKTE}`,
      `warum (?:tanzen|laufen|springen|scheren|fallen|fliegen|sind|stehen) (?:manche|einige|die|diese|so viele|viele)?(?: ${FARBE})? ?${PUNKTE} ?(?:aus der reihe|aus|raus|${FARBE}|nicht in der reihe)?`, '(?:was zeigt|wie lese ich|erklaer\\w*(?: mir)?) (?:das|die|diese|dieses) (?:bild|grafik|animation|diagramm|darstellung)', 'was bewegt sich(?: da| hier)?', '(?:die )?(?:legende|farben)',
    ],
  },

  { steps: [about('still')], en: [`why (?:does|do|is|are|did) (?:nothing|not anything|the ${DOTS}|the dots|it|they|the animation|everything)(?: not| nothing)? ?(?:mov\\w*|walk\\w*|stop\\w*|standing still|frozen|stuck|still)(?: moving| any ?more| walking)?`, `why (?:dont|doesnt|arent|isnt) (?:the ${DOTS}|it|they|anything) (?:mov\\w*|walk\\w*)`], de: [`warum (?:bewegt|bewegen|passiert|laeuft|laufen|stehen|steht) (?:sich )?(?:nichts|hier nichts|die ${PUNKTE} nicht(?: mehr)?|die ${PUNKTE}(?: still)?|es nicht|(?:hier )?(?:alles|das bild) still)`] },

  // ---- Who made it?
  {
    steps: [about('author')],
    en: [
      `(?:did|has) ${HE} (?:really )?(?:do|did|done|build|built|make|made|write|written|create|created|develop|developed) (?:all )?(?:of )?${THIS}(?: all)?(?: (?:alone|(?:by|for) (?:himself|herself|themselves|yourself)|on (?:his|her|their|your) own))?`,
      `is ${THIS} (?:really )?${HIS}(?: own)? work`, `was ${THIS} (?:made|built|done|created) by (?:one person|a team|a company|a student)`, `is ${THIS} (?:a )?(?:team|group|solo|student|university|private|personal) (?:project|work)`, `(?:did (?:anyone|anybody|somebody|someone)|who) (?:help|helped)(?: ${HIM})?(?: with ${THIS})?`, `whose (?:app|page|work|project) is ${THIS}`, 'about (?:the author|you|bao)',
    ],
    de: [
      `hat ${ER} ${DAS} (?:alles |wirklich |ganz )*(?:(?:allein|alleine|selbst|selber|im alleingang) )?(?:gemacht|gebaut|entwickelt|programmiert|geschrieben|erstellt)`, `ist ${DAS} (?:wirklich )?${SEIN}(?: eigenes?)? (?:arbeit|werk|projekt)`, `wer hat(?: dabei| da| ihm| ihr)? (?:mit)?geholfen`,
      `ist ${DAS} (?:ein|eine) (?:team|gruppen|einzel|uni|studien|privat)(?:projekt|arbeit|es projekt)`, `wessen (?:app|seite|projekt|arbeit) ist ${DAS}`, `(?:von wem|wem) (?:ist|stammt|gehoert) ${DAS}`,
    ],
  },
  {
    steps: [about('author')],
    alone: true,
    en: [`who is (?:responsible|behind|in charge)(?: (?:for|of) ${THIS}| ${THIS})?`],
    de: [`wer hat ${DAS} (?:gemacht|gebaut|entwickelt|programmiert|erstellt|geschrieben)`, `wer ist (?:dafuer |hier |hierfuer )?(?:verantwortlich|zustaendig)(?: (?:dafuer|hierfuer|fuer ${DAS}))?`],
  },
  // After an answer about the data, the same question asks for the culprit.
  { steps: [{ kind: 'missing', topic: 'people', where: [] }], en: [`who is (?:responsible|in charge)(?: (?:for|of) ${THIS})?`], de: [`wer ist (?:dafuer |hier |hierfuer )?(?:verantwortlich|zustaendig)(?: (?:dafuer|hierfuer|fuer ${DAS}))?`] },
  {
    steps: [about('hire')],
    en: [`when (?:can|could|would) ${HE} (?:start|begin|join)(?: work\\w*)?`, `what (?:is|are|s) ${HE} looking for`, `(?:is|are) ${HE} (?:looking for (?:a )?(?:job|work)|available|free|open to work)(?: (?:full time|part time|now|soon))?`, `how many hours can ${HE} work`],
    de: [`(?:ab )?wann (?:kann|koennte|koennten) ${ER} (?:anfangen|starten|beginnen|loslegen)`, `was sucht ${ER}`, `sucht ${ER} (?:einen |eine )?(?:job|arbeit|stelle|praktikum)`, `(?:ist|sind) ${ER} (?:noch )?(?:verfuegbar|frei)`, `wie viele stunden kann ${ER} arbeiten`],
  },
  {
    steps: [about('whyhire')],
    en: [`why (?:should|would|must) (?:i|we|anyone|a company|one) (?:hire|employ|take|invite|choose|pick|interview) ${HIM}`, `why ${HIM}`, `is ${HE} (?:any )?(?:good|qualified|suitable|competent)`, `is ${HE} a good (?:fit|candidate|hire|match|choice|analyst)`, `what makes ${HIM} (?:special|different|stand out|a good candidate|unique)`, `(?:can|could|should|may) (?:i|we) (?:hire|employ|invite|interview) ${HIM}`, `is ${HE} worth (?:it|hiring|a call|an interview)`],
    de: [`warum (?:sollte|sollten|soll|sollen) (?:ich|wir|man|ein unternehmen) ${IHN} (?:einstellen|nehmen|einladen|waehlen)`, `warum (?:gerade |ausgerechnet )?${IHN}`, `(?:ist|sind) ${ER} (?:gut|geeignet|qualifiziert|gut geeignet)`, `passt ${ER} (?:zu uns|zur stelle|ins team)`, `was zeichnet ${IHN} aus`, `was macht ${IHN} (?:besonders|aus)`, `(?:kann|koennen|sollte|sollten|soll) (?:ich|wir|man) ${IHN} (?:einstellen|einladen|anstellen)`],
  },
  {
    steps: [about('cv')],
    en: [`(?:(?:can|could|may) i (?:see|get|have|download|read) |do you have |is there |where is |show me |send me )?(?:a |an |any )?(?:${HIS} )?(?:cv|resume|curriculum vitae)(?: please| somewhere)?`],
    de: [`(?:(?:kann|koennte|darf) ich |gibt es |hast du |haben sie |wo ist |wo finde ich |zeig mir |schick mir )?(?:einen |auch einen )?(?:${SEIN} )?(?:lebenslauf|cv)(?: (?:sehen|haben|bekommen|herunterladen|lesen|ansehen))?`],
  },
  {
    steps: [about('unlisted', 'phone')],
    en: [`(?:what (?:is|s) )?(?:${HIS} )?(?:phone|mobile|telephone|cell)(?: ?(?:phone )?number)?`, `(?:does|do) ${HE} have a (?:phone|mobile)(?: number)?`, `(?:can|could|may) i (?:call|phone|ring) ${HIM}`],
    de: [`(?:wie (?:ist|lautet) |was ist )?(?:${SEIN} )?(?:telefonnummer|handynummer|nummer|telefon)`, `(?:kann|darf) ich ${IHN} anrufen`, `hat ${ER} (?:eine )?(?:telefonnummer|handynummer)`],
  },
  {
    steps: [about('unlisted', 'place')],
    en: [`where (?:is|are|does|do|s) ${HE} (?:based|live|living|located|from|come from|at|now)(?: now| currently| from)?`, `where in germany (?:is|does) ${HE}(?: live)?`, `what (?:is|s) ${HIS} (?:address|location)`],
    de: [`wo (?:wohnt|lebt|sitzt|ist|studiert) ${ER}(?: gerade)?`, `woher (?:kommt|stammt) ${ER}`, `(?:aus|in) welche\\w* (?:stadt|land) (?:kommt|lebt|wohnt) ${ER}`, `wie (?:ist|lautet) ${SEIN} adresse`],
  },
  {
    steps: [about('unlisted')],
    en: [`(?:does|do) ${HE} (?:need|have)(?: a| an| any)? (?:visa|work permit|work visa|residence permit|sponsorship)`, `is ${HE} allowed to work(?: in germany| here)?`, `how old (?:is|are) ${HE}`, `what (?:is|s) ${HIS} (?:nationality|age|birthday|gender|religion)`, `is ${HE} (?:married|single|male|female|a man|a woman)`, `(?:does|do) ${HE} have (?:kids|children|a family|a driving licen[cs]e)`],
    de: [`(?:braucht|hat) ${ER} (?:ein |eine |einen )?(?:visum|arbeitserlaubnis|aufenthaltstitel|fuehrerschein|kinder|familie)`, `darf ${ER} (?:in deutschland |hier )?arbeiten`, `wie alt (?:ist|bist|sind) ${ER}`, `welche (?:nationalitaet|staatsangehoerigkeit|staatsbuergerschaft) hat ${ER}`, `ist ${ER} (?:verheiratet|ein mann|eine frau)`],
  },
  {
    steps: [about('interview')],
    en: [`what was (?:the )?(?:hardest|most difficult|trickiest|toughest|most challenging|biggest challenge|most fun)(?: part| thing| bit)?(?: (?:about|of|with|in) ${THIS}| for ${HIM})?`, `what (?:did|have|has) ${HE} (?:learn|learned|learnt|struggle with)(?: (?:from|by|with|in|while building) ${THIS})?`, `what would ${HE} do differently(?: next time)?`, `what (?:are|is|s) ${HIS} (?:strengths?|weakness(?:es)?|strengths and weaknesses|goals?|hobbies|motivation)`, `what (?:is|s) ${HE} like`, `where (?:does|do) ${HE} see (?:himself|herself|themselves|yourself) in \\w+ years`],
    de: [`was war (?:(?:am|das|die) )?(?:schwierigsten?|schwersten?|haertesten?|groesste herausforderung|schwierigste)(?: daran| dabei| hier)?(?: fuer ${IHN})?`, `was (?:hast du|hat ${ER}|haben sie) (?:dabei |daraus |hier |daran )?gelernt`, `was wuerdes?t? ${ER} (?:beim naechsten mal )?anders machen`, `was (?:sind|ist) ${SEIN} (?:staerken?|schwaechen?|staerken und schwaechen|ziele?|hobbys|motivation)`],
  },
  { steps: [about('skills')], en: [`can ${HE} (?:program|programme|code|write code|develop software)`, `is ${HE} (?:a |an )?(?:good )?(?:programmer|developer|coder|engineer|data analyst|analyst)`, `what (?:can|could) ${HE} do(?: for (?:us|me))?`, `what is ${HE} good at`], de: [`kann ${ER} (?:gut )?(?:programmieren|coden|code schreiben|entwickeln)`, `ist ${ER} (?:ein )?(?:guter? )?(?:programmierer|entwickler|datenanalyst|analyst)`, `was kann ${ER}(?: alles| gut)?`] },
  { steps: [about('sapskill')], en: [`can ${HE} (?:use|work with|handle|do|operate) (?:sap|s4|s 4hana|an erp(?: system)?)`, `(?:is|are) ${HE} (?:familiar|experienced) (?:with|in) (?:sap|erp)`], de: [`kann ${ER} (?:sap|mit sap (?:umgehen|arbeiten)|sap bedienen)`, `kennt (?:sich )?${ER}(?: sich)? (?:mit )?(?:sap|erp)(?: aus)?`] },
  { steps: [about('experience')], en: [`has ${HE} (?:ever |already )?(?:worked|had a job|got experience)(?: before| anywhere| already)?`, `where (?:did|has) ${HE} worked?(?: before)?`], de: [`hat ${ER} (?:schon |schon mal |bereits )?(?:gearbeitet|erfahrung|berufserfahrung|praxis|praktische erfahrung)(?: gesammelt)?`, `wo hat ${ER} (?:bisher |schon |vorher )?gearbeitet`] },
  { steps: [about('languages')], en: [`(?:does|do|can) ${HE} speak \\w+`, `which languages (?:does|do|can) ${HE} speak`], de: [`(?:spricht|sprichst|kann) ${ER} (?:gut |fliessend )?(?:deutsch|englisch|vietnamesisch)`, `welche sprachen (?:spricht|kann) ${ER}`] },
  {
    steps: [about('worktime')],
    en: [`how long did (?:${THIS}|${HE}|it) (?:take|need|work)(?: ${HE})? (?:to (?:build|make|do|create|develop|program|code|finish)|on|for)(?: ${THIS})?`, `how (?:long|much time|many hours) (?:did|has|have) ${HE} (?:work|worked|spend|spent|invest|invested)(?: (?:on|in|into))?(?: ${THIS})?`, `how much (?:work|effort|time) (?:was|is|went into) ${THIS}`, `when (?:was|did) (?:${THIS}|${HE}) (?:built|made|created|build|make|create|start|finish)(?: ${THIS})?`],
    de: [`wie lange (?:hat|haben) (?:${ER} (?:daran |dafuer |dazu )?(?:gebraucht|gearbeitet|gebaut|programmiert)|(?:die entwicklung|der bau|die arbeit(?: daran)?|das bauen|das programmieren) gedauert)`, `wie viel (?:arbeit|zeit|aufwand) (?:steckt|war|steckte) (?:darin|drin|da drin|dahinter|dafuer noetig|${DAS}|in \\w+ \\w+)`, `wann (?:wurde ${DAS} (?:gebaut|gemacht|entwickelt|erstellt)|hat ${ER} ${DAS} (?:gebaut|gemacht|entwickelt))`],
  },

  // ---- How does it work, and is it right?
  {
    steps: [about('model')],
    en: [`(?:which|what) (?:(?:ai|llm|language|kind of|type of) )*(?:ai|llm|model|language model|chatbot)(?: model)? (?:do you use|is ${THIS}|are you|(?:runs|powers|drives) ${THIS}|is (?:used|behind|running)(?: (?:here|${THIS}))?|does ${THIS} use)`, `(?:are|is) (?:you|${THIS}) (?:a |an )?(?:real |actual |genuine )?(?:ai|bot|robot|chatbot|human|language model|person|machine)`, `am i (?:talking|speaking|chatting) (?:to|with) (?:a |an )?(?:real )?(?:ai|bot|robot|human|person|machine)`, `(?:is there|where is) (?:a |an |the )?(?:real |any )?ai(?: (?:in|behind|inside) ${THIS}| here)?`, `does ${THIS} use (?:a |an )?(?:real )?(?:ai|chatgpt|gpt|gemini|llm|language model)`, 'who answers(?: my questions| here)?'],
    de: [`welche(?:s|r)? (?:ki|sprachmodell|ki modell|modell|kuenstliche intelligenz)(?: modell)? (?:ist das|bist du|(?:nutzt|nutzen|verwendet|verwenden|benutzt) (?:du|ihr|sie|${DAS})|steckt (?:dahinter|dahinter hier)|laeuft (?:hier|dahinter|im hintergrund)|(?:wird|kommt) (?:hier |da )?(?:genutzt|verwendet|benutzt|zum einsatz))`, `(?:bist du|ist ${DAS}|sind sie) (?:eine? )?(?:echte?r? |richtige?r? )?(?:ki|bot|roboter|mensch|chatbot|sprachmodell|maschine)`, `(?:gibt es|steckt)(?: hier| da)? (?:eine )?(?:echte )?ki(?: (?:dahinter|drin|darin|in \\w+ \\w+))?`, `nutzt ${DAS} (?:eine )?(?:echte )?(?:ki|chatgpt)`, 'wer antwortet(?: hier| mir)?', `spreche ich (?:hier )?mit (?:eine[mr]|der) (?:ki|bot|mensch|menschen|roboter|maschine)`],
  },
  {
    steps: [about('tested')],
    en: [`how (?:did|do) (?:you|${HE}) (?:test|check|verify|validate|prove)(?: ${THIS}| (?:the|these|your) (?:numbers|data|results))?`, `how (?:was|is|were|are) (?:${THIS}|(?:the|these) (?:numbers|results|data)) (?:tested|checked|verified|validated)`, `(?:is|was|are) (?:${THIS}|(?:the|these) numbers) (?:tested|checked|verified)`, `(?:can|should|may) i (?:trust|believe|rely on) (?:${THIS}|you|(?:the|these|your) (?:numbers|results|figures|answers))`, `are (?:the|these|your) (?:numbers|figures|results|answers) (?:right|correct|reliable|accurate|true|real)`, `how (?:reliable|accurate|correct|trustworthy) (?:is|are) (?:${THIS}|(?:the|these) (?:numbers|figures|results|data))`, 'how do (?:you|i) know(?: that| this)?(?: (?:is|this is|that is) (?:true|right|correct))?'],
    de: [`wie (?:wurden?|werden|wird) (?:${DAS}|(?:die|diese) (?:zahlen|daten|ergebnisse)) (?:getestet|geprueft|ueberprueft|kontrolliert|verifiziert)`, `wie (?:testest|pruefst|testen|pruefen) (?:du|sie|ihr) ${DAS}`, `(?:stimmen|sind) (?:die|diese) (?:zahlen|ergebnisse)(?: (?:richtig|korrekt|geprueft|getestet|verlaesslich|zuverlaessig))?`, `kann ich (?:den zahlen|diesen zahlen|dem|dir|ihnen|der app|dieser app|den daten) (?:ver)?trauen`, `wie (?:verlaesslich|zuverlaessig|genau|sicher|vertrauenswuerdig) (?:ist|sind) (?:${DAS}|(?:die|diese) (?:zahlen|daten|ergebnisse))`, 'woher (?:weisst du|wissen sie|weiss die app|weiss die ki) das'],
  },
  {
    // After an answer this asks about the number just given: its definition and its query.
    steps: [about('numbers')],
    alone: true,
    en: [`where (?:does|did) (?:this|that|the|your) (?:number|figure|value)(?: \\d+)? come from`, `where is (?:this|that|the) (?:number|figure)(?: \\d+)? from`, `how (?:do|did) you (?:get|calculate|compute|count|work out)(?: (?:this|that|these|the|your))?(?: (?:numbers?|figures?|results?))?`, `how (?:is|are|was|were) (?:this|that|the|these) (?:numbers?|figures?)(?: \\d+)? (?:calculated|computed|counted|worked out)`],
    de: [`(?:woher|wo) (?:kommt|stammt) (?:die|diese|der|dieser)? ?(?:zahl|wert)(?: \\d+)?(?: her)?`, `wie (?:wurden?|wird|werden) (?:diese|die) zahl(?:en)?(?: \\d+)? (?:berechnet|ermittelt|gezaehlt)`, 'wie (?:rechnest|zaehlst|kommst|rechnen|kommen) (?:du|sie)(?: das| auf diese zahl| darauf)?'],
  },
  { steps: [about('code')], en: [`is (?:${THIS}|the code|your code) (?:open source|public|free to use)`, `(?:what|which) licen[cs]e(?: (?:does ${THIS}|is ${THIS}) ?(?:have|use|under)?)?`, `(?:can|may) i (?:use|copy|fork|reuse|see|read) (?:the|this|your) (?:source )?code`], de: [`ist (?:${DAS}|der code) (?:open source|quelloffen|oeffentlich|frei verfuegbar)`, `(?:welche|unter welcher) lizenz(?: hat \\w+(?: \\w+)?| steht \\w+(?: \\w+)?)?`, `(?:kann|darf) ich den (?:quell)?code (?:nutzen|verwenden|kopieren|sehen|lesen|ansehen)`] },
  { steps: [about('built')], en: [`(?:what|which) (?:tools?|tech|technology|technologies|software|languages?|libraries|frameworks?|programs?|stack)(?: \\w+)? (?:did|do|does|has|have|was|were|is|are) (?:${HE}|${THIS}|you)? ?(?:use|used|using|built with|behind ${THIS})`], de: [`(?:welche[rs]?|was fuer(?: eine?)?) (?:tools?|technik|technologien?|programme?|software|sprachen?|programmiersprachen?|werkzeuge?|bibliotheken) (?:hast du|hat ${ER}|haben sie|wurden?|kommt|steckt|nutzt ${DAS})(?: hier| dafuer)? ?(?:genutzt|benutzt|verwendet|eingesetzt|zum einsatz|dahinter|dafuer)?`] },
  {
    steps: [about('file')],
    en: [`how (?:long|hard|difficult|much work) (?:would|does|will|is) (?:it|the setup|setup|the installation)(?: take| be)? to (?:set up|install|introduce|implement|roll out|connect|use)(?: ${THIS})?(?: (?:for us|in my company|at our company|with our data))?`, `(?:how|what) do i (?:need to )?(?:install|set up|connect)(?: ${THIS})?`, `do i (?:have|need) to install (?:anything|something|a program)`, `does ${THIS} (?:also )?work with (?:sap|our sap|my sap|our data|my data|our system|our erp|oracle|other (?:data|systems?|companies)|excel|csv)`, `can ${THIS} (?:read|open|use|connect to|work with|analy[sz]e|handle) (?:sap|our sap|sap data|our erp|our data|my data|excel|csv|other data)(?: files?)?`, `(?:can|could) (?:i|we) use (?:${THIS}|you) (?:for|with|in|at) (?:our|my) (?:company|data|own data|process|purchasing|team)`],
    de: [`funktioniert ${DAS} (?:auch )?mit (?:sap|unserem sap|unseren daten|meinen daten|unserem system|unserem erp|anderen daten|oracle|excel)`, `wie (?:lange dauert|aufwendig ist|schwer ist) (?:die einrichtung|die installation|die einfuehrung|der anschluss)`, `muss ich (?:etwas|was|ein programm) installieren`, `kann ${DAS} (?:auch )?(?:sap|sap daten|excel|csv|unsere daten|andere daten) (?:lesen|oeffnen|einlesen|auswerten|verarbeiten)`, `(?:kann|koennen|koennten) (?:ich|wir) ${DAS} (?:auch )?(?:fuer|mit|in|bei) (?:unsere?[nm]?|meine?[nm]?|uns)(?: (?:firma|unternehmen|daten|eigenen daten|prozess|einkauf))? ?(?:nutzen|verwenden|einsetzen)?`],
  },

  // ---- What came out?
  {
    steps: [step.why],
    en: [
      `what (?:is|was|s|are|were) the (?:(?:main|key|most important|central|biggest|core|big|single biggest) )?(?:findings?|insights?|results?|takeaways?|message|point|conclusions?|learnings?|lesson|story)(?: (?:here|of ${THIS}|from ${THIS}|from the data|in the data))?`,
      `what (?:did|have|has) (?:${HE}|we) (?:find|found|find out|found out|discover|discovered)(?: here| in the data)?`, 'what (?:does|do) (?:the|this) data (?:say|show|tell)(?: us| me)?', '(?:so what|tl ?dr|bottom line|in one sentence|in a nutshell)', '(?:give me |show me )?(?:the )?(?:gist|highlights|short version|key points?|main points?|key findings?|main findings?)',
    ],
    de: [
      `was (?:ist|war) (?:die|das|dein|ihr) (?:(?:wichtigste|zentrale|groesste|entscheidende) )?(?:erkenntnis|ergebnis|fazit|aussage|botschaft|befund|kernaussage|haupterkenntnis|hauptergebnis|geschichte)(?: hier| daraus)?`, `was (?:sind|waren) (?:die|deine|ihre) (?:(?:wichtigsten|zentralen) )?(?:erkenntnisse|ergebnisse|befunde|kernaussagen)`,
      `was (?:hast du|hat ${ER}|haben sie|wurde|kam) (?:dabei )?(?:herausgefunden|heraus|raus|entdeckt)`, 'was (?:sagen|zeigen)(?: uns)? (?:die|diese) daten(?: uns)?', '(?:das )?fazit(?: bitte)?', '(?:und )?(?:in einem satz|kurz gesagt|auf den punkt)', '(?:das wichtigste|die wichtigsten punkte)(?: in kuerze| kurz)?',
    ],
  },
  { steps: [step.summary], en: ['(?:(?:give|show|get)(?: me| us)? )?(?:an |the |a )?(?:quick |short |brief )?(?:overview|summary)(?: please)?', '(?:sum|wrap) (?:it|this|that|everything|all) up'], de: ['(?:(?:gib|zeig|zeige|geben sie|zeigen sie|mach)(?: mir| uns)? )?(?:einen |eine |den |die )?(?:kurzen? |schnellen? )?(?:ueberblick|uebersicht|zusammenfassung)(?: bitte)?', 'fass(?:e)? (?:das|alles|es)(?: bitte| kurz)? zusammen'] },
  { steps: [step.risks], en: [`what (?:are|is|s) the (?:(?:main|biggest|top|key|greatest|worst) )?risks?(?: (?:here|in ${THIS}|for us))?`, 'how risky is (?:that|this|it)', 'where (?:are|is) the (?:biggest )?risks?'], de: ['was (?:sind|ist) (?:die|das|hier die|hier das) (?:(?:groessten?|wichtigsten?|hoechsten?) )?risik(?:en|o)(?: hier)?', 'welche risiken (?:gibt es|sehen sie|siehst du|bestehen)(?: hier)?', 'wo (?:sind|liegen|ist|liegt) (?:die|das) (?:groessten? )?risik(?:en|o)', 'wie riskant ist (?:das|es)'] },
  {
    steps: [step.clean],
    en: ['(?:is|does) (?:the|this|our|that|their) (?:process|company|purchasing|procurement|purchasing process|p2p process) (?:good|healthy|ok|okay|fine|(?:run|running|work|working|do|doing|going) (?:well|fine|smoothly|ok|okay)|efficient|working|in good shape)', '(?:are (?:we|they)|is the company|how (?:are (?:we|they)|is the company|is it|is the process)) (?:doing|running|going)(?: well| good| ok| okay)?', 'what (?:is|s) (?:going|working|running) (?:well|right|good|fine)', 'what works(?: well)?(?: here)?', 'how (?:good|healthy|bad|efficient) is (?:the|this|our|their) (?:process|company|purchasing|procurement)'],
    de: ['(?:ist|laeuft|funktioniert) (?:der|unser|dieser|ihr) (?:prozess|einkauf|ablauf|einkaufsprozess) (?:gut|gesund|ok|okay|in ordnung|effizient|rund|sauber)', 'was (?:laeuft|klappt|funktioniert)(?: hier| denn)?(?: (?:gut|richtig|rund))?', 'wie (?:gut|gesund|schlecht|effizient) (?:ist|laeuft|funktioniert) (?:der|unser|dieser|ihr) (?:prozess|einkauf|einkaufsprozess|ablauf)', '(?:stehen|sind) wir gut(?: da)?', 'wie (?:stehen wir da|laeuft es|laeufts)(?: insgesamt| hier)?', 'laeuft (?:es|alles) gut'],
  },
  { steps: [step.fine], en: ['how many (?:items|orders|purchases|dots) (?:are|were|went) (?:fine|ok|okay|clean|good|right|in line|without (?:a |any )?(?:problems?|issues?)|through without (?:a |any )?(?:problems?|issues?))', 'how many (?:items|orders|purchases) have no (?:problems?|issues?)'], de: ['wie viele (?:positionen|bestellungen|einkaeufe|punkte) (?:sind|waren|laufen|liefen) (?:in ordnung|ok|okay|fehlerfrei|sauber|gut|richtig|in der reihe|ohne (?:ein )?problem(?:e)?(?: durch)?)', 'wie viele (?:positionen|bestellungen) haben kein(?:e)? probleme?'] },
  { steps: [step.trend], alone: true, en: ['(?:is|are) (?:it|this|that|things|everything|the process|the situation) (?:getting|becoming|going) (?:any |a lot |much )?(?:better|worse)', '(?:is|are) (?:it|things|we|they|the process) improving', '(?:does|did) (?:it|things) (?:get|improve)(?: any)?(?: better| worse)?'], de: ['wird (?:es|das|alles) (?:besser|schlimmer|schlechter)', '(?:ist|wurde) (?:es|das) (?:besser|schlechter|schlimmer)(?: geworden)?', '(?:verbessert|verschlechtert) sich (?:das|es|etwas|der prozess|die lage)'] },
  {
    steps: [step.slow],
    en: ['(?:where|what) (?:is|are|s) (?:the|our) (?:bottlenecks?|hold ?ups?|biggest delays?|delays?)', `what takes (?:${LONGEST}|so long)`, `which (?:step|part|stage|phase|leg) (?:takes|is|needs) ${LONGEST}(?: time)?`, 'where (?:do|does) (?:we|they|it|the process) (?:lose|waste|spend)(?: the most| most| all this| our)? time', '(?:where|how) (?:does|is) (?:the|all the) time (?:go|lost|spent)', 'how (?:can|could|do) we (?:get|be|become|go) (?:faster|quicker)', 'how (?:can|could|do) we speed (?:(?:this|it|things|the process) up|up(?: (?:this|the process|things))?)', 'where (?:can|could) we save time'],
    de: ['(?:wo|was) (?:ist|sind|liegt|liegen) (?:hier )?(?:der|die|das|unser|unsere) (?:engpass|engpaesse|flaschenhals|flaschenhaelse|nadeloehr)', 'was dauert (?:hier |denn )?(?:am laengsten|so lange?)', 'welche[rs]? (?:schritt|abschnitt|etappe|phase|teil) (?:dauert|braucht|ist) (?:am laengsten|am langsamsten)', 'wo (?:verlieren wir|geht|bleibt|liegt|verliert man|vergeht)(?: hier)?(?: (?:die|am meisten|viel|die meiste|so viel|unsere))* zeit(?: verloren| drauf| hin)?', 'wie (?:werden|koennen|koennten|wuerden) wir (?:hier )?schneller(?: werden)?', 'wie (?:koennen|koennten) wir (?:das|es|den prozess|die zeit) (?:beschleunigen|verkuerzen)', 'wo (?:koennen|koennten) wir zeit (?:sparen|einsparen|gewinnen)'],
  },
  { steps: [step.worst], en: ['(?:which|what) (?:vendor|supplier)s? (?:should|do|must) (?:i|we) (?:talk to|speak to|speak with|talk with|call|contact|write to|look at|worry about)(?: first| now)?', 'whom? (?:should|do) (?:i|we) (?:call|talk to|speak to|speak with|contact)(?: first| now)?'], de: ['mit welche[mn] lieferanten (?:sollte|sollten|muss|muessen|soll|sollen) (?:ich|wir)(?: (?:zuerst|als erstes|dringend|mal))? (?:sprechen|reden)', '(?:wen|welche[nr]? lieferanten?) (?:sollte|sollten|muss|muessen|soll|sollen) (?:ich|wir)(?: (?:zuerst|als erstes))? (?:anrufen|ansprechen|kontaktieren|ansehen)'] },
  {
    steps: [step.first],
    en: ['what (?:do|should|can|could|must) (?:i|we) do(?: (?:now|next|first|here))?', 'where (?:do|should) (?:i|we) (?:start|begin)', '(?:what is|whats) (?:the )?(?:next step|solution|recommendation)', 'and now', 'what now', 'what (?:is|would be) your (?:advice|recommendation|suggestion)', 'what do you (?:recommend|suggest|advise)', 'how (?:can|could|do) we (?:get|be|become|do) better', 'what (?:would|could|can|might|will) help(?: (?:here|most|us|the most))?', 'any (?:recommendations?|suggestions?|advice)'],
    de: ['wie (?:werden|koennen|koennten) wir (?:hier )?besser(?: werden)?', 'was (?:mache|machen|tue|tun|soll|sollen|sollte|sollten|kann|koennen|muss|muessen) (?:ich|wir)(?: (?:jetzt|nun|zuerst|hier|als naechstes|noch|sonst|sonst noch|konkret|besser))?(?: (?:tun|machen))?', 'wo (?:soll|sollen|sollte|sollten|fange|fangen) (?:ich|wir)(?: am besten)? (?:anfangen|beginnen|ansetzen|an)', 'was ist (?:der naechste schritt|die loesung|die empfehlung)', '(?:was|und was) nun', 'was jetzt', 'was (?:empfiehlst|raetst|empfehlen|raten) (?:du|sie)(?: mir| uns)?', 'was (?:hilft|wuerde helfen|koennte helfen|kann helfen)(?: (?:hier|uns|am meisten))?'],
  },
  // After an answer this asks what helps against the thing just found.
  { steps: [step.first], alone: true, en: ['what (?:do|should|can|could|must) (?:i|we) do about (?:it|this|that)', 'what (?:would|could|can|might) help against (?:it|this|that)'], de: ['was (?:mache|machen|tue|tun|soll|sollen|sollte|sollten|kann|koennen|muss|muessen) (?:ich|wir) (?:dagegen|daran|da)(?: (?:tun|machen|aendern))?', 'was hilft dagegen'] },
  { steps: [step.paths], en: ['what (?:is|s) the (?:most (?:common|frequent|usual)|usual|typical|normal|standard) (?:path|way|variant|route|process|flow|sequence)', 'which (?:path|variant|route) is the most (?:common|frequent)'], de: ['was ist (?:der|die) (?:haeufigste|uebliche|typische|normale) (?:weg|pfad|ablauf|variante|reihenfolge|prozess)', 'welche[rs]? (?:weg|pfad|ablauf|variante|reihenfolge) ist (?:der |die |am )?(?:haeufigste|haeufigsten|ueblich|normal|typisch)'] },
  { steps: [{ kind: 'why', measure: 'changed', where: [] }], en: ['why (?:are|do|must|were) (?:so many |many |the )?(?:orders?|items?|purchases) (?:(?:have|need) to be |get |be )?(?:corrected|changed|reworked|fixed)(?: (?:so often|again|later|afterwards))?'], de: ['warum (?:werden|muessen|wurden|mussten) (?:so viele |die |viele )?(?:bestellungen|positionen|einkaeufe) (?:so oft |nachtraeglich |oft )?(?:korrigiert|geaendert|nachgearbeitet|angepasst)(?: werden)?'] },
  { steps: [{ kind: 'count', measure: 'changed', stat: 'count', where: [] }], en: ['how many (?:orders?|items?|purchases) (?:(?:have|had|need|needed) to be|must be|are|were|get|got) (?:corrected|changed|reworked|fixed)(?: (?:later|afterwards|after ordering))?'], de: ['wie viele (?:bestellungen|positionen|einkaeufe) (?:werden|wurden|muessen|mussten) (?:nachtraeglich |spaeter )?(?:korrigiert|geaendert|nachgearbeitet|angepasst)(?: werden)?'] },
  { steps: [step.surprise], en: ['surprise me', '(?:show|tell|give) me (?:something|anything) (?:interesting|cool|surprising|exciting|unexpected|unusual|funny|fun)', 'any (?:surprises|fun facts?)', '(?:tell me )?(?:a )?fun fact'], de: ['ueberrasch(?:e|en sie)?(?: mich)?', '(?:zeig|zeige|erzaehl|erzaehle|sag|nenn|zeigen sie|erzaehlen sie)(?: mir)? (?:etwas|was|irgendwas|mal was) (?:interessantes|spannendes|ueberraschendes|cooles|lustiges|verrueckte?s)'] },
  { steps: [{ kind: 'define', term: 'early' }], en: ['why (?:is|does|would) (?:it|that) (?:bad|matter|wrong|a problem|an issue)(?: a problem)? (?:if|when|that) (?:the |an )?(?:invoice|bill) (?:comes?|came|is|arrives?) (?:first|earlier|too early)'], de: ['warum ist (?:es|das) (?:schlimm|schlecht|ein problem|falsch) (?:wenn|dass) (?:die |eine )?rechnung (?:zuerst|frueher|zu frueh|vorher) (?:kommt|da ist|eintrifft)'] },
  { steps: [{ kind: 'missing', topic: 'benchmark', where: [] }], en: ['what (?:is|would be|s) (?:a )?(?:good|normal|usual|acceptable|typical|realistic) (?:rework )?(?:rate|value|number|level|quota)(?: of rework| for rework)?'], de: ['was (?:ist|waere) (?:eine? )?(?:gute|normale|uebliche|akzeptable|typische)[rs]? (?:nacharbeits)?(?:quote|wert|rate|zahl|niveau)(?: fuer nacharbeit| bei nacharbeit)?'] },
  // After an answer about one part of the purchases this can be compared with the rest.
  { steps: [{ kind: 'missing', topic: 'benchmark', where: [] }], alone: true, en: ['(?:is|are) (?:that|this|it|\\d+(?:·\\d+)? percent)(?: \\w+)? (?:a lot|much|many|high|bad|normal|good|okay|ok|usual|too (?:much|high|many))'], de: ['(?:ist|sind) (?:das|es|\\d+(?:·\\d+)? percent)(?: \\w+)? (?:viel|zu viel|hoch|zu hoch|schlimm|normal|gut|schlecht|ueblich|okay|ok)'] },
  {
    steps: [about('numbers')],
    en: ['(?:are|r) (?:you|u) (?:really |absolutely |completely )?(?:sure|certain)(?: (?:about|of) (?:that|this|it))?', '(?:is|are|was) (?:that|this|it|these)(?: really| actually)? (?:true|right|correct|accurate|reliable|certain)', 'can (?:i|we|one) (?:really )?(?:trust|believe|rely on) (?:that|this|it|these)(?: (?:numbers?|figures?|results?|answers?))?', 'who says (?:that|so)', 'how sure (?:is|are) (?:that|this|you|it)'],
    de: ['(?:stimmt|stimmen) (?:das|es|die)(?: (?:wirklich|denn|auch|so|ueberhaupt|zahlen))*', '(?:bist|sind) (?:du|sie)(?: dir| sich)?(?: (?:da|wirklich|ganz|dabei))* sicher', 'ist (?:das|es)(?: (?:wirklich|denn|auch|so|ganz|ueberhaupt))* (?:wahr|richtig|korrekt|sicher|zuverlaessig|verlaesslich)', '(?:kann|darf) (?:ich|man) (?:dem|der zahl|den zahlen|diesen zahlen|dieser zahl|das)(?: wirklich)? (?:trauen|vertrauen|glauben)', 'wer sagt das'],
  },

  // ---- Small talk
  { steps: [step.simple], en: [`(?:please )?explain (?:${THIS}|it|everything)(?: to me)?(?: (?:simply|again|please|like i am five|in simple words|in plain english))*`, 'i (?:do not|dont|did not|didnt) (?:understand|get)(?: (?:this|that|it|anything|the question))?', '(?:in )?(?:simple|plain|simpler) (?:words|english|terms)(?: please)?', 'what (?:does|do) (?:this|that|it) mean', '(?:come )?again(?: please)?'], de: [`erklaer(?:e|en sie|en)?(?: mir| uns)?(?: bitte)? ${DAS}(?: (?:bitte|einfach|noch mal|nochmal|genauer|kurz|ganz einfach))*`, '(?:das |es )?verstehe? ich(?: das)? nicht(?: ganz)?', 'ich versteh(?:e)? (?:das |es |nur bahnhof|gar nichts|das alles )?(?:nicht)?', '(?:in )?einfachen worten(?: bitte)?', 'was (?:heisst|bedeutet) (?:das|es)(?: jetzt| genau)?', 'einfacher(?: bitte)?'] },
  { steps: [about('hello')], en: ['(?:hi|hello|hey|howdy|good (?:morning|afternoon|evening|day))(?: (?:there|bao|all|everyone))?', '(?:how are you|how is it going|whats up)(?: today)?', 'is (?:anybody|anyone|someone) (?:there|here)'], de: ['(?:hallo|hi|hey|moin(?: moin)?|servus|gruess gott|guten (?:tag|morgen|abend)|tach|na)(?: (?:zusammen|bao|du|alle))?', 'wie geht(?: es|s)?(?: dir| ihnen)?', 'ist (?:da |hier )?(?:jemand|wer)(?: da)?'] },
  { steps: [about('thanks')], en: ['(?:ok |okay |great |perfect |cool )?(?:thanks?|thank you|thx|cheers)(?: (?:a lot|so much|very much|bao|you))?', '(?:(?:very|really|pretty|so) )?(?:cool|nice|great|awesome|amazing|impressive|beautiful|good|excellent|perfect|love it|well done|good job|nice work|wow)(?: (?:app|page|work|job|stuff|one))?', `(?:i (?:like|love) ${THIS}|${THIS} (?:is|looks) (?:\\w+ )?(?:cool|nice|great|awesome|amazing|impressive|beautiful|good))`], de: ['(?:ok |okay |super |prima )?(?:danke|vielen dank|dankeschoen|danke schoen|danke sehr|besten dank|merci)(?: (?:dir|ihnen|bao))?', '(?:(?:sehr|echt|richtig|wirklich|ganz|voll) )?(?:cool|toll|super|klasse|prima|schoen|gut|stark|beeindruckend|perfekt|nett|wow|gut gemacht|tolle arbeit|respekt|genial)', `${DAS} (?:ist|sieht) (?:\\w+ )?(?:cool|toll|super|klasse|prima|schoen|gut|stark|beeindruckend|genial)(?: aus)?`] },
  { steps: [about('next')], alone: true, en: ['(?:how|what|so what now)'], de: ['(?:wie|was)'] },
  { steps: [about('next')], en: ['(?:ok|okay|yes|yeah|yep|no|nope|sure|alright|got it|i see|aha|hm+|test|testing|go|go on|next|continue|more|and|what else|anything else|what more(?: is there)?|so|then|is that all|maybe|really)'], de: ['(?:ok|okay|ja|nein|noe|jo|alles klar|verstanden|aha|hm+|test|los|weiter|naechste frage|mehr|und|und (?:sonst|weiter|dann|jetzt)|was noch|sonst noch (?:etwas|was)|noch (?:etwas|was|mehr)|ist das alles|vielleicht|wirklich|echt)'] },
]

const FILLER = / (?:please|pls|bitte|mal|denn|eigentlich|actually|just|kurz|quickly|eben|halt|nochmal kurz|auch noch|sir|genau(?= (?:ist|sind|bedeut|heiss|mach|zeig)))(?= )/g
const whole = (list: string[]) => (list.length ? new RegExp(`^(?:${list.join('|')})$`) : null)
let rules: { steps: Step[]; alone: boolean; en: RegExp | null; de: RegExp | null }[] | undefined

/** Every word the sentences above are made of, so that the typing correction leaves them alone. */
export const EVERYDAY_WORDS = [...new Set(RULES.flatMap((x) => [...x.en, ...x.de]).join(' ').match(/[a-z]{4,}/g))]

/** `text` comes from `normal()`. `follows`: there is an answer the question may point back at. */
export function everyday(text: string, follows = false): Step[] | null {
  rules ??= RULES.map((x) => ({ steps: x.steps, alone: !!x.alone, en: whole(x.en), de: whole(x.de) }))
  const plain = text.replace(/[.,]/g, ' ').replace(/ {2,}/g, ' ').replace(FILLER, '').trim()
  // Longer ones are never small talk, and testing them would only cost time.
  if (!plain || plain.length > 90) return null
  for (const x of rules) if (!(x.alone && follows) && (x.en?.test(plain) || x.de?.test(plain))) return structuredClone(x.steps)
  return null
}
