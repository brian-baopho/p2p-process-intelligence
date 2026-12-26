import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { BIT, RULE_SHIFT } from '../../src/data/items.ts'
import { flowName, postingOf, signOf } from '../../src/file/codes.ts'
import { CATALOG, settle, understand, type Role } from '../../src/file/steps.ts'
import { csv, openAll } from './make.ts'

/** The seeds have no quotes or commas inside the columns used here. */
const seed = (name: string) =>
  readFileSync(new URL(`../../../dbt/seeds/${name}.csv`, import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','))

test('the known steps are the ones of dbt/seeds/activity_catalog.csv', () => {
  const mine = [...CATALOG.values()].map((s) => [s.name, s.stage, String(s.changes)].join())
  expect(mine.sort()).toEqual(seed('activity_catalog').map((r) => [r[0], r[1], r[3]].join()).sort())
})

test('the duties rules are the ones of dbt/seeds/sod_rules.csv', async () => {
  const rules = seed('sod_rules')
  expect(rules.map((r) => r[0])).toEqual(['SOD-1', 'SOD-2', 'SOD-3', 'SOD-4'])
  // One item per rule: the same person does its two steps, everybody else is somebody else.
  const rows = rules.flatMap(([id, a, b]) =>
    ['Create Purchase Order Item', 'Release Purchase Order', 'Record Goods Receipt', 'Record Invoice Receipt', 'Remove Payment Block', 'Clear Invoice'].map((step, k) => [
      id, step, `2018-01-0${k + 1} 10:00`, step === a || step === b ? 'ann' : `person ${k}`,
    ]),
  )
  const { items } = await openAll([csv('log.csv', [['Case ID', 'Activity', 'Timestamp', 'User'], ...rows])])
  expect(Array.from(items.bits, (b) => [b & BIT.duties, b >> RULE_SHIFT])).toEqual([1, 2, 4, 8].map((rule) => [BIT.duties, rule]))
})

describe('steps in other words', () => {
  type Expected = Role | 'change' | null
  const WORDS: [Expected, string][] = [
    ['order', 'Create Purchase Order|PO Created|Purchase order created|Create PO Item|Place order|Bestellung angelegt|Bestellung erstellt|Bestellposition anlegen|Bestellung erfasst|ME21N'],
    ['approve', 'Approve Purchase Order|PO Approved|Release PO|Bestellung freigegeben|Bestellung genehmigt|Bestellfreigabe|ME29N'],
    ['goods', 'Goods Receipt|Goods received|Receive Goods|Post Goods Receipt|GR posted|Wareneingang|Wareneingang gebucht|WE gebucht|Ware erhalten|Lieferung eingetroffen|MIGO'],
    ['service', 'Service Entry Sheet Created|Leistungserfassung|Leistung erfasst|ML81N'],
    ['arrived', 'Invoice received|Receive Invoice|Scan Invoice|Rechnung eingegangen|Rechnungseingang'],
    ['bill', 'Vendor invoice date|Invoice dated by supplier|Rechnungsdatum|Rechnung des Lieferanten|Rechnung vom Lieferanten gestellt'],
    ['booked', 'Post Invoice|Invoice Posted|Book invoice|Enter Invoice|Invoice Receipt posted|Rechnung gebucht|Rechnung erfasst|MIRO'],
    ['unblock', 'Payment block removed|Unblock invoice|Zahlsperre aufgehoben|Zahlungssperre entfernt|Rechnung entsperrt|MRBR'],
    ['paid', 'Pay Invoice|Invoice Paid|Payment|Payment run|Invoice cleared|Rechnung bezahlt|Zahlung|Zahlungsausgang|Rechnung ausgeglichen|Zahllauf|F110'],
    ['change', 'Change PO Quantity|Price changed|Update price|PO cancelled|Delete PO item|Reverse goods receipt|Return goods|Cancel invoice|Credit memo|Block purchase order|Bestellung geändert|Preisänderung|Menge geändert|Bestellung storniert|Position gelöscht|Wareneingang storniert|Retoure|Rechnung storniert|Gutschrift|Zahlungsbedingung geändert|ME22N'],
    [null, 'Create Purchase Requisition|Approve requisition|Banf angelegt|Bestellanforderung freigegeben|Send PO to vendor|Bestellung gedruckt|Order confirmation received|Lieferung avisiert|Approve invoice|Rechnung geprüft|Rechnung sachlich freigegeben|Set payment block|Zahlsperre gesetzt|Request payment|Invoice due|Mahnung|Change approval for order'],
  ]
  test.each(WORDS.flatMap(([role, names]) => names.split('|').map((name): [string, Expected] => [name, role])))('%s: %s', (name, expected) => {
    const s = understand(name)
    expect(s.changes ? 'change' : s.role).toBe(expected)
  })

  test('an invoice that comes in is booked, unless the log has a step for that', () => {
    const roles = (...names: string[]) => settle(names.map(understand)).map((s) => s.role)
    expect(roles('Invoice received')).toEqual(['booked'])
    expect(roles('Invoice received', 'Invoice posted')).toEqual(['bill', 'booked'])
    expect(roles('Invoice dated by supplier', 'Invoice received', 'Invoice posted')).toEqual(['bill', null, 'booked'])
    expect(roles('Create Invoice', 'Post Invoice')).toEqual(['bill', 'booked'])
    expect(roles('Create Invoice')).toEqual(['booked'])
    expect(roles('Leistung erfasst')).toEqual(['goods'])
    expect(roles('Leistung erfasst', 'Wareneingang')).toEqual(['service', 'goods'])
  })
})

describe('SAP codes', () => {
  test('VGABE and BEWTP, as code, short text or in words', () => {
    const all = (texts: string[]) => texts.map((t) => postingOf(t, texts))
    expect(all(['1', '2', '3', '4', '6', '9', 'P', 'A'])).toEqual(['goods', 'invoice', 'subsequent', 'down', 'other', 'service', 'other', 'other'])
    expect(all(['E', 'Q', 'N', 'D', 'F', 'K'])).toEqual(['goods', 'invoice', 'subsequent', 'service', 'other', 'other'])
    expect(all(['1 Wareneingang', '2 Rechnungseingang'])).toEqual(['goods', 'invoice'])
    expect(all(['WE', 'RE-L', 'NB-L', 'BzWE', 'LErf'])).toEqual(['goods', 'invoice', 'subsequent', 'other', 'service'])
    expect(all(['Goods Receipt', 'Invoice Receipt', 'Down Payment', 'Wareneingang', 'Rechnungseingang', 'Anzahlung', 'Nachträgliche Belastung'])).toEqual([
      'goods', 'invoice', 'down', 'goods', 'invoice', 'down', 'subsequent',
    ])
    expect(postingOf('Bestellung', ['Bestellung'])).toBeUndefined()
  })

  test('debit and credit', () => {
    expect(['S', 'H', 'Soll', 'Haben', 'D', 'C', 'x'].map(signOf)).toEqual([1, -1, 1, -1, 1, -1, 0])
  })

  test('matching rules', () => {
    const names: [string, string][] = [
      ['3-way match, invoice before GR', '3-way, invoice before GR'],
      ['3-way match, invoice after GR', '3-way, invoice after GR'],
      ['3-way, invoice after GR', '3-way, invoice after GR'],
      ['2-way match', '2-way'],
      ['Consignment', 'Consignment'],
      ['3-Wege-Abgleich, Rechnung vor Wareneingang', '3-way, invoice before GR'],
      ['Dreiwegeabgleich', '3-way'],
      ['Three-way', '3-way'],
      ['zweistufig', '2-way'],
      ['Konsignation', 'Consignment'],
      ['Standard', ''],
    ]
    for (const [text, flow] of names) expect(flowName(text), text).toBe(flow)
  })
})
