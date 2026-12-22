// Writes public/sample-log.csv: a made-up company, so visitors can try "Your log" at once.
// It looks like a German SAP export (semicolons, day.month.year, other step names than BPI 2019)
// to show that columns and steps are recognised. The same seed always gives the same file.
//
//   node scripts/make-sample.mjs

import { writeFileSync } from 'node:fs'

let seed = 20250117
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}
const pick = (list) => list[Math.floor(rnd() * list.length)]
const days = (mean) => -Math.log(1 - rnd() * 0.98) * mean

const AREAS = { Rohstoffe: 0.3, Verpackung: 0.2, Instandhaltung: 0.22, IT: 0.12, Marketing: 0.16 }
const area = () => {
  let u = rnd()
  for (const [a, p] of Object.entries(AREAS)) if ((u -= p) < 0) return a
  return 'IT'
}
const buyers = ['mm.kaya', 'mm.vogel', 'mm.lind', 'mm.ross']
const store = ['wh.ott', 'wh.berg', 'wh.nowak']
const clerks = ['fi.adler', 'fi.brandt', 'fi.celik']
const DAY = 86_400_000
const start = Date.UTC(2024, 0, 2, 8)
const end = Date.UTC(2024, 11, 20)

const rows = []
for (let i = 0; i < 2600; i++) {
  const a = area()
  const vendor = `V-${1000 + Math.floor(rnd() ** 2 * 60) + Object.keys(AREAS).indexOf(a) * 100}`
  const position = `45${String(100000 + Math.floor(i / 2)).padStart(8, '0')}/${(i % 2) * 10 + 10}`
  const value = Math.round(80 + rnd() ** 3 * 24_000)
  const ordered = start + rnd() * (end - start)
  const buyer = pick(buyers)
  const early = rnd() < (a === 'Marketing' ? 0.42 : 0.03)
  const changed = rnd() < (a === 'Verpackung' ? 0.38 : 0.09)
  const blocked = rnd() < (a === 'Instandhaltung' ? 0.4 : 0.12)
  const events = []
  const add = (t, step, who) => events.push([t, step, who])
  add(ordered, 'Bestellung angelegt', buyer)
  add(ordered + days(1.5) * DAY, 'Bestellung freigegeben', rnd() < 0.02 ? buyer : 'mm.leitung')
  const received = ordered + (4 + days(12)) * DAY
  if (changed) add(ordered + (0.4 + rnd() * 0.5) * (received - ordered), pick(['Menge geändert', 'Preis geändert']), buyer)
  add(received, 'Wareneingang gebucht', rnd() < (a === 'IT' ? 0.3 : 0.02) ? buyer : pick(store))
  const invoiced = early ? ordered - (1 + days(6)) * DAY : received + days(4) * DAY
  add(invoiced, 'Rechnung des Lieferanten', '')
  const booked = Math.max(invoiced, ordered) + (1 + days(4)) * DAY
  const clerk = pick(clerks)
  add(booked, 'Rechnung gebucht', clerk)
  const lifted = booked + (3 + days(11)) * DAY
  if (blocked) add(lifted, 'Zahlsperre aufgehoben', rnd() < 0.1 ? clerk : 'fi.leitung')
  add((blocked ? lifted : booked) + (12 + days(9)) * DAY + (changed ? 7 * DAY : 0), 'Rechnung bezahlt', 'BATCH')
  for (const [t, step, who] of events) if (t < end + 25 * DAY) rows.push([t, position, step, who, vendor, a, value])
}
rows.sort((x, y) => x[0] - y[0])
const two = (n) => String(n).padStart(2, '0')
const stamp = (t) => {
  const d = new Date(t)
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`
}
const money = (v) => `${Math.floor(v / 1000) ? `${Math.floor(v / 1000)}.${String(v % 1000).padStart(3, '0')}` : v},00`
const text = ['Position;Aktivität;Zeitpunkt;Benutzer;Lieferant;Warengruppe;Bestellwert', ...rows.map(([t, p, s, w, v, a, m]) => [p, s, stamp(t), w, v, a, money(m)].join(';'))].join('\n')
writeFileSync(new URL('../public/sample-log.csv', import.meta.url), `${text}\n`)
console.log(`${rows.length} events, ${Math.round(text.length / 1024)} KB`)
