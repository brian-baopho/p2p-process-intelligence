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
  bad: { kind: 'count', measure: 'problem', stat: 'share', where: [] },
  others: { kind: 'missing', topic: 'benchmark', where: [] },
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
      `how (?:does|do) (?:${THIS}|i use ${THIS}) ?(?:work)?`, 'what (?:can|could|should) i ask(?: you| here)?', 'help(?: me)?(?: please)?', 'i need help', 'can you help(?: me)?', 'intro(?:duction)?', `tell me (?:more )?about ${THIS}`, `(?:this|it|that) looks (?:\\w+ ){1,2}(?:but )?what (?:is|s) (?:the |its )?(?:point|purpose|use)(?: of ${THIS})?`, `what (?:is|s) (?:the |its )?(?:point|purpose|use|goal|aim)(?: (?:of|behind) ${THIS})?`, `(?:what|who) (?:is|s) ${THIS} (?:made |built |meant )?for`, `what (?:is|s) new(?: here| in ${THIS})?`, `is ${THIS} a (?:game|dashboard|demo)`,
    ],
    de: [
      `was ist ${DAS}(?: hier)?(?: fuer eine (?:app|seite|anwendung))?`, 'was (?:genau )?(?:sehe|seh) ich(?: (?:hier|da|denn|eigentlich|genau))*', 'was (?:genau )?(?:ist|soll) (?:denn )?(?:hier|da) (?:zu sehen|los)(?: sein)?', 'was passiert(?: hier)?', 'was geht hier vor', `was macht ${DAS}(?: genau)?`, `worum geht(?: es|s)?(?: hier)?(?: bei| in)?(?: dies\\w+ \\w+|${DAS})?`,
      `was kann (?:ich|man|${DAS})(?: hier)?(?: alles)?(?: machen| tun| fragen)?`, 'was kannst du(?: alles)?', 'was koennen sie(?: alles)?', `was soll ${DAS}(?: hier)?`, `wie funktioniert ${DAS}(?: hier)?`, `wozu (?:dient|ist) ${DAS}(?: gut| da)?`, 'hilfe', 'hilf mir',
      '(?:kannst du|koennen sie) mir helfen', `warum ist ${DAS} (?:interessant|wichtig|spannend)`, `was bringt(?: mir)? ${DAS}`, `was (?:kann|koennte|soll) (?:ich|man) (?:mit (?:dieser|der|deiner|ihrer) (?:app|seite|anwendung|webseite)|damit|hiermit|hier)(?: (?:alles|so))? (?:machen|tun|anfangen|anstellen)`, `was (?:ist|war) (?:der |das )?(?:sinn|zweck|ziel|nutzen)(?: (?:davon|dahinter|der app|dieser app|der seite|von ${DAS}))?`, `(?:fuer wen|wofuer) ist ${DAS}(?: gedacht| gemacht)?`, `erzaehl(?:e|en sie)?(?: mir)?(?: mehr)? (?:ueber ${DAS}|davon)`,
    ],
  },
  {
    steps: [about('dots')],
    en: [
      `what (?:do|does|are|is|s) (?:all )?(?:the|these|those|all these|one|a|each|every|this|any)?(?: (?:single|little|small|tiny|many|different))*(?: ${TINT})? ?(?:${DOTS}|colou?rs?|lines?|arcs?)(?: (?:mean|means|stand for|stands for|show|shows|represent|represents))?(?: here| in the picture)?`,
      `what (?:do|does|are|is|s) (?:the|these|those|all the) ${TINT}(?: (?:ones?|things?|stuff|cloud))?(?: (?:mean|stand for|here))*`, `(?:what|which) colou?r (?:is|means|stands for) (?:what|which|rework)`,
      `why (?:do|are|is) (?:the|these|some|some of the|all the|all|so many)? ?(?:${TINT} )?${DOTS} (?:mov\\w+|walk\\w*|danc\\w+|jump\\w*|fly\\w*|float\\w*|${TINT}|out(?: of(?: the)? line)?|not in(?: the)? line|leav\\w+ the line|step\\w* out(?: of line)?)`,
      `why are (?:they|some) ${TINT}`, 'what (?:is|s) (?:moving|flying|jumping)(?: here)?',
      `(?:(?:what|how) about )?(?:the )?${TINT}(?: (?:ones?|dots?|colou?r|things?|stuff))?`, `what (?:is|s|does)(?: (?:the|this|that|all the))? ${TINT}(?: colou?r| ones?| dots?| stuff| thing)?(?: (?:mean|stand for|for|about|here))*`, `(?:what|which) (?:is|are) (?:the|these) (?:${TINT} )?(?:tiny |little |small |coloured |colored |moving )*${DOTS}(?: (?:here|exactly|supposed to be))*`,
      `what are all (?:these|those|the) (?:tiny |little |small |coloured |colored |moving )*${DOTS}`, `is (?:every|each)(?: single)?(?: one)?(?: of (?:them|these|the ${DOTS}))?(?: ${DOTS})? (?:a |an |one )?(?:real )?(?:order|purchase|item)(?: item)?`, '(?:what does|how do i read|explain) (?:the|this) (?:picture|chart|animation|graphic|visuali[sz]ation|diagram)(?: (?:show|mean))?', '(?:the )?legend', '(?:colou?r|colou?rs)',
    ],
    de: [
      `was (?:bedeuten|bedeutet|sind|ist|zeigen|zeigt|heissen) (?:die|diese|all die|all diese|ein|ein einzelner|der|jeder|dieser)?(?: (?:kleinen|vielen|ganzen|einzelnen))*(?: ${FARBE})? ?(?:${PUNKTE}|farben?|linien?|boegen)(?: hier| im bild)?`, `was (?:sind|bedeuten) (?:die|diese) ${FARBE}(?: da| hier)?`,
      `(?:wofuer|fuer was) (?:stehen|steht) (?:die|diese|der|ein|jeder)?(?: ${FARBE})? ?(?:${PUNKTE}|farben?)`, `welche farbe (?:bedeutet|steht fuer) was`, `warum (?:bewegen|bewegt) sich (?:die|der|diese)? ?(?:${FARBE} )?${PUNKTE}`,
      `warum (?:tanzen|laufen|springen|scheren|fallen|fliegen|sind|stehen) (?:manche|einige|die|diese|so viele|viele)?(?: ${FARBE})? ?${PUNKTE} ?(?:aus der reihe|aus|raus|${FARBE}|nicht in der reihe)?`, '(?:was zeigt|wie lese ich|erklaer\\w*(?: mir)?) (?:das|die|diese|dieses) (?:bild|grafik|animation|diagramm|darstellung)', 'was bewegt sich(?: da| hier)?', '(?:die )?(?:legende|farben)',
      `(?:was ist mit )?(?:den|die|der|das)? ?${FARBE}(?: (?:punkten?|farbe|da))?`, `was (?:bedeutet|heisst|ist|soll|zeigt) (?:das |die |der )?(?:farbe )?${FARBE}(?: farbe| punkte?)?(?: (?:in|auf) (?:dem|der|diesem) (?:bild|grafik|seite))?(?: hier| da| bedeuten)?`, `ich seh(?:e)? (?:da )?nur (?:bunte|viele|lauter|kleine)(?: bunte)? ${PUNKTE}`,
      `ist (?:jeder|jeder einzelne|ein) (?:${PUNKTE}|davon) (?:eine|ein) (?:echte |echter |richtige )?(?:bestellung|einkauf|position|bestellposition)`,
    ],
  },

  { steps: [about('still')], en: [`why (?:does|do|is|are|did) (?:nothing|not anything|the ${DOTS}|the dots|it|they|the animation|everything)(?: not| nothing)? ?(?:mov\\w*|walk\\w*|stop\\w*|standing still|frozen|stuck|still)(?: moving| any ?more| walking)?`, `why (?:dont|doesnt|arent|isnt) (?:the ${DOTS}|it|they|anything) (?:mov\\w*|walk\\w*)`], de: [`warum (?:bewegt|bewegen|passiert|laeuft|laufen|stehen|steht) (?:sich )?(?:nichts|hier nichts|die ${PUNKTE} nicht(?: mehr)?|die ${PUNKTE}(?: still)?|es nicht|(?:hier )?(?:alles|das bild) still)`] },

  {
    steps: [about('german')],
    en: [`(?:is there|do you have|does ${THIS} (?:have|come in)|can i (?:get|have|see) (?:${THIS} in )?)(?: an?)? ?(?:german|english|deutsch)(?: version)?(?: (?:of ${THIS}|too|as well))?`, `(?:is|does) ${THIS} (?:also )?(?:available |work |speak )?(?:in )?(?:german|english)(?: too| as well)?`, '(?:which|what|how many) languages (?:are there|does (?:it|this|the app) (?:support|have)|is (?:it|this|the app) available in)', '(?:can i|may i) (?:ask|write|type)(?: questions)? in (?:german|english)', '(?:switch|change)(?: it| this| the language)? to (?:german|english)', 'how (?:do|can) i (?:switch|change) the language'],
    de: [`(?:gibt es|haben sie|hast du)(?: davon| dafuer| hier| auch| das)*(?: eine?)? (?:deutsche|englische|deutsch|englisch)(?: (?:version|fassung|uebersetzung))?(?: (?:davon|hiervon))?(?: oder (?:nur|auch) (?:auf )?(?:englisch|deutsch))?`, `(?:gibt es|geht|kann man|ist|laeuft) ${DAS}(?: auch)?(?: auf)? (?:deutsch|englisch)(?: (?:haben|sehen|lesen|verfuegbar))?`, '(?:auf|in) (?:deutsch|englisch)(?: bitte)?', '(?:kann|darf) ich (?:auch )?auf (?:deutsch|englisch) fragen', 'wie (?:stelle|stell|aendere|wechsle) ich die sprache(?: um)?'],
  },

  {
    steps: [step.why],
    en: ['(?:in short |briefly |quickly |tldr )?(?:what (?:is|was|are) |and )(?:the |your )?(?:main|key|central|most important|big|biggest|single)(?: \\w+)? (?:result|finding|findings|takeaway|insight|message|point|conclusion|story)s?(?: (?:here|of this|in short|in one sentence))*', '(?:and )?(?:which|what) (?:of (?:this|that|these|those) |part of (?:this|that) )?is (?:now )?(?:actually )?the (?:actual |real |main )?problem(?: (?:here|now))?', 'what is (?:actually |really )?wrong here'],
    de: ['(?:kurz(?: gesagt)? |in kuerze |ganz kurz )?(?:und )?was (?:ist|war|waren|sind) (?:denn |jetzt |nun |eigentlich )*(?:das |die |ihr |dein |euer |eure )?(?:haupt|kern|wichtigste\\w* |zentrale\\w* |groesste\\w* )(?:ergebnis\\w*|erkenntnis\\w*|aussage\\w*|botschaft\\w*|befund\\w*)(?: (?:hier|davon|in einem satz|kurz gesagt))*', '(?:und )?was (?:davon |hier |hiervon )?ist (?:denn |jetzt |nun |eigentlich |hier |davon |genau )*das (?:eigentliche |groesste )?problem(?: (?:hier|jetzt|daran|dabei))?'],
  },
  {
    steps: [step.bad, step.others],
    alone: true,
    en: ['(?:so )?is (?:this|the|that) company (?:doing )?(?:badly|bad|well|good|ok|okay|fine|poorly|terribly|a mess)(?: or (?:what|not|good|well|badly|bad))?', '(?:so )?how (?:is|well is|bad is|good is) (?:this|the|that) company (?:doing)?', 'is (?:this|that|it) (?:a )?(?:good|bad|normal) (?:company|process|result)(?: or (?:what|not|bad|good))?'],
    de: ['(?:also )?(?:steht|ist|laeuft|laeufts|macht) (?:das|dieses|die|diese|es)(?: (?:unternehmen|firma|bude))?(?: (?:denn|jetzt|nun|da|bei denen|es))* (?:gut|schlecht|schlimm|ok|okay|ordentlich)(?: da)?(?: oder (?:nicht|schlecht|gut|was))?', '(?:also )?wie (?:gut|schlecht|schlimm) (?:steht|ist|laeuft)(?: es)?(?: (?:das|dieses|die|diese|um|bei|fuer|den|dem))* ?(?:unternehmen|firma|einkauf|laden)?(?: da)?'],
  },

  // ---- Who made it?
  {
    steps: [about('author')],
    en: [
      `(?:did|has) ${HE} (?:really )?(?:do|did|done|build|built|make|made|write|written|create|created|develop|developed) (?:all )?(?:of )?${THIS}(?: all)?(?: (?:alone|(?:by|for) (?:himself|herself|themselves|yourself)|on (?:his|her|their|your) own))?(?: or (?:(?:with|in|as|as part of) (?:an? )?(?:team|group|others|someone else)|did (?:somebody|someone) help(?: ${HIM})?))?`,
      `is ${THIS} (?:really )?${HIS}(?: own)? work`, `was ${THIS} (?:made|built|done|created) by (?:one person|a team|a company|a student)`, `is ${THIS} (?:a )?(?:team|group|solo|student|university|private|personal) (?:project|work)`, `(?:did (?:anyone|anybody|somebody|someone)|who) (?:help|helped)(?: ${HIM})?(?: with ${THIS})?`, `whose (?:app|page|work|project) is ${THIS}`, 'about (?:the author|you|bao)', 'who are you', 'who am i talking to',
    ],
    de: ['wer (?:sind sie|bist du|seid ihr)', 'mit wem (?:rede|spreche|schreibe) ich(?: hier)?', `hat ${ER} ${DAS} (?:alles |wirklich |ganz )*(?:(?:allein|alleine|selbst|selber|im alleingang) )?(?:gemacht|gebaut|entwickelt|programmiert|geschrieben|erstellt)(?: oder (?:im|in einem|mit einem|mit dem|als) (?:team|gruppe)| oder mit (?:anderen|hilfe))?`, `ist ${DAS} (?:wirklich )?${SEIN}(?: eigenes?)? (?:arbeit|werk|projekt)`, `wer hat(?: dabei| da| ihm| ihr)? (?:mit)?geholfen`,
      `ist ${DAS} (?:ein|eine) (?:team|gruppen|einzel|uni|studien|privat)(?:projekt|arbeit|es projekt)`, `wessen (?:app|seite|projekt|arbeit) ist ${DAS}`, `(?:von wem|wem) (?:ist|stammt|gehoert) ${DAS}`,
    ],
  },
  {
    steps: [about('author')],
    alone: true,
    en: ['who (?:is|are) (?:that|this|they|these people)(?: exactly)?', `who is (?:responsible|behind|in charge)(?: (?:for|of) ${THIS}| ${THIS})?`],
    de: ['wer ist das(?: (?:hier|konkret|genau))?', `wer hat ${DAS} (?:gemacht|gebaut|entwickelt|programmiert|erstellt|geschrieben)`, `wer ist (?:dafuer |hier |hierfuer )?(?:verantwortlich|zustaendig)(?: (?:dafuer|hierfuer|fuer ${DAS}))?`],
  },
  // Somebody in the news, or the head of another company.
  { steps: [{ kind: 'missing', topic: 'outside' }], en: ['who (?:is|was|are) (?:the )?(?:current |new )?(?:ceo|cfo|cto|president|founder|chairman|chief executive|head|boss|owner) (?:of|at) (?!(?:the|this|that|our|your|my|his|her|their|purchasing|procurement|finance) )\\w+(?: \\w+)?'], de: ['wer (?:ist|war) (?:der |die )?(?:aktuelle |neue )?(?:ceo|chef|chefin|vorstand|gruender|gruenderin|praesident|inhaber) (?:von|bei) (?!(?:der|dem|dieser|diesem|unserer|unserem|euch|ihnen|uns) )\\w+(?: \\w+)?'] },
  // What the company pays for, in everyday words. Amounts are unknown, shares are not.
  {
    steps: [{ kind: 'spend', by: 'area', where: [] }],
    en: ['(?:on )?what (?:do|does|did) (?:we|they|the company|this company) spend (?:the )?most(?: of (?:our|the|their|its))?(?: money| budget)?(?: on)?', 'where (?:does|did) (?:the |most of the |our |most of our )?money go(?: to)?', 'what (?:is|was) (?:most of )?(?:our|the) (?:money|budget) (?:spent on|going to)'],
    de: ['(?:wofuer|fuer was) (?:geben|gibt|gaben|gab|haben|hat) (?:wir|man|sie|die firma|das unternehmen)(?: (?:denn|eigentlich|hier))? (?:am meisten|das meiste|am meisten geld|das meiste geld) (?:aus|ausgegeben)', 'wohin (?:fliesst|geht|floss|ging) (?:das |unser |das meiste |am meisten )?geld'],
  },
  {
    steps: [about('owner')],
    en: ['who (?:should|would|could|has to|needs to|must)(?: \\w+){0,3} (?:do|own|handle|take care of|be responsible for|take over|fix|solve|implement) (?:this|that|it|them)(?: (?:in|at|for|on) (?:our|my|the) \\w+)?', 'who in (?:our|my|the) (?:company|team|organi[sz]ation) (?:should|would|could|has to|needs to)(?: \\w+){1,6}', 'whose job (?:is|would) (?:that|this|it)(?: be)?'],
    de: ['wer (?:sollte|soll|muesste|muss|koennte|kann|wuerde)(?: (?:sich|bei uns|bei mir|im unternehmen|in der firma|denn|das|da|dann))* (?:uebernehmen|machen|umsetzen|kuemmern|erledigen|loesen|beheben|verantworten|zustaendig sein)', 'wer (?:bei uns|im unternehmen|in der firma|in unserer firma) (?:sollte|soll|muesste|muss|koennte|kann|waere)(?: \\w+){1,4}', 'wessen (?:aufgabe|job) (?:ist|waere) das'],
  },
  // After an answer about the data, the same question asks for the culprit.
  { steps: [{ kind: 'missing', topic: 'people', where: [] }], en: ['who (?:is|are) (?:that|this|they|these people|those people)(?: exactly)?', 'who (?:exactly )?(?:did|does) (?:that|this|it)(?: exactly)?', `who is (?:responsible|in charge)(?: (?:for|of) ${THIS})?`], de: ['wer (?:ist|sind) (?:das|die|diese (?:leute|personen))(?: (?:konkret|genau))?', `wer ist (?:dafuer |hier |hierfuer )?(?:verantwortlich|zustaendig)(?: (?:dafuer|hierfuer|fuer ${DAS}))?`] },
  {
    steps: [about('hire')],
    en: [`when (?:can|could|would) ${HE} (?:start|begin|join)(?: work\\w*)?`, `what (?:is|are|s) ${HE} looking for`, `(?:is|are) ${HE} (?:looking for (?:a )?(?:job|work)|available|free|open to work)(?: (?:full time|part time|now|soon))?`, `how many hours can ${HE} work`],
    de: [`(?:ab )?wann (?:kann|koennte|koennten) ${ER} (?:anfangen|starten|beginnen|loslegen)`, `was sucht ${ER}`, `sucht ${ER} (?:einen |eine )?(?:job|arbeit|stelle|praktikum)`, `(?:ist|sind) ${ER} (?:noch )?(?:verfuegbar|frei)`, `(?:ab )?wann (?:hat|haette|haetten|haben|ist|sind) ${ER} (?:zeit|frei|verfuegbar)`, `(?:hat|haben) ${ER} (?:noch |gerade |aktuell |derzeit )?zeit`, `wie viele stunden kann ${ER} arbeiten`],
  },
  {
    steps: [about('whyhire')],
    en: [`why (?:should|would|must) (?:i|we|anyone|a company|one) (?:hire|employ|take|invite|choose|pick|interview) ${HIM}`, `why ${HIM}`, `is ${HE} (?:any )?(?:good|qualified|suitable|competent)`, `is ${HE} a good (?:fit|candidate|hire|match|choice|analyst)`, `what makes ${HIM} (?:special|different|stand out|a good candidate|unique)`, `(?:can|could|should|may) (?:i|we) (?:hire|employ|invite|interview) ${HIM}`, `(?:is|would) ${HE} (?:be )?worth (?:it|hiring|a call|an interview|talking to|a conversation)`, `(?:is|would) (?:an? )?(?:interview|call|conversation|talk)(?: with ${HIM})? (?:be )?worth it`, `what (?:does|do) ${THIS} (?:show|say|tell|prove)(?: me| us)? about ${HIM}(?:self)?(?: (?:skills|abilities))?`, `what (?:does|do) ${THIS} (?:show|say|tell|prove)(?: me| us)? about ${HIS} (?:skills?|abilities|strengths|work|way of working)`],
    de: [`warum (?:sollte|sollten|soll|sollen) (?:ich|wir|man|ein unternehmen) ${IHN} (?:einstellen|nehmen|einladen|waehlen)`, `warum (?:gerade |ausgerechnet )?${IHN}`, `(?:ist|sind) ${ER} (?:gut|geeignet|qualifiziert|gut geeignet)`, `passt ${ER} (?:zu uns|zur stelle|ins team)`, `was zeichnet ${IHN} aus`, `was macht ${IHN} (?:besonders|aus)`, `(?:kann|koennen|sollte|sollten|soll) (?:ich|wir|man) ${IHN} (?:einstellen|einladen|anstellen)`, `(?:wuerde|lohnt)(?: sich)? (?:sich )?(?:ein )?(?:gespraech|vorstellungsgespraech|anruf|interview)(?: mit ${IHN})?(?: lohnen)?`, `(?:(?:ist|sind) (?:${ER}|der typ|die person) gut )?(?:also )?(?:wuerde|lohnt)(?: sich)? (?:ein |das )?(?:gespraech|vorstellungsgespraech|interview)(?: mit ${IHN})?(?: lohnen)?(?: oder ist das (?:\\w+ ){0,5}(?:projekt|\\w+projekt|spielerei|hausaufgabe))?`, `was (?:zeigt|sagt|verraet|beweist) ${DAS}(?: mir| uns)? ueber (?:${IHN}|${SEIN} (?:faehigkeiten|koennen|kenntnisse|staerken|arbeitsweise|arbeit))`, `(?:ist|sind) (?:der typ|der kerl|die person|der junge mann|die junge frau) gut`],
  },
  {
    steps: [about('benefit')],
    en: [
      `(?:what|how) (?:would|could|can|does|do|will|might) ${THIS} (?:really |actually )?(?:do|bring|give|offer|help|be good|be useful|contribute|change)(?: (?:for|to|us|me))* ?(?:our |my |the |a |your )?(?:company|firm|business|team|department|purchasing|procurement|us|me)?(?: \\w+)?`,
      `(?:what|how) (?:would|could|can|will|might) ${HE} (?:really |actually )?(?:do|bring|give|offer|help|contribute|change)(?: (?:for|to|with|in))? (?:us|me|(?:our|my|the|a) (?:company|firm|business|team|department|purchasing|procurement))`,
      `(?:what|whats)(?: is| s)?(?: in)? (?:it|this|that) (?:in it )?for (?:us|me|our company|my company|our business)`,
      `(?:what|which) (?:benefit|benefits|value|use|good) (?:does|do|is|are|would) (?:${THIS}|${HE}|it)(?: \\w+){0,5}`,
      `(?:what do|how do|how would) (?:we|i) (?:get|gain|benefit|profit)(?: (?:from|out of|with) (?:${THIS}|${HIM}|it))?`,
      `(?:is|would) (?:${THIS}|it) (?:be )?(?:any )?(?:useful|helpful|of (?:any )?use|good) (?:for|to) (?:us|me|our company|my company|our business)`,
    ],
    de: [
      `was (?:bringt|brachte|braechte|nuetzt|nutzt|hilft|haben|hat|bietet)(?: (?:${DAS}|${ER}|uns|mir|wir|ich|man|denn|eigentlich|konkret|ganz|genau|davon|es|das|alles|so))*(?: (?:unserer|unserem|meiner|meinem|unsere|einer|einem|der|dem|fuer|unser|mein))*(?: (?:firma|unternehmen|betrieb|einkauf|abteilung|team))?(?: (?:eigentlich|konkret|davon|genau|wirklich))*`,
      `(?:wie|was|womit) (?:kann|koennte|koennen|wuerde) (?:${DAS}|${ER})(?: (?:uns|mir|bei uns|fuer uns|konkret|denn))*(?: (?:in |fuer |bei )?(?:unserer|unserem|unsere|unser|meiner|meinem) (?:firma|unternehmen|betrieb|einkauf|abteilung|team))?(?: (?:konkret|denn))* (?:helfen|nuetzen|bringen|machen|tun|leisten|bieten)`,
      `was (?:habe|haben|haette|haetten) (?:ich|wir|man)(?: \\w+)? davon(?: \\w+)?`,
      `(?:wozu|wofuer) (?:ist|braucht man|brauchen wir|soll) (?:${DAS})(?: (?:gut|nuetzlich|da))?`,
      `welchen (?:nutzen|vorteil|mehrwert) (?:hat|bringt|haben|haette|braechte)(?: \\w+){0,6}`,
    ],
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
    en: [`(?:does|do) ${HE} (?:need|have)(?: a| an| any)? (?:visa|work permit|work visa|residence permit|sponsorship)`, `is ${HE} allowed to work(?: in germany| here)?`, `how old (?:is|are) ${HE}(?: and is ${HE} (?:married|single))?`, `what (?:is|s) ${HIS} (?:nationality|age|birthday|gender|religion)`, `is ${HE} (?:married|single|male|female|a man|a woman)`, `(?:does|do) ${HE} have (?:kids|children|a family|a driving licen[cs]e)`],
    de: [`(?:braucht|hat) ${ER} (?:ein |eine |einen )?(?:visum|arbeitserlaubnis|aufenthaltstitel|fuehrerschein|kinder|familie)`, `darf ${ER} (?:in deutschland |hier )?arbeiten`, `wie alt (?:ist|bist|sind) ${ER}(?: und ist ${ER} (?:verheiratet|single|ledig))?`, `welche (?:nationalitaet|staatsangehoerigkeit|staatsbuergerschaft) hat ${ER}`, `ist ${ER} (?:verheiratet|ein mann|eine frau)`],
  },
  {
    steps: [about('interview')],
    en: [`what was (?:the )?(?:hardest|most difficult|trickiest|toughest|most challenging|biggest challenge|most fun)(?: part| thing| bit)?(?: (?:about|of|with|in) ${THIS}| for ${HIM})?`, `what (?:did|have|has) ${HE} (?:learn|learned|learnt|struggle with)(?: (?:from|by|with|in|while building) ${THIS})?`, `what would ${HE} do differently(?: next time)?`, `what (?:are|is|s) ${HIS} (?:strengths?|weakness(?:es)?|strengths and weaknesses|goals?|hobbies|motivation)`, `what (?:is|s) ${HE} like`, `where (?:does|do) ${HE} see (?:himself|herself|themselves|yourself) in \\w+ years`],
    de: [`was war (?:(?:am|das|die) )?(?:schwierigsten?|schwersten?|haertesten?|groesste herausforderung|schwierigste)(?: daran| dabei| hier)?(?: fuer ${IHN})?`, `was (?:hast du|hat ${ER}|haben sie) (?:dabei |daraus |hier |daran )?gelernt`, `was wuerdes?t? ${ER} (?:beim naechsten mal )?anders machen`, `was (?:sind|ist) ${SEIN} (?:staerken?|schwaechen?|staerken und schwaechen|ziele?|hobbys|motivation)`],
  },
  { steps: [about('skills')], en: [`can ${HE} (?:program|programme|code|write code|develop software)`, `is ${HE} (?:a |an )?(?:good )?(?:programmer|developer|coder|engineer|data analyst|analyst)`, `what (?:can|could) ${HE} do(?: for (?:us|me))?`, `what is ${HE} good at`, `(?:which|what) (?:tools?|skills?|programs?|software|technologies|technical skills|programming languages) (?:does|do|can|has|have) ${HE} (?:know|use|have|got|master|work with|offer|bring)`], de: [`kann ${ER} (?:gut )?(?:programmieren|coden|code schreiben|entwickeln)`, `ist ${ER} (?:ein )?(?:guter? )?(?:programmierer|entwickler|datenanalyst|analyst)`, `was kann ${ER}(?: alles| gut)?`, `(?:welche|was fuer) (?:tools?|programme|software|technologien|kenntnisse|faehigkeiten|programmiersprachen|werkzeuge|skills) (?:kann|beherrscht|kennt|hat|nutzt|benutzt|verwendet|bringt) ${ER}(?: mit)?`] },
  { steps: [about('sapskill')], en: [`can ${HE} (?:use|work with|handle|do|operate) (?:sap|s4|s 4hana|an erp(?: system)?)`, `(?:is|are) ${HE} (?:familiar|experienced) (?:with|in) (?:sap|erp)`], de: [`kann ${ER} (?:sap|mit sap (?:umgehen|arbeiten)|sap bedienen)`, `kennt (?:sich )?${ER}(?: sich)? (?:mit )?(?:sap|erp)(?: aus)?`] },
  { steps: [about('experience')], en: [`has ${HE} (?:ever |already |really )?(?:worked|had a job|got experience|got any experience)(?: (?:before|anywhere|already|somewhere|in a company|in purchasing))*`, `(?:does|do) ${HE} have (?:any |some )?(?:work |job |professional |real |practical )?experience(?: (?:in|with) (?:a company|purchasing|business))?`, `where (?:did|has) ${HE} worked?(?: before)?`], de: [`hat ${ER} (?:schon |schon mal |bereits )?(?:gearbeitet|erfahrung|berufserfahrung|praxis|praktische erfahrung)(?: gesammelt)?`, `wo hat ${ER} (?:bisher |schon |vorher )?gearbeitet`] },
  { steps: [about('languages')], en: [`(?:does|do|can) ${HE} speak \\w+`, `which languages (?:does|do|can) ${HE} speak`], de: [`(?:spricht|sprichst|kann) ${ER} (?:gut |fliessend )?(?:deutsch|englisch|vietnamesisch)`, `welche sprachen (?:spricht|kann) ${ER}`] },
  {
    steps: [about('worktime')],
    en: [`how long did (?:${THIS}|${HE}|it) (?:take|need|work)(?: ${HE})? (?:to (?:build|make|do|create|develop|program|code|finish)|on|for)(?: ${THIS})?`, `how (?:long|much time|many hours) (?:did|has|have) ${HE} (?:work|worked|spend|spent|invest|invested)(?: (?:on|in|into))?(?: ${THIS})?`, `how much (?:work|effort|time) (?:was|is|went into) ${THIS}`, `when (?:was|did) (?:${THIS}|${HE}) (?:built|made|created|build|make|create|start|finish)(?: ${THIS})?`],
    de: [`wie lange (?:hat|haben) (?:${ER} (?:daran |dafuer |dazu )?(?:gebraucht|gearbeitet|gebaut|programmiert)|(?:die entwicklung|der bau|die arbeit(?: daran)?|das bauen|das programmieren) gedauert)`, `wie viel (?:arbeit|zeit|aufwand) (?:steckt|war|steckte) (?:darin|drin|da drin|dahinter|dafuer noetig|${DAS}|in \\w+ \\w+)`, `wann (?:wurde ${DAS} (?:gebaut|gemacht|entwickelt|erstellt)|hat ${ER} ${DAS} (?:gebaut|gemacht|entwickelt))`],
  },

  {
    steps: [about('asked')],
    en: [`(?:is|are|will|do) (?:my|the|these) (?:questions?|data|inputs?|entries) (?:be |get )?(?:saved|stored|logged|sent|shared|recorded|kept|tracked)(?: (?:when|if) i ask(?: (?:something|a question|you|here))?| anywhere| somewhere)?`, `(?:is (?:it|this|that) safe|is that secure)(?: (?:to ask|to use|for me))?`, `(?:who|can (?:anyone|someone|you|he)) (?:sees?|reads?) (?:my|the) questions?`],
    de: ['(?:ist (?:das|es) sicher )?(?:werden|wird) (?:meine|die|diese) (?:daten|fragen?|eingaben?) (?:irgendwo |hier )?(?:gespeichert|gesendet|verschickt|weitergegeben|mitgelesen|protokolliert|aufgezeichnet)(?: wenn ich (?:frage|etwas frage|was frage|hier frage|eine frage stelle))?', 'ist (?:das|es) sicher(?: (?:hier|fuer mich))?', '(?:wer|kann jemand) (?:liest|sieht|lesen|sehen)? ?(?:meine|die) fragen?(?: (?:mit|lesen|sehen|mitlesen))?'],
  },

  {
    steps: [about('dots')],
    en: ['what are (?:all )?(?:these|those|the) (?:tiny |little |small |many |moving |coloured |colored )*(?:dots|points|specks)(?: .*)?', '(?:how many|why (?:do|are)) (?:the |these )?(?:dots|points)(?: \\w+){0,6}(?: (?:move|moving|dancing|walking|walk))(?: .*)?', 'is (?:every|each) (?:one|dot|point)(?: of (?:them|these|the dots))? (?:a |an )?(?:real )?(?:order|item|purchase)(?: .*)?'],
    de: ['was sind (?:das (?:alles )?(?:fuer|hier)|all|denn|das)? ?(?:die |diese |alle |ganzen |vielen |kleinen |bunten |lauter )*(?:punkte|puenktchen)(?: .*)?', 'wie ?viele punkte (?:sind|gibt|hat)(?: \\w+){0,3}(?: und (?:warum|wieso|weshalb) (?:bewegen|laufen|wandern) (?:die|sie|sich)(?: \\w+)?)?', '(?:warum|wieso|weshalb) (?:bewegen|laufen|wandern|wackeln) (?:sich )?(?:die|diese|die ganzen)? ?(?:punkte)?(?: \\w+)?'],
  },
  {
    steps: [about('app')],
    en: ['what (?:should|do|can|must) i (?:click|press|tap|touch|try)(?: (?:on|here|first|now))*', 'what happens (?:when|if) i (?:click|tap|press)(?: (?:on|here|this|it|a|the|dot|something))*'],
    de: ['(?:erklaer\\w* (?:mir )?(?:mal )?(?:bitte )?(?:bite )?(?:in )?(?:ganz )?(?:einfachen )?(?:worten )?)?was (?:ich )?(?:soll|muss|kann|sollte)(?: ich)?(?: (?:hier|jetzt|zuerst|denn))* (?:tun|machen|klicken|anklicken|druecken|antippen|ausprobieren)(?: (?:soll|muss|kann))?(?: wenn ich (?:hier )?(?:klicke|tippe))?', 'was passiert wenn ich (?:hier |da |auf (?:einen|den) punkt |drauf ){0,2}(?:klicke|tippe|druecke)'],
  },
  {
    steps: [about('anonymous')],
    en: ['why (?:are|is|do)(?: there| the| vendors?| suppliers?| you| we| they| only| just| no)* (?:numbers?|ids?|codes?|names?)(?: (?:and no|instead of|not|only|shown|here|have|for|the|vendors?|suppliers?|real)(?: names?| numbers?)?)*', '(?:how )?can (?:we|i|you|one|the model|the ai|it)(?: \\w+)? (?:get|see|find|tell me|give me|show me|have)(?: (?:the|their|real|actual|company s|companys|vendor|vendors|supplier|user|users|or))* (?:names?|iban|account number|bank details)(?: (?:of|or|and|for)(?: \\w+){1,4})?'],
    de: ['(?:was (?:ist|sind) (?:eine? |die )?lieferant(?:en)? ?(?:id|nummern?) )?(?:also )?(?:warum|wieso|weshalb)(?: (?:stehen|steht|sehe ich|gibt es|sind|haben|zeigt die app|da|hier|die|lieferanten|nur|bloss|keine|denn))* (?:nummern|ids?|namen|codes?|kuerzel)(?: (?:statt|und keine|anstelle|fuer|und nicht)(?: (?:von|der|die|der echten|echte))* ?(?:namen|nummern|lieferanten)?)?', '(?:wie )?(?:kommt|komme|kann|koennen)(?: (?:man|ich|wir|sie))? (?:an )?(?:die |den )?(?:echten |richtigen )?(?:namen|firmennamen|iban)(?: (?:der|des|von|dem))?(?: \\w+)?(?: (?:sehen|bekommen|erfahren|herausfinden|kommen))?'],
  },

  {
    steps: [{ kind: 'define', term: 'early' }],
    en: ['(?:what is |how can |can |why would )?an invoice (?:that is |be |which is )?(?:older|earlier) than (?:the|its|an) (?:purchase )?order(?: .*)?'],
    de: ['(?:was ist |wie kann |kann |wieso ist )?(?:denn )?eine rechnung (?:die )?(?:aelter|frueher|eher)(?: (?:ist|sein))? als (?:die|ihre|eine) bestellung(?: .*)?'],
  },
  {
    steps: [{ kind: 'count', measure: 'prepaid', stat: 'count', where: [], yesNo: true }],
    en: ['(?:do|did) (?:they|we|you)(?: \\w+)? pay (?:for )?(?:stuff|things|goods|orders?|something)(?: (?:that|which))? (?:has|have|is|are|was|were|they|we|nt|never|not|hasnt|havent|isnt|arent)(?: (?:not|nt|never|even|yet|really))* (?:arrived|come|there|here|received|delivered|got|in)(?: yet)?'],
    de: ['(?:zahlen|bezahlen|zahlt|bezahlt)(?: (?:die|wir|sie|man|das unternehmen|die firma))?(?: \\w+){0,2} (?:fuer )?(?:sachen|dinge|waren?|zeug|etwas|artikel) (?:die|das|was) (?:noch |gar |ueberhaupt |nie |nicht )+(?:da|angekommen|geliefert|eingetroffen|hier)(?: (?:sind|ist|wurden?))?'],
  },
  {
    steps: [{ kind: 'rank', by: 'area', measure: 'duties', stat: 'count', where: [] }, { kind: 'count', measure: 'duties', stat: 'share', where: [] }],
    en: ['where (?:do|does)(?: \\w+){0,3} (?:the )?same (?:people|person|employees?)(?: \\w+){0,2} (?:two|both|several) (?:things|jobs|tasks|steps|duties)(?: .*)?'],
    de: ['wo (?:machen|erledigen|uebernehmen|macht|erledigt|uebernimmt)(?: \\w+){0,3} (?:dieselben?|die gleichen?|die gleiche|gleiche|selben?) (?:leute|personen?|mitarbeiter\\w*)(?: \\w+){0,2} (?:dinge|sachen|aufgaben|schritte|jobs)(?: .*)?'],
  },
  {
    steps: [about('noise')],
    en: ['(?:what (?:about|happens (?:to|with))|do you (?:count|include|show|rank)|how do you (?:treat|handle)) (?:the )?(?:small |tiny |smaller )?(?:vendors?|suppliers?|groups?|areas?)(?: (?:with|under|below) (?:fewer |less |only |under |below )?(?:than |then )?\\d+(?: \\w+)?)?'],
    de: ['(?:was ist mit|was passiert mit|zaehlt ihr|wie behandelt ihr)(?: (?:den|die|ganz))* ?(?:kleinen? )?(?:lieferanten?|gruppen?|warengruppen?)(?: (?:mit|unter) (?:weniger |nur |unter )?(?:als )?\\d+(?: \\w+)?)?'],
  },

  // ---- How does it work, and is it right?
  {
    steps: [about('model')],
    en: [`(?:which|what) (?:(?:ai|llm|language|kind of|type of) )*(?:ai|llm|model|language model|chatbot)(?: model)? (?:do you use|is ${THIS}|are you|(?:runs|powers|drives) ${THIS}|is (?:used|behind|running)(?: (?:here|${THIS}))?|does ${THIS} use)`, `(?:are|is) (?:you|${THIS}) (?:a |an )?(?:real |actual |genuine )?(?:ai|bot|robot|chatbot|human|language model|person|machine)`, `am i (?:talking|speaking|chatting) (?:to|with) (?:a |an )?(?:real )?(?:ai|bot|robot|human|person|machine)`, `(?:is there|where is) (?:a |an |the )?(?:real |any )?ai(?: (?:in|behind|inside) ${THIS}| here)?`, `does ${THIS} use (?:a |an )?(?:real )?(?:ai|chatgpt|gpt|gemini|llm|language model)`, 'who answers(?: my questions| here)?', `(?:what|how much) (?:is|does) (?:the |your )?(?:ai|llm|model|language model|bot) (?:do|doing|used for|good for|for)(?: (?:here|exactly|in ${THIS}|at all))*(?: does (?:it|the model|the ai) (?:make up|invent) (?:the )?(?:numbers|figures|results))?`, `(?:does|do|can) (?:the |your )?(?:ai|llm|model|language model|bot) (?:make up|invent|calculate|compute|count|guess|hallucinate)(?: (?:the |any )?(?:numbers|figures|results|answers))?`],
    de: [`welche(?:s|r)? (?:ki|sprachmodell|ki modell|modell|kuenstliche intelligenz)(?: modell)? (?:ist das|bist du|(?:nutzt|nutzen|verwendet|verwenden|benutzt) (?:du|ihr|sie|${DAS})|steckt (?:dahinter|dahinter hier)|laeuft (?:hier|dahinter|im hintergrund)|(?:wird|kommt) (?:hier |da )?(?:genutzt|verwendet|benutzt|zum einsatz))`, `(?:bist du|ist ${DAS}|sind sie) (?:eine? )?(?:echte?r? |richtige?r? )?(?:ki|bot|roboter|mensch|chatbot|sprachmodell|maschine)`, `(?:gibt es|steckt)(?: hier| da)? (?:eine )?(?:echte )?ki(?: (?:dahinter|drin|darin|in \\w+ \\w+))?`, `nutzt ${DAS} (?:eine )?(?:echte )?(?:ki|chatgpt)`, 'wer antwortet(?: hier| mir)?', `spreche ich (?:hier )?mit (?:eine[mr]|der) (?:ki|bot|mensch|menschen|roboter|maschine)`],
  },
  {
    steps: [about('limits')],
    en: ['(?:what (?:if|happens (?:if|when)) |if )(?:the |your )?(?:ai|llm|model|language model|bot|app) (?:gets?|has|answers?|misunderstands?|misreads?|makes?)(?: (?:a|an|the|my|me|something|it))*(?: (?:question|answer|mistakes?|thing))?(?: wrong(?:ly)?)?', '(?:can|could|does) (?:the |your )?(?:ai|llm|model|language model|bot|app|this|it|you) (?:ever )?(?:be wrong|get (?:it|things|something|a question) wrong|make (?:a )?mistakes?|misunderstand(?: (?:me|a question|things))?)', '(?:what are|which are|tell me) (?:the|its|your) (?:limits|limitations|weaknesses|caveats|blind spots)(?: (?:of|in) (?:the |this |your )?(?:data|dataset|data set|app|analysis|tool|model))?', 'what (?:does|can) (?:the|this) (?:data|dataset|data set|app) not (?:show|tell|do|say|contain)'],
    de: ['(?:was (?:ist|passiert|waere) )?wenn (?:die |das |der )?(?:ki|modell|sprachmodell|app|bot) (?:eine |meine |etwas |die |mich |was )?(?:frage |fragen )?(?:falsch|nicht richtig|missversteht|falsch versteht)(?: (?:versteht|liegt|beantwortet|antwortet|macht))?', '(?:kann|koennte) (?:die |das |der )?(?:ki|modell|sprachmodell|app|bot|das|es) (?:sich )?(?:auch |mal )?(?:falsch liegen|irren|fehler machen|etwas falsch verstehen)', '(?:was sind |welche )(?:die |seine |ihre )?(?:grenzen|schwaechen|einschraenkungen|luecken) (?:hat|haben|gibt es bei|der|des|dieser|dieses)?(?: ?(?:der|die|das|dieser|diese|dieses))? ?(?:datensatz\\w*|daten|app|analyse|auswertung|modells?)', 'was (?:steht|fehlt|zeigen|sagen) (?:in )?(?:den |die )?daten nicht(?: drin)?', 'was fehlt (?:in )?(?:den|diesen) daten'],
  },
  { steps: [about('noise')], en: [`(?:is|are) (?:the|this|that|these) (?:differences?|gaps?|results?|numbers?)(?: (?:between|in|of|across)(?: (?:the|spend))? ?(?:areas|vendors|groups|suppliers|categories|months))? (?:statistically )?(?:significant|real|robust|solid|meaningful|noise|chance|random|luck|just noise|just chance)(?: or (?:is it )?(?:just |only )?(?:noise|chance|random|luck|coincidence))?`, '(?:did|do) (?:you|they|he|she) (?:run|do|use|calculate)(?: an?| any)? (?:significance|statistical|hypothesis) (?:tests?|testing)', '(?:is|are) (?:this|that|it|these) (?:statistically )?significant'], de: ['(?:ist|sind) (?:der|die|dieser|diese|das) (?:unterschiede?|abstand|ergebnisse?|zahlen?)?(?: (?:zwischen|bei|in)(?: den| der)? (?:warengruppen|lieferanten|gruppen|bereichen|monaten))? ?(?:statistisch )?(?:signifikant|zufall|belastbar|bedeutsam|zufaellig)(?: oder (?:nur |bloss |reiner |einfach )*(?:zufall|rauschen|zufaellig))?', '(?:habt ihr|haben sie|hast du|hat er|hat sie|wurde|wurden) (?:einen |auch |das |auf )*(?:signifikanz\\w*|statistische\\w* tests?)(?: (?:gerechnet|gemacht|geprueft|getestet|berechnet))?'] },
  { steps: [about('proof')], en: ['(?:what|how) (?:would|could|can|do|should) (?:you|we|i|one)(?: \\w+)? ?(?:need(?: to)? |have to )?(?:do to )?(?:prove|proof|verify|confirm|be sure (?:of|about)|test|show)(?: (?:the|that|this|it|a|real))*(?: (?:root )?(?:causes?|reasons?|causality|causation|cause and effect|hypothesis|theory|guess))?(?: (?:is right|is true|is the cause))?', '(?:is|can) (?:this|that|it) (?:be )?(?:proven|proof|causal|a causal effect|really the cause|cause and effect|causation|correlation)(?: or (?:just |only )?(?:causation|correlation|coincidence))?', 'correlation or causation', '(?:does|do) correlation (?:mean|imply|equal) causation'], de: ['(?:was|wie) (?:braeuchte|brauchte|braucht|muesste|koennte|kann|wuerde|muss|koennten|muessten)(?: (?:man|ich|wir|ihr|es))?(?: \\w+){0,3} (?:um )?(?:die |das |den |eine )?(?:ursache|ursachen|kausalitaet|grund|vermutung|das|es)? ?(?:zu |sicher )?(?:beweisen|belegen|nachweisen|nachzuweisen|pruefen)', 'ist (?:das|es) (?:wirklich |tatsaechlich )?(?:die ursache|kausal|bewiesen|ein beweis|korrelation|kausalitaet|nur korrelation|nur eine korrelation|ein kausaler zusammenhang)(?: oder (?:nur |bloss )?(?:eine )?(?:korrelation|kausalitaet|zufall))?', 'korrelation oder kausalitaet'] },
  { steps: [{ kind: 'rank', by: 'wait', measure: 'changed', stat: 'share', where: [{ by: 'type', is: ['Standard'] }] }], en: ['(?:could|can|might|is|isnt|does)(?:nt)?(?: (?:it|that|the|this|be|not|there|a))* ?(?:item type|type|kind of item|spend area|area|vendor)?(?: (?:be|a|not|there))* ?(?:confound\\w*|third factor|hidden (?:variable|factor)|common cause|spurious)(?: (?:here|variable|factor|correlation))*', '(?:did|do) you (?:control|adjust|correct) for (?:the )?(?:item type|type|confounders?|spend area|area|other factors)'], de: ['(?:koennte|kann|koennten|ist|waere|ist das)(?: (?:nicht|das|da|die|der|hier|auch|vielleicht|es))*(?: (?:positionsart|positionstyp|warengruppe|art der position|typ))?(?: (?:da|nicht|hier|auch|vielleicht|ein|eine))* (?:stoerfaktor\\w*|stoergroesse\\w*|confounder|drittvariable\\w*|scheinkorrelation\\w*)(?: sein)?'] },
  { steps: [about('rebuild')], en: [`how (?:can|do|could|would) (?:i|we|one|you) (?:reproduce|rebuild|recreate|replicate|run|rerun|re run)(?: ${THIS}| (?:the|these|your|all) (?:numbers?|results?|pipeline|analysis|figures|project))?(?: (?:locally|myself|on my (?:machine|computer|laptop)|at home|from scratch))*`, `(?:can|could) (?:i|we|one) (?:reproduce|rebuild|recreate|replicate|run) (?:${THIS}|(?:the|these|your|all) (?:numbers?|results?|pipeline|analysis|figures|project))(?: (?:locally|myself|on my (?:machine|computer|laptop)|from scratch))*`, '(?:is|are) (?:this|it|the results?|the numbers?) reproducible'], de: [`wie (?:reproduziere|baue|rechne|starte|kann|koennte|fuehre) (?:ich|man|wir) (?:${DAS}|(?:die|diese|alle) (?:zahlen|ergebnisse|analyse|pipeline))?(?: (?:lokal|selbst|nach|bei mir|auf meinem (?:rechner|laptop|computer)|zu hause|aus))*(?: (?:reproduzieren|nachrechnen|nachbauen|starten|ausfuehren|laufen lassen))?`, '(?:ist|sind) (?:das|die ergebnisse|die zahlen) reproduzierbar', '(?:kann|koennte) (?:ich|man) (?:das|die zahlen|die ergebnisse|alles) (?:selbst |lokal |bei mir )*(?:reproduzieren|nachrechnen|nachbauen)'] },
  { steps: [{ kind: 'define', term: 'several' }], en: ['(?:how|what)(?: (?:do|does|is|are|happens))?(?: (?:you|this|the app|it|he|she))? ?(?:deal with|handle|handled|treat|treated|count|do with|with|about|happens with)? ?(?:several|multiple|more than one|many) (?:invoices?|payments?|deliver(?:y|ies)|goods receipts?|partial deliveries)(?: (?:per|for|on|in)(?: (?:one|an?|the|single|same))* item)?(?: handled| counted| treated)?', '(?:what about|how do you handle) partial (?:deliver(?:y|ies)|payments?|invoices?)'], de: ['wie (?:geht|gehen|wird|werden|zaehlt|zaehlen|behandelt|behandeln)(?: (?:ihr|sie|du|man|die app|es))?(?: (?:mit|bei))? ?(?:mehrere\\w*|teil) ?(?:rechnungen|zahlungen|lieferungen|teillieferungen|wareneingaenge\\w*)(?: (?:pro|je|zu|zur|bei|fuer)(?: (?:einer|eine|der|derselben|einem))? (?:position|positionen|bestellposition|bestellung))?(?: (?:um|gezaehlt|behandelt|gewertet))?(?: z b (?:bei )?\\w+)?(?: bei \\w+)?', '(?:was ist mit|wie zaehlen) teil(?:lieferungen|zahlungen|rechnungen)'] },
  { steps: [{ kind: 'define', term: 'percentile' }], en: ['how (?:do|did|are|is|was)(?: (?:you|the|a))? ?(?:p90|90(?:th)? percentiles?|percentiles?|the percentiles?|the p90|the 90(?:th)? percentile)?(?: (?:calculate|compute|calculated|computed|defined|get|work out|worked out|work))+(?: (?:the )?(?:p90|90(?:th)? percentile|percentiles?))?', '(?:what (?:is|does|s) |define |explain )(?:the |a |that )?(?:p90|90(?:th)? percentile|percentile)(?: mean)?'], de: ['wie (?:berechnest|berechnen|berechnet|ermittelt|ermittelst|kommt|rechnet|wird|werden)(?: (?:du|ihr|sie|man|die app))? ?(?:das |ein |die |auf das )?(?:90 ?(?:te[rsn]? )?perzentil|perzentile?|p90)(?: (?:berechnet|ermittelt))?', 'was (?:ist|bedeutet|heisst) (?:das |ein )?(?:90 ?(?:te[rsn]? )?perzentil|perzentil|p90)'] },
  { steps: [{ kind: 'define', term: 'open' }], en: ['how (?:do|does|did|are|is) (?:you|the app|it|this|he|she|open)? ?(?:handle|treat|deal with|account for|exclude|count|cases)?(?: (?:the|these))? ?(?:open|unfinished|incomplete|censored|unclosed|running) ?(?:cases|items|orders|months|purchases)?(?: (?:and|or))?(?: censoring)?(?: (?:handled|treated|counted))?', 'how (?:do|does|did) (?:you|the app|it) (?:handle|treat|deal with|account for) (?:right )?censoring', '(?:why|how come)(?: (?:do|is|are|did))?(?: (?:you|the|a|some|the last|those|these))* months? (?:marked |called |shown |counted )*(?:as )?open', 'what (?:is|are|does)(?: (?:an?|the))? open months?(?: mean)?', '(?:why|how)(?: (?:do|did) you (?:use|choose|pick))?(?: (?:a|the|exactly))* ?(?:0·9|90 percent|nine tenths)(?: (?:as|a|the|threshold|cutoff|limit|for|of|open|months?))*'], de: ['wie (?:geht|gehen|behandelt|behandeln|zaehlt|zaehlen|werden|wird)(?: (?:ihr|sie|du|man|die app))?(?: mit)? ?(?:offene\\w*|unfertige\\w*|unvollstaendige\\w*|noch laufende\\w*|noch offene\\w*) (?:faelle\\w*|positionen|bestellungen|monate\\w*|vorgaenge\\w*)(?: (?:um|behandelt|gezaehlt))?', '(?:warum|wieso|weshalb) (?:gerade |genau )?(?:0·9|90 percent|neun zehntel)(?: (?:als|die|eine|der))*(?: (?:schwelle|grenze|grenzwert|schwellenwert))?(?: (?:fuer|bei)(?: die| den)? ?(?:offene\\w*|noch offene\\w*)? ?(?:monate\\w*)?)?', '(?:warum|wieso|weshalb) (?:sind|gelten|heissen|ist|gilt)(?: (?:die|der|ein|manche|einige|letzten|letzte))* monate? (?:als )?(?:noch )?offen', 'was (?:ist|sind|bedeutet|heisst|bedeuten)(?: (?:ein|die|das))? (?:noch )?offene\\w* monate?\\w*'] },
  { steps: [{ kind: 'define', term: 'event' }, { kind: 'events', where: [] }], en: ['(?:what (?:is|s) (?:the )?difference between|difference between)(?: an?)? (?:events?|steps?) (?:and|vs|versus)(?: an?)? (?:items?|cases?|orders?)', '(?:what (?:is|s) (?:the )?difference between|difference between)(?: an?)? (?:items?|cases?) (?:and|vs|versus)(?: an?)? (?:events?|steps?)', 'what (?:is|s) an? event(?: here)?'], de: ['(?:was ist (?:der )?unterschied zwischen|unterschied zwischen)(?: (?:einem|einer|dem|der))? (?:events?|ereignis\\w*|schritt\\w*) und(?: (?:einem|einer|dem|der))? (?:items?|faelle\\w*|fall|position\\w*)', '(?:was ist (?:der )?unterschied zwischen|unterschied zwischen)(?: (?:einem|einer|dem|der))? (?:items?|fall|position\\w*) und(?: (?:einem|einer|dem|der))? (?:events?|ereignis\\w*|schritt\\w*)', 'was ist ein (?:event|ereignis)(?: hier)?', '(?:was|wieso|warum)(?: \\w+){0,6} (?:schief|falsch|passiert)(?: \\w+){0,6} (?:joine?n?|join|verknuepfe?n?)(?: \\w+){0,8}'] },
  { steps: [{ kind: 'events', total: true, where: [] }], en: ['how many (?:events and items|items and events|steps and items|items and steps)(?: (?:are there|exactly|in total|do you have|altogether))*', 'how many (?:events|steps) (?:are there )?(?:in total|altogether|exactly|does the (?:log|data) have|are in the (?:log|data))'], de: ['wie viele (?:events und items|items und events|schritte und positionen|positionen und schritte|events und positionen)(?: (?:gibt es|genau|insgesamt|sind es))*', 'wie viele (?:events|schritte|ereignisse) (?:gibt es |sind es |hat das protokoll )?(?:insgesamt|genau|im protokoll|in den daten)'] },
  { steps: [{ kind: 'define', term: 'median' }], en: ['(?:do|did|are) (?:you|they|these|the times|the app)(?: \\w+)? (?:use |using |take )?(?:the |a )?(?:median|mean|average)s? or (?:the |a )?(?:mean|median|average)s?(?: (?:for|and|why|of)(?: \\w+){0,5})?', 'why (?:do you use |use |did you use )?(?:the |a )?medians?(?: (?:and not|not|instead of|rather than) (?:the |an? )?(?:mean|average))?'], de: ['(?:nehmt|nehmen|nimmst|nimmt|nutzt|nutzen|rechnet|rechnen|ist das)(?: (?:ihr|sie|du|er|die app|hier|das|der|mit|dem))* ?(?:median|mittelwert|durchschnitt) oder (?:der |dem |den |das )?(?:median|mittelwert|durchschnitt)(?: (?:fuer|und|warum|bei)(?: \\w+){0,5})?', '(?:warum|wieso|weshalb) (?:der |den |nehmt ihr |nutzt ihr |nehmen sie |nimmst du )*median(?: (?:und nicht|statt|nicht)(?: (?:der|den|dem|des))? (?:mittelwert\\w*|durchschnitt\\w*))?'] },
  { steps: [{ kind: 'define', term: 'item' }], en: ['why is the (?:grain|level|unit)(?: \\w+){0,8}', 'why (?:do you|does the app|does this|did you) (?:count|use|look at|work with) (?:order )?(?:items|lines)(?: (?:and )?(?:not|instead of|rather than) (?:whole )?orders)?', '(?:what|which) (?:is|s) (?:the )?(?:grain|level of detail|unit of analysis|case id)(?: (?:here|of (?:this|the) (?:data|analysis|table)))?'], de: ['(?:warum|wieso|weshalb) (?:zaehlt|zaehlen|zaehlst|nutzt|betrachtet)(?: (?:ihr|sie|du|die app|man))? (?:bestell)?positionen(?: (?:und )?(?:nicht|statt)(?: ganze[rn]?)? bestellungen)?', '(?:was|welche[rs]?) ist (?:die |das |der )?(?:granularitaet|ebene|fall id|analyseeinheit)(?: hier)?'] },
  {
    steps: [about('tested')],
    en: [`how (?:did|do|was|were|is|are)(?: (?:you|he|she|they|the))*(?: (?:test|check|verify|validate))?(?: (?:the|your|this|all))? (?:kpis?|kpi logic|logic|calculations?|metrics?|measures?|sql|code|pipeline|app)(?: logic)?(?: (?:tested|checked|verified|validated|correct))?`, '(?:are|is) there (?:any |an )?(?:automated |automatic |unit )?tests?(?: for (?:this|that|the code|the numbers))?', '(?:do|did) (?:you|he|she|they) (?:write|have) (?:any |unit |automated |automatic )*tests?',`how (?:did|do) (?:you|${HE}) (?:test|check|verify|validate|prove)(?: ${THIS}| (?:the|these|your) (?:numbers|data|results))?`, `how (?:was|is|were|are) (?:${THIS}|(?:the|these) (?:numbers|results|data)) (?:tested|checked|verified|validated)`, `(?:is|was|are) (?:${THIS}|(?:the|these) numbers) (?:tested|checked|verified)`, `(?:can|should|may) i (?:trust|believe|rely on) (?:${THIS}|you|(?:the|these|your) (?:numbers|results|figures|answers))`, `are (?:the|these|your) (?:numbers|figures|results|answers) (?:right|correct|reliable|accurate|true|real)`, `how (?:reliable|accurate|correct|trustworthy) (?:is|are) (?:${THIS}|(?:the|these) (?:numbers|figures|results|data))`, 'how do (?:you|i) know(?: that| this)?(?: (?:is|this is|that is) (?:true|right|correct))?'],
    de: [`wie (?:wurden?|werden|wird) (?:${DAS}|(?:die|diese) (?:zahlen|daten|ergebnisse)) (?:getestet|geprueft|ueberprueft|kontrolliert|verifiziert)`, `wie (?:testest|pruefst|testen|pruefen|testet|prueft) (?:du|sie|ihr|man) (?:${DAS}|(?:die|eure|ihre|deine) (?:kpis?|kpi logik|logik|berechnung\\w*|kennzahlen|abfragen))`, `wie (?:wurden?|werden|wird|ist|sind|habt ihr|haben sie|hast du) (?:die |eure |ihre |deine )?(?:kpis?|kpi logik|logik|berechnung\\w*|kennzahlen|abfragen) (?:getestet|geprueft|ueberprueft|validiert)`, '(?:gibt es|habt ihr|haben sie|hast du) (?:automatische |auch |unit )*tests?(?: (?:dafuer|dazu|geschrieben))?', `(?:stimmen|sind) (?:die|diese) (?:zahlen|ergebnisse)(?: (?:richtig|korrekt|geprueft|getestet|verlaesslich|zuverlaessig))?`, `kann ich (?:den zahlen|diesen zahlen|dem|dir|ihnen|der app|dieser app|den daten) (?:ver)?trauen`, `wie (?:verlaesslich|zuverlaessig|genau|sicher|vertrauenswuerdig) (?:ist|sind) (?:${DAS}|(?:die|diese) (?:zahlen|daten|ergebnisse))`, 'woher (?:weisst du|wissen sie|weiss die app|weiss die ki) das'],
  },
  {
    // After an answer this asks about the number just given: its definition and its query.
    steps: [about('numbers')],
    alone: true,
    en: [`where (?:does|did) (?:this|that|the|your) (?:number|figure|value)(?: \\d+)? come from`, `where is (?:this|that|the) (?:number|figure)(?: \\d+)? from`, `how (?:do|did) you (?:get|calculate|compute|count|work out)(?: (?:this|that|these|the|your))?(?: (?:numbers?|figures?|results?))?`, `how (?:is|are|was|were) (?:this|that|the|these) (?:numbers?|figures?)(?: \\d+)? (?:calculated|computed|counted|worked out)`],
    de: [`(?:woher|wo) (?:kommt|stammt) (?:die|diese|der|dieser)? ?(?:zahl|wert)(?: \\d+)?(?: her)?`, `wie (?:wurden?|wird|werden) (?:diese|die) zahl(?:en)?(?: \\d+)? (?:berechnet|ermittelt|gezaehlt)`, 'wie (?:rechnest|zaehlst|kommst|rechnen|kommen) (?:du|sie)(?: das| auf diese zahl| darauf)?'],
  },
  { steps: [about('code')], en: [`is (?:${THIS}|the code|your code) (?:open source|public|free to use)`, `(?:what|which) licen[cs]e(?: (?:does ${THIS}|is ${THIS}) ?(?:have|use|under)?)?`, `(?:can|may) i (?:use|copy|fork|reuse|see|read) (?:the|this|your) (?:source )?code`], de: [`ist (?:${DAS}|der code) (?:open source|quelloffen|oeffentlich|frei verfuegbar)`, `(?:welche|unter welcher) lizenz(?: hat \\w+(?: \\w+)?| steht \\w+(?: \\w+)?)?`, `(?:kann|darf) ich den (?:quell)?code (?:nutzen|verwenden|kopieren|sehen|lesen|ansehen)`] },
  { steps: [about('built')], en: [`(?:what|which) (?:tools?|tech|technology|technologies|software|languages?|libraries|frameworks?|programs?|stack)(?: \\w+)? (?:did|do|does|has|have|was|were|is|are) (?:${HE}|${THIS}|you)? ?(?:use|used|using|built with|behind ${THIS})`], de: [`(?:welche[rs]?|was fuer(?: eine?)?) (?:tools?|technik|technologien?|programme?|software|sprachen?|programmiersprachen?|werkzeuge?|bibliotheken) (?:hast du|hat ${ER}|haben sie|wurden?|kommt|steckt|nutzt ${DAS})(?: hier| dafuer)? ?(?:genutzt|benutzt|verwendet|eingesetzt|zum einsatz|dahinter|dafuer)?`, '(?:welche|was fuer eine?) datenbank(?: und (?:welche )?(?:\\w+))? (?:steckt|stecken|nutzt|wird|laeuft|kommt)(?: \\w+){0,4}', `(?:laeuft|lauft|rechnet) ${DAS}(?: dann| denn)? (?:im browser|auf (?:einem|dem|nem) server|lokal)(?: oder (?:auf (?:einem|dem|nem) server|im browser|lokal))?`] },
  {
    steps: [about('columns')],
    en: ['(?:(?:if|when) i (?:upload|open|drop|use|bring|load)(?: (?:my|our|own|an|a|the))* (?:file|log|data|excel|csv|event log|export|spreadsheet) )?(?:what|which) (?:columns?|fields?|data|format|information)(?: (?:do|does|should|must|would))?(?: (?:i|we|it|my file|the file|the app|you))? (?:need|needed|required|have|expect|look for|contain)(?: (?:in|for|to have))?(?: (?:my|the|our|a))?(?: (?:file|log|data))?', '(?:what|how) (?:does|should|must) (?:my|the|our) (?:file|log|data|csv|excel)(?: file)? (?:look like|contain|have|need|be structured)'],
    de: ['(?:(?:wenn ich|falls ich)(?: \\w+){1,5} (?:hochlade|oeffne|reinlade|nutze|einlese) )?(?:welche|was fuer) (?:spalten|felder|daten|angaben|informationen) (?:brauche|braucht|brauchen|muss|muessen|benoetige|benoetigt|erwartet)(?: (?:ich|die datei|meine datei|die app|es|man|das))?(?: \\w+){0,3}', 'wie (?:muss|sollte|soll) (?:meine|die) (?:datei|tabelle|excel|csv)(?: datei)? (?:aussehen|aufgebaut sein)'],
  },
  {
    steps: [about('badfile')],
    en: ['what (?:does (?:the app|it|this)(?: do)?|happens)(?: (?:do|if|when|with))+(?: (?:i|my|the|a|an|there))*(?: (?:upload|open|drop|load|use))?(?: (?:a|an|my|the))? ?(?:broken|messy|dirty|wrong|incomplete|bad|corrupt\\w*)(?: (?:file|csv|excel|data|table))+(?: .*)?', 'what (?:if|happens if|happens when) (?:my|the|our|a) (?:file|csv|excel|data|table|log)(?: file)? (?:is|are|has|have|contains?)(?: (?:a|an|some|any))? ?(?:broken|messy|dirty|wrong|incomplete|bad|corrupt\\w*|errors?|mistakes?|gaps?|missing|unreadable)(?: .*)?', 'what (?:if|happens if|happens when)(?: (?:some|a|the|my))* (?:columns?|dates?|data|rows?|values?)(?: (?:is|are|in my file))* (?:missing|broken|unreadable|wrong)'],
    de: ['was (?:macht|passiert|tut)(?: (?:die app|das|es|dann|denn|hier))* ?(?:wenn|bei|mit)(?: \\w+){0,3} (?:kaputt\\w*|fehlerhafte\\w*|unvollstaendige\\w*|schmutzige\\w*|defekte\\w*) (?:datei\\w*|csv|excel|daten|tabelle\\w*)(?: .*)?', 'was (?:ist|passiert) wenn (?:spalten|daten|werte|eine spalte|ein datum) (?:fehlen|fehlt|falsch sind|falsch ist|kaputt sind)'],
  },
  {
    steps: [about('file')],
    en: ['(?:can|could|may) i (?:also )?(?:try|test|use|open|run)(?: (?:it|this|the app))?(?: (?:with|on|using))? (?:my|our)(?: own)? (?:file|data|excel|excel file|csv|csv file|log|event log|spreadsheet|numbers)(?: (?:too|here|as well))*', `how (?:long|hard|difficult|much work) (?:would|does|will|is) (?:it|the setup|setup|the installation)(?: take| be)? to (?:set up|install|introduce|implement|roll out|connect|use)(?: ${THIS})?(?: (?:for us|in my company|at our company|with our data))?`, `(?:how|what) do i (?:need to )?(?:install|set up|connect)(?: ${THIS})?`, `do i (?:have|need) to install (?:anything|something|a program)`, `does ${THIS} (?:also )?work with (?:sap|our sap|my sap|our data|my data|our system|our erp|oracle|other (?:data|systems?|companies)|excel|csv)`, `can ${THIS} (?:read|open|use|connect to|work with|analy[sz]e|handle) (?:sap|our sap|sap data|our erp|our data|my data|excel|csv|other data)(?: files?)?`, `(?:can|could) (?:i|we) use (?:${THIS}|you) (?:for|with|in|at) (?:our|my) (?:company|data|own data|process|purchasing|team)`],
    de: ['(?:kann|koennte|darf) ich (?:das |es |die app |hier )?(?:auch )?(?:mal )?(?:mit |an )?(?:meine[rnm]?|unsere[rnm]?)(?: eigenen?)? (?:datei|daten|excel|excel datei|csv|tabelle|zahlen) (?:testen|ausprobieren|nutzen|verwenden|hochladen|oeffnen|probieren|versuchen)', `funktioniert ${DAS} (?:auch )?mit (?:sap|unserem sap|unseren daten|meinen daten|unserem system|unserem erp|anderen daten|oracle|excel)`, `wie (?:lange dauert|aufwendig ist|schwer ist) (?:die einrichtung|die installation|die einfuehrung|der anschluss)`, `muss ich (?:etwas|was|ein programm) installieren`, `kann ${DAS} (?:auch )?(?:sap|sap daten|excel|csv|unsere daten|andere daten) (?:lesen|oeffnen|einlesen|auswerten|verarbeiten)`, `(?:kann|koennen|koennten) (?:ich|wir) ${DAS} (?:auch )?(?:fuer|mit|in|bei) (?:unsere?[nm]?|meine?[nm]?|uns)(?: (?:firma|unternehmen|daten|eigenen daten|prozess|einkauf))? ?(?:nutzen|verwenden|einsetzen)?`],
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
  { steps: [{ kind: 'view', page: 'calls', where: [] }], en: ['(?:which|what) (?:vendor|supplier)s? (?:should|do|must) (?:i|we) (?:talk to|speak to|speak with|talk with|call|contact|write to|look at|worry about)(?: first| now)?', 'whom? (?:should|do) (?:i|we) (?:call|talk to|speak to|speak with|contact)(?: first| now)?'], de: ['mit welche[mn] lieferanten (?:sollte|sollten|muss|muessen|soll|sollen) (?:ich|wir)(?: (?:zuerst|als erstes|dringend|mal))? (?:sprechen|reden)', '(?:wen|welche[nr]? lieferanten?) (?:sollte|sollten|muss|muessen|soll|sollen) (?:ich|wir)(?: (?:zuerst|als erstes))? (?:anrufen|ansprechen|kontaktieren|ansehen)'] },
  {
    steps: [step.first],
    en: ['what (?:do|should|can|could|must) (?:i|we) do(?: (?:now|next|first|here))?', 'where (?:do|should) (?:i|we) (?:start|begin)', 'what is (?:the )?(?:next step|solution|recommendation)', 'and now', 'what now', 'what (?:is|would be) your (?:advice|recommendation|suggestion)', 'what do you (?:recommend|suggest|advise)', 'how (?:can|could|do) we (?:get|be|become|do) better', 'any (?:recommendations?|suggestions?|advice)'],
    de: ['wie (?:werden|koennen|koennten) wir (?:hier )?besser(?: werden)?', 'was (?:mache|machen|tue|tun|soll|sollen|sollte|sollten|kann|koennen|muss|muessen) (?:ich|wir)(?: (?:jetzt|nun|zuerst|hier|als naechstes|noch|sonst|sonst noch|konkret|besser))?(?: (?:tun|machen))?', 'wo (?:soll|sollen|sollte|sollten|fange|fangen) (?:ich|wir)(?: am besten)? (?:anfangen|beginnen|ansetzen|an)', 'was ist (?:der naechste schritt|die loesung|die empfehlung)', '(?:was|und was) nun', 'was jetzt', 'was (?:empfiehlst|raetst|empfehlen|raten) (?:du|sie)(?: mir| uns)?'],
  },
  // After an answer this asks what helps against the thing just found.
  { steps: [step.first], alone: true, en: ['what (?:would|could|can|might|will) help(?: (?:here|most|us|the most))?', 'what (?:do|should|can|could|must) (?:i|we) do about (?:it|this|that)', 'what (?:would|could|can|might) help against (?:it|this|that)'], de: ['was (?:mache|machen|tue|tun|soll|sollen|sollte|sollten|kann|koennen|muss|muessen) (?:ich|wir) (?:dagegen|daran|da)(?: (?:tun|machen|aendern))?', 'was (?:hilft|wuerde helfen|koennte helfen|kann helfen)(?: (?:hier|uns|am meisten))?', 'was (?:wuerde|koennte|kann) (?:hier|da|dort|uns|dagegen)(?: am meisten)? helfen', 'was hilft dagegen'] },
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
  // After an answer these ask what its words mean.
  { steps: [step.simple], alone: true, en: ['(?:please )?(?:explain|clarify) (?:that|this|it)(?: please)?', 'what (?:does|do) (?:this|that|it) mean(?: exactly)?', 'i (?:do not|dont|did not|didnt) (?:understand|get) (?:this|that|it)'], de: ['(?:erklaer\\w*|erlaeuter\\w*)(?: sie)?(?: mir)? (?:das|es|dies)(?: bitte)?', 'was (?:heisst|bedeutet|meint)(?: denn| jetzt)? (?:das|es|dies)(?: genau| denn)?', '(?:das )?versteh\\w*(?: ich)?(?: das)? nicht'] },
  { steps: [step.simple], alone: true, en: [`(?:please )?explain ${THIS}(?: to me)?(?: (?:simply|again|please|like i am five|in simple words|in plain english))*`, 'i (?:do not|dont|did not|didnt) (?:understand|get)(?: the question)?'], de: [`erklaer(?:e|en sie|en)?(?: mir| uns)?(?: bitte)? ${DAS}(?: (?:bitte|einfach|noch mal|nochmal|genauer|kurz|ganz einfach))*`, 'ich verstehe? (?:es )?nicht', 'einfacher(?: bitte)?'] },
  { steps: [step.simple], en: ['(?:please )?explain (?:everything|all (?:of )?(?:this|that)|the whole thing)(?: to me)?(?: (?:simply|again|please|like i am five|in simple words|in plain english))*', 'i (?:do not|dont|did not|didnt) (?:understand|get) (?:anything|any of (?:this|that))', '(?:in )?(?:simple|plain|simpler) (?:words|english|terms)(?: please)?', '(?:come )?again(?: please)?'], de: ['erklaer(?:e|en sie|en)?(?: mir| uns)?(?: bitte)? (?:alles|das alles|das ganze)(?: (?:bitte|einfach|noch mal|nochmal|genauer|kurz|ganz einfach))*', 'ich versteh(?:e)? (?:nur bahnhof|gar nichts|nichts|das alles nicht|kein wort)', '(?:in )?einfachen worten(?: bitte)?'] },
  { steps: [about('hello')], en: ['(?:hi|hello|hey|howdy|good (?:morning|afternoon|evening|day))(?: (?:there|bao|all|everyone))?', '(?:how are you|how is it going|what is up)(?: today)?', 'is (?:anybody|anyone|someone) (?:there|here)'], de: ['(?:hallo|hi|hey|moin(?: moin)?|servus|gruess gott|guten (?:tag|morgen|abend)|tach|na)(?: (?:zusammen|bao|du|alle))?', 'wie geht(?: es|s)?(?: dir| ihnen)?', 'ist (?:da |hier )?(?:jemand|wer)(?: da)?'] },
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
/** "I know nothing about purchasing", "I have little time": said before or after the question itself. */
const SCENE = /^ (?:(?:and|und|but|aber|also|so) )?(?:kurz gesagt|in kuerze|ganz kurz|in short|briefly|tldr|long story short|ich kenne? mich (?:\S+ ){1,6}(?:nicht|kaum|wenig|null) aus|ich habe? (?:\S+ ){0,3}(?:wenig|keine|kaum|nur (?:eine?|\S+)|null) (?:zeit|ahnung|minuten?|sekunden?)(?: \S+){0,4}|ich (?:bin|arbeite|komme) (?:aus|in|im|vom|von|bei) (?:\S+ ?){1,4}|ich (?:bin|seh|sehe) (?:nur |hier )?(?:bunte |lauter )?(?:laie|neu hier|recruiter\w*|punkte)|i (?:know|understand) (?:nothing|little|not much) (?:about|of) (?:\S+ ?){1,3}|i (?:have|got|only have) (?:no|little|only|just)(?: \S+){1,4}|i (?:am|m|work) (?:a |an |in |from |at )(?:\S+ ?){1,4}|(?:this|it|das) (?:looks|sieht) (?:\S+ ?){1,4}) $/

/** Also "what can they do, and when could they start?": two of these questions in one sentence. */
export function everyday(text: string, follows = false): Step[] | null {
  const one = sentence(text, follows)
  if (one || text.length > 160) return one
  for (const m of text.matchAll(/ (?:, )?(?:and|und|sowie) | [,;.?] /g)) {
    const left = sentence(text.slice(0, m.index + 1), follows)
    const right = left && sentence(text.slice(m.index + m[0].length - 1), true)
    if (right) return [...left, ...right.filter((x) => !left.some((y) => JSON.stringify(x) === JSON.stringify(y)))]
  }
  return null
}

function sentence(text: string, follows: boolean): Step[] | null {
  rules ??= RULES.map((x) => ({ steps: x.steps, alone: !!x.alone, en: whole(x.en), de: whole(x.de) }))
  const told = text.replace(/ (what|that|there|where|who|how)s(?= )/g, ' $1 is').split(/ [.,:;](?= )/).filter((x) => !SCENE.test(` ${x.trim()} `)).join(' ')
  const plain = told.replace(/[.,:;]/g, ' ').replace(/ {2,}/g, ' ').replace(FILLER, '').trim()
  // Longer ones are never small talk, and testing them would only cost time.
  if (!plain || plain.length > 100) return null
  // "And how long did it take?"
  const bare = plain.replace(/^(?:(?:and|und|but|aber|ok|okay|so|also|well|krass|wow|hm+|ngl|sorry) )+/, '')
  for (const text of bare === plain || bare.length < 4 ? [plain] : [plain, bare]) for (const x of rules) if (!(x.alone && follows) && (x.en?.test(text) || x.de?.test(text))) return structuredClone(x.steps)
  return null
}
