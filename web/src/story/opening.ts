// The first scene, and what the page needs to know about the others before they are loaded. The
// opening has to appear within a second or two on a phone, so nothing heavy is imported here.

import { linePicture } from '../answer/kit.ts'
import { itemsPhrase } from '../answer/phrases.ts'
import type { Answer, Ctx, Step } from '../answer/types.ts'
import { share } from '../engine/measure.ts'
import type { Filter } from '../engine/select.ts'
import { format, oneIn, type Lang } from '../text/format.ts'
import type { PageId, SceneId } from './pages.ts'

export { SCENES, type SceneId } from './pages.ts'

export type Layout = 'wide' | 'split' | 'page'

export interface Scene extends Answer {
  id: PageId
  /** The question the app asks itself before this scene. */
  question?: string
  /** The same question the way the app reads it, so that "and why?" typed under a scene works. */
  reads?: { steps: Step[]; winner?: { by: 'area' | 'vendor'; name: string } }
  /** Wide pictures stand under the text, tall texts stand beside the picture. `page`: more than a picture. */
  layout: Layout
}

export const TABS: Record<SceneId, [string, string]> = {
  line: ['What happens', 'Was passiert'],
  where: ['Where', 'Wo'],
  why: ['Why', 'Warum'],
  fix: ['What to do', 'Was tun'],
  author: ['Who made this', 'Wer das gemacht hat'],
}

/** The button that leads to the next scene asks the question that comes next. */
export const ONWARD: Record<SceneId, [string, string]> = { line: ['What happens?', 'Was passiert?'], where: ['Where?', 'Wo?'], why: ['Why?', 'Warum?'], fix: ['What to do?', 'Was tun?'], author: ['Built by?', 'Von wem?'] }

/** Totals of the public data for the very first paint, before any data has arrived. */
export const FIRST = { items: 251_646, problems: 51_696 }

const TH = ['', '', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte']

/** The two sentences everything else follows from: the plan, and what became of it. */
export function opening(lang: Lang, n: number, problems: number, file?: string, checked = true, lens: Filter = []): { plan: string; reality: string; key: string } {
  const f = format[lang]
  const k = oneIn(problems / n)
  const some = lens.length ? itemsPhrase(lens, lang, { one: n === 1 }) : ''
  if (lang === 'de')
    return {
      plan: 'Auf dem Papier läuft jeder Einkauf in gerader Linie.',
      reality: !checked
        ? 'Ob das hier stimmt, zeigt diese Datei nicht.'
        : !problems
        ? 'Und hier läuft es wirklich so.'
        : k && k <= 10
          ? `In Wirklichkeit tanzt jeder ${TH[k]} aus der Reihe.`
          : `In Wirklichkeit tanzen ${f.pct(problems / n, 0)} aus der Reihe.`,
      key: some
        ? `Jeder Punkt ist eine von ${f.int(n)} ${some}. Die Farbe zeigt, was dabei schiefging.`
        : file
        ? `Jeder Punkt ist eine von ${f.int(n)} Bestellpositionen aus ${file}.${problems ? ' Die Farbe zeigt, was schiefging.' : ''}`
        : `Jeder Punkt ist eine von ${f.int(n)} Bestellpositionen eines Farbenherstellers. Die Farbe zeigt, was dabei schiefging.`,
    }
  return {
    plan: 'On paper, every purchase runs in a straight line.',
    reality: !checked ? 'Whether that is true here, this file does not show.' : !problems ? 'And here it really does.' : k && k <= 12 ? `In reality, one in ${f.word(k)} gets out of line.` : `In reality, ${f.pct(problems / n, 0)} get out of line.`,
    key: some
      ? `Each dot is one of ${f.int(n)} ${some}. Its colour shows what went wrong.`
      : file
      ? `Each dot is one of ${f.int(n)} ordered items in ${file}.${problems ? ' Its colour shows what went wrong.' : ''}`
      : `Each dot is one of ${f.int(n)} items that a paint company ordered. Its colour shows what went wrong.`,
  }
}

/** Everybody on their way from order to payment. */
export function line(c: Ctx): Scene {
  const { items, lang } = c
  const o = opening(lang, items.n, share(items, 'problem').hit, items.source === 'file' ? items.title : undefined, items.checks.length > 0, c.lens)
  return { id: 'line', layout: 'wide', headline: [`${o.plan}\n${o.reality}`], body: [[o.key]], picture: linePicture(c), next: [] }
}
