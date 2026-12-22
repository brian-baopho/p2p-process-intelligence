// The number check: every figure in an AI answer must come from a tool result or the question.
// Anything else is marked in the answer, so a made-up number is visible at once.

export interface Piece {
  text: string
  /** null: not a number. true: found in a tool result. false: not found anywhere. */
  ok: boolean | null
}

/** All numbers inside a tool result, including those in ids and month names. */
export function numbersIn(value: unknown, out: Set<number> = new Set()): Set<number> {
  if (typeof value === 'number') out.add(value)
  else if (typeof value === 'string') for (const m of value.matchAll(/\d+(?:\.\d+)?/g)) out.add(Number(m[0]))
  else if (Array.isArray(value)) {
    out.add(value.length)
    for (const v of value) numbersIn(v, out)
  } else if (value && typeof value === 'object') for (const v of Object.values(value)) numbersIn(v, out)
  return out
}

const NUMBER = /(?<![\w.,])[+\-−]?\d+(?:[.,’' \u202f\u00a0]\d{3})*(?:[.,]\d+)?(?:\s?(?:%|percent|Prozent|k\b|million|Mio\.?|Tsd\.?))?/g

/** The values a written number can stand for: "1.234" is 1,234 in German and 1.234 in English. */
function readings(raw: string): { value: number; decimals: number }[] {
  const body = raw.replace(/[^\d.,]/g, '')
  const out: { value: number; decimals: number }[] = []
  const add = (s: string) => {
    const v = Number(s)
    if (!Number.isNaN(v)) out.push({ value: v, decimals: s.includes('.') ? s.length - s.indexOf('.') - 1 : 0 })
  }
  add(body.replace(/,/g, '')) // 1,234.5
  add(body.replace(/\./g, '').replace(',', '.')) // 1.234,5
  add(body.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'))
  return out
}

function known(raw: string, facts: number[]): boolean {
  const percent = /%|percent|prozent/i.test(raw)
  const scale = /k$|Tsd/i.test(raw) ? 1e3 : /mio|million/i.test(raw) ? 1e6 : 1
  return readings(raw).some(({ value, decimals }) => {
    const tolerance = 0.5 * 10 ** -decimals * 1.0001 + 1e-9
    return facts.some((f) => {
      const a = Math.abs(f)
      if (percent) return Math.abs(a * 100 - value) <= tolerance || Math.abs((1 - a) * 100 - value) <= tolerance
      return Math.abs(a / scale - value) <= tolerance
    })
  })
}

export function checkNumbers(answer: string, sources: unknown[]): { pieces: Piece[]; total: number; unknown: string[] } {
  const facts = [...numbersIn(sources)]
  const pieces: Piece[] = []
  const missing: string[] = []
  let at = 0
  let total = 0
  for (const m of answer.matchAll(NUMBER)) {
    const raw = m[0]
    const bare = Number(raw)
    // "1." at the start of a line is a list marker, not a figure.
    const marker = /^\d+$/.test(raw) && /(^|\n)\s*$/.test(answer.slice(0, m.index)) && /^[.)]\s/.test(answer.slice(m.index + raw.length))
    if (marker) continue
    total++
    // One and two are words more often than figures.
    const ok = (Number.isInteger(bare) && Math.abs(bare) <= 2) || known(raw, facts)
    if (!ok) missing.push(raw.trim())
    pieces.push({ text: answer.slice(at, m.index), ok: null }, { text: raw, ok })
    at = m.index + raw.length
  }
  pieces.push({ text: answer.slice(at), ok: null })
  return { pieces: pieces.filter((p) => p.text), total, unknown: missing }
}
