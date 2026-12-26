// What the "your own file" part promises to the rest of the app. A visitor drops one or more
// files; the app finds out what they are, asks only what it cannot decide, and turns them into
// the same `Items` the public data uses. Everything happens in a worker on the visitor's
// computer: no request leaves the page.

import type { Check, Items } from '../data/items.ts'

/** log: one row per event. items: one row per order item. history: SAP order history (EKBE). */
export type FileKind = 'log' | 'items' | 'history'

/** The meanings a column can have. Which ones matter depends on the kind of file. */
export const FIELDS = [
  // who and what
  'order', // purchase order number (EBELN), or the case id of a log when it has only one id column
  'item', // item number inside the order (EBELP)
  'vendor',
  'area', // spend area, material group, purchasing group
  'flow', // matching rule or item category
  'type', // item type, document type
  'value',
  // one row per event
  'activity',
  'time',
  'user',
  // one row per item
  'ordered', // day the item was ordered
  'goods', // first goods receipt
  'bill', // date on the vendor's invoice
  'booked', // day the invoice was entered
  'paid', // clearing date
  'changes', // number of changes, a yes/no, or the date of the last change
  'orderedBy',
  'approvedBy', // who approved the order: without it duties rule 2 cannot be checked
  'receivedBy',
  'bookedBy',
  'paidBy',
  // SAP order history
  'category', // VGABE or BEWTP: goods receipt, invoice, ...
  'movement', // BWART: 101 receipt, 102 reversal, 122 return ...
  'sign', // SHKZG: S debit, H credit
  'posted', // BUDAT
  'document', // BLDAT, the date on the paper
  'entered', // CPUDT
] as const
export type Field = (typeof FIELDS)[number]

export interface ColumnInfo {
  name: string
  /** Up to three different values as they stand in the file. */
  samples: string[]
}

/** Column number per field; a missing field has no entry. */
export type ColumnMap = Partial<Record<Field, number>>

export interface Question {
  /** What is unclear: the meaning of a field, the kind of file, or whether 03/04 is March or April. */
  about: Field | 'kind' | 'dateOrder'
  /**
   * Best guess first. For fields the value is a column number, or '' for "not in this file". For
   * dateOrder it is 'dmy' or 'mdy', and the label is the first sample read that way (2018-04-03).
   */
  options: { value: string; label: string; samples: string[] }[]
}

export interface Inspection {
  name: string
  kind: FileKind
  rows: number
  columns: ColumnInfo[]
  map: ColumnMap
  /** Empty when nothing needs asking. Never more than three. */
  questions: Question[]
}

/** What the visitor chose, by `Question.about`. A new `map` overrides the guess completely. */
export interface Answers {
  chosen?: Record<string, string>
  kind?: FileKind
  map?: ColumnMap
  dateOrder?: 'dmy' | 'mdy'
}

/** Something the visitor should know, as a key the UI translates, with its numbers. */
export interface Note {
  code:
    | 'noOrderDate' // no order date: early invoices cannot be seen; with n, only n of total items lack it
    | 'noGoods'
    | 'noInvoiceDate' // detail 'booked': the day the invoice was entered stands in for it
    | 'noPayment'
    | 'noUsers' // nobody is named on both sides of a duties rule
    | 'noChanges'
    | 'noVendor'
    | 'noArea'
    | 'badRows' // rows without an id or a readable date were left out: n of total
    | 'oddDates' // items with dates far outside the rest were left out: n of total
    | 'sampled' // only the first n rows were read
    | 'joined' // n tables (files or sheets) were used, out of total
  n?: number
  total?: number
  detail?: string
  /** The checks this makes impossible. One that is still in `Items.checks` can only be done in part. */
  checks?: Check[]
  /** SAP table that holds what is missing (EKKO, CDPOS, BSAK ...). Only set for files from SAP. */
  table?: string
}

export interface Built {
  items: Items
  notes: Note[]
  /** Events or rows read. */
  rows: number
  /** What each milestone was read from, for "how the app understood your file". */
  understood: { field: string; from: string }[]
}

export type FileErrorCode = 'empty' | 'tooLarge' | 'format' | 'noTable' | 'noDates' | 'noItems'
export class FileError extends Error {
  code: FileErrorCode
  detail: string
  constructor(code: FileErrorCode, detail = '') {
    super(detail ? `${code}: ${detail}` : code)
    this.code = code
    this.detail = detail
  }
}

/** One dropped set of files. `build` can be called again with other answers. */
export interface Opened {
  inspection: Inspection
  build(answers?: Answers): Promise<Built>
  close(): void
}

export type OpenFiles = (files: File[], onProgress?: (share: number) => void) => Promise<Opened>
