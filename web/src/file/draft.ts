// Here the rows of all dropped files meet: what happened, to which order item, when and by whom,
// and what is known about the items besides. assemble.ts then puts it in order.

import type { Step } from './steps.ts'
import { grown, type Column } from './table.ts'

/** This is the time of something the file knows without its day, e.g. who approved an order. */
export const UNDATED = -Infinity

/** The same number with and without leading zeros is the same order. */
export const bare = (id: string) => id.replace(/^0+(?=\d)/, '')

/** Numbers texts that come from different columns and files. Number 0 is the empty text. */
export class Names {
  texts = ['']
  private ids = new Map<string, number>([['', 0]])
  constructor(private key: (text: string) => string = (text) => text) {}

  /** Returns 0 when the text is new. */
  find(text: string): number {
    return this.ids.get(this.key(text)) ?? 0
  }

  id(text: string): number {
    const key = this.key(text)
    let id = this.ids.get(key)
    if (id === undefined) {
      id = this.texts.push(text) - 1
      this.ids.set(key, id)
    }
    return id
  }

  /** Returns the number of each different text of a column, new ones included. */
  all(column: Column): Uint32Array {
    return Uint32Array.from({ length: column.size }, (_, k) => this.id(column.text(k)))
  }

  /** Returns the same, but 0 for texts that are new. */
  known(column: Column): Uint32Array {
    return Uint32Array.from({ length: column.size }, (_, k) => this.find(column.text(k)))
  }
}

/** A fact is one property of the items, e.g. the vendor. */
class Fact {
  names = new Names()
  of = new Uint32Array(1024)

  /** The first value an item has counts. */
  set(item: number, id: number): void {
    if (item >= this.of.length) this.of = grown(this.of, Math.max(item + 1, this.of.length * 2))
    this.of[item] ||= id
  }
}

/** Numbers who did a step: 0 is unknown, 1 a job or an interface, and from 2 on it is a person. */
export type Who = number

export class Draft {
  steps: Step[] = []

  events = 0
  item = new Uint32Array(4096)
  step = new Uint8Array(4096)
  time = new Float64Array(4096)
  who = new Uint32Array(4096)

  n = 0
  orders = new Names(bare)
  numbers = new Names(bare)
  /** Each item has an order and an item number, as numbers in the two lists above. */
  order = new Uint32Array(1024)
  no = new Uint32Array(1024)
  private pairs = new Map<number, number>()

  people = new Names((name) => name.toLowerCase())
  facts = { vendor: new Fact(), area: new Fact(), type: new Fact(), flow: new Fact() }
  /** Each item has a value, where the files have one. */
  value: number[] = []
  /** This is the day each item was ordered. */
  ordered: number[] = []
  /** Some step or column can tell that an item was changed. */
  showsChanges = false
  /** Some column says whether an item needs a goods receipt. */
  showsRule = false
  /** The orders are in several currencies. */
  mixed = false
  /** These steps have to wait until all files are read. */
  later: (() => void)[] = []

  /** `width` has to be more than the number of different item numbers in all files. */
  constructor(private width: number) {}

  /** Returns the item with this order and item number, or -1 when there is none and `create` is not set. */
  itemOf(order: number, no: number, create = true): number {
    const key = order * this.width + no
    const known = this.pairs.get(key)
    if (known !== undefined) return known
    if (!create || !order) return -1
    const i = this.n++
    if (i === this.order.length) [this.order, this.no] = [grown(this.order, i * 2), grown(this.no, i * 2)]
    this.order[i] = order
    this.no[i] = no
    this.pairs.set(key, i)
    return i
  }

  /** Returns the number of a step. A file with more than 255 different ones gets the rest as one. */
  stepId(step: Step): number {
    const k = this.steps.findIndex((s) => s.name === step.name)
    if (k >= 0) return k
    if (this.steps.length < 255) return this.steps.push(step) - 1
    if (this.steps.length === 255) this.steps.push({ name: '…', stage: 'order', changes: false, role: null })
    return 255
  }

  add(item: number, step: number, time: number, who: Who): void {
    const e = this.events++
    if (e === this.item.length) {
      this.item = grown(this.item, e * 2)
      this.step = grown(this.step, e * 2)
      this.time = grown(this.time, e * 2)
      this.who = grown(this.who, e * 2)
    }
    this.item[e] = item
    this.step[e] = step
    this.time[e] = time
    this.who[e] = who
  }
}
