// Turns what people type into plain lower-case words: umlauts spelled out, punctuation reduced to
// commas and full stops, and small typing errors corrected against the words the app knows.

/** Slips in words too short for the general correction. */
const SLIPS: Record<string, string> = { hwo: 'how', waht: 'what', wich: 'which', whcih: 'which', teh: 'the', adn: 'and', thier: 'their', wiviel: 'wieviel', wivile: 'wie viele', udn: 'und', dei: 'die', nciht: 'nicht', wei: 'wie', whta: 'what', hte: 'the', fro: 'for', alot: 'a lot', b4: 'before', u: 'you', ur: 'your', nen: 'einen', ne: 'eine', cuz: 'because', coz: 'because', wanna: 'want to', gonna: 'going to', wot: 'what', wat: 'was', sumthing: 'something', smth: 'something', sth: 'something', ppl: 'people', pls: 'please', plz: 'please', til: 'until', gehts: 'geht es', nervt: 'aerger', thx: 'thanks', fruh: 'frueh', spat: 'spaet', fur: 'fuer', uber: 'ueber', aera: 'area', aeras: 'areas', shwo: 'show', hw: 'how', wit: 'with', al: 'all', payd: 'paid', mor: 'more', gabs: 'gab es', dauerts: 'dauert es', gibts: 'gibt es', nich: 'nicht', nem: 'einem', wheres: 'where is', hows: 'how is', watis: 'what is', whos: 'who is', lauft: 'laeuft', posten: 'positionen', arive: 'arrive', wuold: 'would', thru: 'through', defintion: 'definition', eigentlcih: 'eigentlich' }

/** Openings that say nothing about the question, but contain words like "would". */
const POLITE =
  / (?:guten (?:tag|morgen|abend)|good (?:morning|afternoon|evening|day)|(?:mich|uns) (?:wuerde?|wuerd) (?:\w+ ){0,2}interessieren|(?:ich|wir) (?:wuerde?n?|wuerd|haette?n?|moechte?n?) (?:\w+ ){0,2}(?:wissen|verstehen)|(?:i|we) (?:would|d|was|were|am|are) (?:just )?(?:like|love|wondering|curious)(?: to (?:know|see|hear|understand))?|id (?:like|love) to (?:know|see|hear|understand)|(?:just )?(?:wondering|curious)|for (?:example|instance)|zum beispiel|(?:(?:ich|wir) brauchen? )?(?:fuer|zu|for) (?:das|den|die|unser|unsere|unseren|mein|meinen|meine|the|my|our|a|an|ein|einen) (?:\w+ )?\w*(?:meeting|termin|besprechung|sitzung|praesentation|presentation)(?: (?:(?:am|on) (?:montag|dienstag|mittwoch|donnerstag|freitag|monday|tuesday|wednesday|thursday|friday)|heute|morgen|tomorrow|today))(?= (?:einen?|eine|an?|the|den|ich|i|we|wir) )|an (?:meiner|unserer|ihrer|deiner|eurer) stelle|in (?:my|our|his|her|their) (?:place|shoes|position)|if (?:you were|i were you)(?: (?:me|us))?|(?:mal )?ehrlich(?: gesagt)?|honestly|to be honest|be honest)(?: ,| if| ob)?(?= )/g

export function normal(s: string): string {
  const out = s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\be\.?g\.?(?=\s)|\bz\.\s?b\.|\bi\.e\./g, ' ')
    .replace(/\bt\s?&\s?ep?\b/g, 'trading & end products')
    .replace(/\be-?mail/g, 'email')
    // Not the item type "Standard".
    .replace(/\b(?:standard ?deviations?|standardabweichung(?:en)?|std\.? ?dev(?:iation)?|stdev)\b/g, 'stddev')
    .replace(/\bwas is\b/g, 'was ist')
    .replace(/([a-z]) n (?=[a-z])/g, '$1 and ')
    // "more then 5000", but not "what helps more then?"
    .replace(/\b(more|less|fewer|higher|lower|better|worse|bigger|smaller|longer|shorter|greater|larger|faster|slower|later|earlier|older|other|often) then (?=\d|the |an? |our |average|usual|others?\b|elsewhere|half|one|two|three|five|ten)/g, '$1 than ')
    .replace(/\b\d+ (?=(?:seconds?|sekunden?|sek|sec) )/g, '')
    // "Im 2. Quartal": the full stop belongs to the number.
    .replace(/\b([1-4])\. ?(?=(?:quartal|halbjahr))/g, '$1 ')
    // "The first with the last quarter" leaves out a word that both sides need.
    .replace(/\b(first|second|third|erste[nsrm]?|zweite[nsrm]?|dritte[nsrm]?) (with|and|to|vs|versus|mit|und|gegen|zum|aufs?|auf das|ins) ((?:the |der |dem |das |den )?(?:last|second|third|fourth|letzte[nsrm]?|zweite[nsrm]?|dritte[nsrm]?|vierte[nsrm]?)) (quarter|quartal|half|halbjahr)\b/g, '$1 $4 $2 $3 $4')
    .replace(/\bwhen it comes to\b/g, 'for')
    .replace(/\bwenn es um (.{3,40}?) geht\b/g, 'bei $1')
    .replace(/\btop(?=\d)/g, 'top ')
    .replace(/%|\bprozent\b|\bpct\b|\bper cent\b/g, ' percent ')
    .replace(/€/g, ' euro ')
    .replace(/\$/g, ' dollar ')
    .replace(/['’`´]/g, '')
    .replace(/vendor\s?id[_\s-]?(?=\d)/g, 'vendorid_')
    .replace(/(\d)\.(\d)/g, '$1·$2')
    .replace(/[?!.;:\n]+/g, ' . ')
    .replace(/,|\s[–-]\s/g, ' , ')
    .replace(/[^a-z0-9_&·,.]+/g, ' ')
    // German puts a comma where the thought goes on: "bezahlt, bevor die Ware da war".
    .replace(/ +, +(?=(?:bevor|before|ehe|dass|als|die (?:eigentlich )?getrennt) )/g, ' ')
    .replace(/(^|\s)[.,](?=\s*[.,])/g, ' ')
    .trim()
  const all = ` ${out.replace(/\s+/g, ' ').replace(/[a-z]+(?:\d+)?/g, (w) => SLIPS[w] ?? w)} `
  const bare = all.replace(POLITE, ' ').replace(/ {2,}/g, ' ')
  // Somebody who only says "Good morning" still said something.
  return /[a-z0-9]/.test(bare) ? bare : all
}

/** Words that were not understood, the way the visitor wrote them. */
export const asWritten = (question: string, lost: string[]): string[] => [
  ...new Set(question.split(/[^\p{L}\p{N}'’_-]+/u).filter((w) => w && lost.some((x) => normal(w).includes(` ${x} `)))),
]

/** Edit distance; two swapped letters count a little less than one error. Stops above `most`. */
export function distance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, k) => k)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let low = i
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + same)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 0.9)
      row.push(v)
      if (v < low) low = v
    }
    if (low > most) return most + 1
    before = last
    last = row
  }
  return last[b.length]
}

/** Corrects words the app does not know, if exactly one known word is close enough. */
export function spell(text: string, known: (w: string) => boolean, words: readonly string[]): string {
  return text.replace(/ [a-z]{5,}(?= )/g, (match) => {
    const w = match.slice(1)
    if (known(w)) return match
    const most = w.length < 9 ? 1 : 2
    let best = ''
    let low = most + 1
    let tie = false
    for (const x of words) {
      // Short words are too close to each other: "map" is no "mai".
      if (x.length < 5 || Math.abs(x.length - w.length) > most) continue
      // Typing errors rarely touch the first letter.
      if (x[0] !== w[0] && !(w.length > 5 && x[1] === w[0])) continue
      const d = distance(w, x, most)
      if (d < low) {
        low = d
        best = x
        tie = false
      } else if (d === low && x !== best) tie = true
    }
    return best && (!tie || w.length > 6) ? ` ${best}` : match
  })
}
