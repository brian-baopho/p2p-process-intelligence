// The data calls vendors "vendorID_0550". Queries need that name, and so do the checks on the
// language model's text. A reader does not: on the screen it becomes "vendor 0550".

import type { Lang } from './format.ts'

const CODE = 'vendorID_\\d+'
const CODES = new RegExp(`(?:\\b(vendors?|suppliers?|Lieferant(?:en)?) )?\\b(${CODE}(?:(?:, | and | und )${CODE})*)`, 'g')
/** After these words German needs "den Lieferanten 0197 und 0316", after all others "die Lieferanten". */
const DATIVE = /(?:^|[\s(„])(?:an|aus|bei|gegenüber|hinter|mit|nach|neben|seit|unter|von|vor|zu|zwischen)$/i

/** `start`: the text begins a sentence, a label or a table cell of its own. */
export function named(text: string, lang: Lang, start = true): string {
  if (!text.includes('vendorID_')) return text
  return text.replace(CODES, (_, word: string | undefined, codes: string, at: number) => {
    const ids = codes.replaceAll('vendorID_', '')
    if (word) return `${word} ${ids}`
    const before = text.slice(0, at).trimEnd()
    const first = before ? /[.:!?]["”“]?$/.test(before) : start
    const several = ids.includes(' ')
    if (lang === 'de') return several ? `${first ? 'Die' : DATIVE.test(before) ? 'den' : 'die'} Lieferanten ${ids}` : `Lieferant ${ids}`
    return `${first ? 'V' : 'v'}endor${several ? 's' : ''} ${ids}`
  })
}
