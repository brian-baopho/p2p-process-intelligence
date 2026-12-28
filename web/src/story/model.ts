// The Power BI report behind the app: the same items as a star schema. powerbi.json is written from
// the project in powerbi/ by `make powerbi-pack`, and a test compares the two.

import type { Ctx } from '../answer/types.ts'
import { INK } from '../crowd/formation.ts'
import { BIT } from '../data/items.ts'
import { FIRST, type Scene } from './opening.ts'
import { legendOf } from '../answer/kit.ts'
import { starScene, type Star } from '../stage/views.ts'
import facts from './powerbi.json' with { type: 'json' }

export const MEASURES: { name: string; about: string; dax: string }[] = facts.measures

type Name = keyof typeof facts.tables
const NAMES: Partial<Record<Name, [string, string]>> = {
  fct_items: ['Items', 'Positionen'],
  fct_events: ['Steps', 'Schritte'],
  sod_conflicts: ['Two jobs, one person', 'Zwei Aufgaben, eine Person'],
  dim_month: ['Months', 'Monate'],
  dim_spend_area: ['Spend areas', 'Warengruppen'],
  dim_flow: ['Invoice checks', 'Rechnungsprüfungen'],
  dim_company: ['Companies', 'Gesellschaften'],
  dim_vendor: ['Vendors', 'Lieferanten'],
  kpi_variants: ['Paths', 'Wege'],
  activity_catalog: ['Kinds of steps', 'Arten von Schritten'],
  sod_rules: ['Rules', 'Regeln'],
}

/** The facts in the middle and on the right, the small tables around them. */
const WIDE: Star[] = [
  { id: 'fct_items', x: 0.42, y: 0.47, r: 0.25, part: 0.66 },
  { id: 'fct_events', x: 0.84, y: 0.24, r: 0.15, part: 0.28, ink: INK.calm },
  { id: 'sod_conflicts', x: 0.84, y: 0.72, r: 0.07, part: 0.06, ink: BIT.duties },
  { id: 'dim_month', x: 0.24, y: 0.02, r: 0, part: 0 },
  { id: 'dim_spend_area', x: 0.0, y: 0.24, r: 0, part: 0 },
  { id: 'dim_flow', x: 0.0, y: 0.5, r: 0, part: 0 },
  { id: 'dim_company', x: 0.0, y: 0.76, r: 0, part: 0 },
  { id: 'dim_vendor', x: 0.24, y: 0.97, r: 0, part: 0 },
  { id: 'kpi_variants', x: 0.54, y: 0.97, r: 0, part: 0 },
  { id: 'activity_catalog', x: 0.6, y: 0.02, r: 0, part: 0 },
  { id: 'sod_rules', x: 1, y: 0.97, r: 0, part: 0 },
]
const NARROW: Star[] = [
  { id: 'fct_items', x: 0.5, y: 0.34, r: 0.24, part: 0.66 },
  { id: 'fct_events', x: 0.25, y: 0.76, r: 0.14, part: 0.28, ink: INK.calm },
  { id: 'sod_conflicts', x: 0.78, y: 0.75, r: 0.065, part: 0.06, ink: BIT.duties },
  { id: 'dim_month', x: 0, y: 0.0, r: 0, part: 0 },
  { id: 'dim_spend_area', x: 0.5, y: 0.0, r: 0, part: 0 },
  { id: 'dim_flow', x: 1, y: 0.0, r: 0, part: 0 },
  { id: 'dim_company', x: 0, y: 0.3, r: 0, part: 0 },
  { id: 'dim_vendor', x: 1, y: 0.24, r: 0, part: 0 },
  { id: 'kpi_variants', x: 1, y: 0.5, r: 0, part: 0 },
  { id: 'activity_catalog', x: 0, y: 0.56, r: 0, part: 0 },
  { id: 'sod_rules', x: 1, y: 0.95, r: 0, part: 0 },
]

export function powerbi(c: Ctx): Scene | null {
  const { items, lang, f } = c
  // The report is about the public data, not about a file of the visitor's own.
  if (items.source === 'file') return null
  const de = lang === 'de'
  const links = facts.links.filter((l) => l.every((t) => NAMES[t as Name])) as [string, string][]
  return {
    id: 'powerbi',
    layout: 'split',
    question: de ? 'Gibt es das auch in Power BI?' : 'Is there a Power BI report too?',
    headline: [de ? 'Dieselben Zahlen, als Bericht in Power BI.' : 'The same numbers, as a report in Power BI.'],
    body: [
      [
        de
          ? `Alle ${f.int(FIRST.items)} Positionen als Sternschema, dazu ${f.int(MEASURES.length)} Kennzahlen in DAX und fünf Seiten: Überblick, Lieferanten, Prozess, Regeln und ein Abgleich mit den offiziellen Zahlen.`
          : `All ${f.int(FIRST.items)} items as a star schema, with ${f.int(MEASURES.length)} measures in DAX and five pages: overview, vendors, process, controls and a check against the official numbers.`,
      ],
    ],
    extra: 'powerbi',
    picture: {
      build: (room) => starScene(items, room, room.phone ? NARROW : WIDE, links),
      labels: Object.fromEntries(
        Object.entries(NAMES).map(([id, name]) => [id, { text: [name[de ? 1 : 0]], small: [de ? `${f.int(facts.tables[id as Name])} Zeilen` : `${f.int(facts.tables[id as Name])} rows`] }]),
      ),
      needs: (_, phone) => (phone ? 470 : 460),
      legend: legendOf(c, () => true),
      alt: de ? 'Das Sternschema: in der Mitte die Positionen, verbunden mit Monaten, Warengruppen, Lieferanten und weiteren Tabellen' : 'The star schema: the items in the middle, linked to months, spend areas, vendors and other tables',
    },
    next: [],
  }
}
