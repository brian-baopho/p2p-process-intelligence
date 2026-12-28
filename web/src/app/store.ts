// What the app knows and shows, in one place. Components read it with `useApp` and call its
// methods; nothing else keeps state that matters to more than one component.

import { createContext, useContext, useSyncExternalStore } from 'react'
import { askPlan, askText, modelThere, Unanswered, type ToRead, type Trouble } from '../ai/client.ts'
import { MAX_OWN, type Earlier, type Reply, type Style } from '../ai/prompt.ts'
import type { Own } from '../ai/settle.ts'
import type { Written } from '../ai/write.ts'
import { context } from '../answer/kit.ts'
import { lookedAt } from '../answer/lens.ts'
import type { Answer, Ctx, Plan, Tap } from '../answer/types.ts'
import type { Theme } from '../crowd/palette.ts'
import type { CompanyFacts, Items, Sketch } from '../data/items.ts'
import type { Part, Query } from '../engine/query.ts'
import type { Fix } from '../engine/whatif.ts'
import type { Answers, Built, Note, Opened } from '../file/contract.ts'
import type { Before, Understood } from '../question/understand.ts'
import { narrow } from '../engine/narrow.ts'
import { needs, type Filter } from '../engine/select.ts'
import { line, type Layout } from '../story/opening.ts'
import { chapterOf, isScene, NEEDS, SCENES, VIEW, type PageId, type SceneId, type ViewState } from '../story/pages.ts'
import type { Lang } from '../text/format.ts'
import { plain } from '../text/rich.ts'
import { linkTo, read, type Target } from './links.ts'
import { Pack } from './load.ts'

/** Everything the first screen can do without; it is loaded right after it. */
export type Later = typeof import('./later.ts')

export interface Data {
  items: Items
  sketch: Sketch
  facts?: CompanyFacts
  /** What the visitor should know about their own file. */
  notes?: Note[]
}

export interface Asked {
  kind: 'asked'
  question: string
  plan: Plan
  /** The app understood every word that matters. */
  sure: boolean
  /** It is the kind of question the app was tested with. Any other answer says how it was read. */
  known: boolean
  /** Words nobody understood. */
  lost: string[]
  lang: Lang
  /** The language model read the question; otherwise the app did. */
  by?: 'model'
}
export type Show = { kind: 'scene'; id: PageId } | Asked

/** What the language model is doing for the answer on the page. */
export interface Thought {
  now: 'reading' | 'writing' | 'done'
  reply: Reply
  /** An explanation of an answer that already stood there goes below it. */
  below?: boolean
  written?: Written
  /** Why its work is not on the page. */
  trouble?: Trouble | 'unread' | 'useless'
}

export type Sheet = { kind: 'number'; text: string; query: Query } | { kind: 'recount'; text: string; fixes: Fix[] } | { kind: 'file'; files?: File[] } | { kind: 'author' } | { kind: 'privacy' }

export interface State {
  lang: Lang
  theme: Theme
  data: Data | null
  have: ReadonlySet<Part>
  later: Later | null
  show: Show
  /** The part of the company everything on the page is about; empty means all of it. */
  lens: Filter
  view: ViewState
  /** The app leads through the story on its own. */
  playing: boolean
  /** The dots walk. Off after "pause" and for visitors who prefer less motion. */
  moving: boolean
  sheet: Sheet | null
  /** The language model. none: there is none behind this copy. ask: the visitor has not decided yet. */
  ai: 'none' | 'ask' | 'on' | 'off'
  /** Waits for the visitor's yes: nothing has left the device yet. */
  pending: { question: string; writes?: boolean; explain?: boolean } | null
  thought: Thought | null
  /** The item being followed, or -1. */
  marked: number
  /** The part of a long answer whose picture is on stage. */
  part: number
  failed: boolean
}

/** What a question can lean on: the answer that was on the page when it was asked. */
interface Context {
  before?: Before
  /** The same in words, for the language model. */
  earlier?: Earlier
}
/** A page in the browser history. A question such as "and there?" keeps its meaning on the way back. */
interface Page {
  show: Show
  lens: Filter
  view: ViewState
  from: Context
  thought: Thought | null
}

const PARTS: Part[] = ['paths', 'times', 'values', 'steps']
/** What stands on the page: one or more answers, or nothing while data is on its way. */
export interface Told {
  id: string
  /** The data and the language it was told in; a question in German gets a German answer. */
  c: Ctx
  question?: string
  reading?: string
  parts: Answer[]
  layout: Layout
}

export class Store {
  state: State
  private listeners = new Set<() => void>()
  private pack = new Pack()
  /** The public data, to come back to after a visitor's own file. */
  private company: Data | null = null
  /** The visitor's own file stays open, so that a column can still be changed. */
  file: { opened: Opened; answers: Answers; built: Built } | null = null
  /** What the question on the page could lean on, and what the next one can. */
  private from: Context = {}
  private here: Context = {}
  /** Ends what the language model is working on. */
  private thinking?: AbortController
  /** What the language model made of earlier questions, in case one is asked again. */
  private thoughts = new Map<string, { show: Asked; thought: Thought }>()
  /** Pages of this visit. The name of the visit keeps them apart from those before a reload. */
  private pages = new Map<string, Page>()
  private readonly visitId = Math.random().toString(36).slice(2)
  private contexts = new Map<string, Ctx>()
  private cache = new Map<string, { told: Told | null; here: Context }>()
  private waking?: Promise<Later>
  /** A question asked before the app could answer. */
  private early?: () => void
  /** What was typed into a page that React replaces instead of taking it over. */
  typed?: string

  constructor(first: Pick<State, 'lang'> & Partial<State>) {
    this.state = { theme: 'light', data: null, have: new Set(), later: null, show: { kind: 'scene', id: 'line' }, lens: [], view: VIEW, playing: false, moving: true, sheet: null, ai: 'none', pending: null, thought: null, marked: -1, part: 0, failed: false, ...first }
  }

  subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => this.listeners.delete(f)
  }
  get = () => this.state
  set(change: Partial<State>) {
    this.state = { ...this.state, ...change }
    for (const f of this.listeners) f()
  }

  // ---- Data

  /** Loads the public data; a link that asks a question is answered as soon as it can be. */
  async start(target?: Target) {
    try {
      // Only the opening can do without the rest of the app.
      if (target) void this.wake()
      const { items, sketch, facts } = await this.pack.open()
      this.company = { items, sketch, facts }
      this.set({ data: this.company, failed: false })
      if (target) this.follow(target)
      await this.wake()
      await this.need(['paths', 'times'])
      this.answerEarly()
      await this.need(['values', 'steps'])
    } catch {
      if (!this.state.data || !this.state.later) this.set({ failed: true })
    }
  }

  /** Loads the rest of the app, once. */
  wake(): Promise<Later> {
    this.waking ??= import('./later.ts').then((later) => (this.set({ later }), later))
    this.waking.catch(() => (this.waking = undefined))
    return this.waking
  }

  private answerEarly() {
    this.early?.()
    this.early = undefined
  }

  async need(parts: Iterable<Part>) {
    const { data } = this.state
    // A visitor's file is complete from the start.
    if (data && data !== this.company) return
    await Promise.all(
      [...parts].map(async (p) => {
        if (this.state.have.has(p)) return
        await this.pack.part(p)
        if (!this.state.have.has(p)) this.set({ have: new Set([...this.state.have, p]) })
      }),
    )
  }

  /** Shows a visitor's own data instead of the public one, or the public data again. */
  use(data: Data | null) {
    if (!data) {
      this.file?.opened.close()
      this.file = null
    }
    this.cache.clear()
    this.contexts.clear()
    this.thoughts.clear()
    this.pages.clear()
    this.from = this.here = {}
    const next = data ?? this.company
    const have = new Set(PARTS.filter((p) => (p === 'values' ? next?.items.value : next?.items[p])))
    this.set({ data: next, have, lens: [], view: VIEW, sheet: null, playing: false })
    this.go('line', 'replace')
  }

  /** The visitor's own file, read and understood: from now on everything is about it. */
  useFile(file: NonNullable<Store['file']>, sketch: Sketch) {
    if (this.file && this.file.opened !== file.opened) this.file.opened.close()
    this.file = file
    this.use({ items: file.built.items, sketch, notes: file.built.notes })
  }

  /** The data as the page tells it: only the part a visitor looks at. */
  ctx(lang: Lang = this.state.lang, lens: Filter = this.state.lens): Ctx | null {
    const { data, have } = this.state
    if (!data) return null
    // Until everything the filter looks at has arrived, there is nothing to narrow down.
    if (data === this.company && ![...needs(lens)].every((p) => have.has(p))) lens = []
    // What arrives later belongs to the part as well.
    const key = lens.length ? `${JSON.stringify(lens)} ${have.size} ` : ''
    const old = this.contexts.get(key + lang)
    if (old) return old
    let c: Ctx
    if (!lens.length) c = context(data.items, data.sketch, data.facts, lang)
    else {
      const twin = this.contexts.get(key + (lang === 'de' ? 'en' : 'de'))
      if (twin) c = { ...context(twin.items, twin.sketch, undefined, lang), lens, index: twin.index }
      else {
        const part = narrow(data.items, data.sketch, lens)
        c = { ...context(part.items, part.sketch, undefined, lang), lens, index: part.index }
      }
    }
    // Every part is a copy of its items, so only the last few are kept.
    if (this.contexts.size > 12) this.contexts.clear()
    this.contexts.set(key + lang, c)
    return c
  }
  /** The whole data, whatever part is on the page. */
  whole = (lang: Lang = this.state.lang) => this.ctx(lang, [])

  // ---- What is on the page

  ready(show: Show = this.state.show): boolean {
    const { data, have, later, lens } = this.state
    if (!data) return false
    if (data === this.company && ![...needs(lens)].every((p) => have.has(p))) return false
    if (show.kind === 'scene' && show.id === 'line') return true
    if (!later || (show.kind === 'asked' && !show.plan.steps.length)) return false
    if (data !== this.company) return true
    return [...(show.kind === 'scene' ? NEEDS[show.id] : later.needsOf(show.plan))].every((p) => have.has(p))
  }

  /** Scenes this data can tell; the public data can tell them all. */
  scenes(): SceneId[] {
    const c = this.ctx()
    if (!c || c.facts) return [...SCENES]
    return SCENES.filter((id) => !this.ready({ kind: 'scene', id }) || this.told({ kind: 'scene', id }))
  }
  /** The views of a chapter that have something to show for this data. */
  views(ids: PageId[]): PageId[] {
    if (!this.state.data || this.state.data === this.company) return ids
    return ids.filter((id) => this.told({ kind: 'scene', id }))
  }

  /** The page before or after: the story goes from scene to scene, the views of a chapter follow each other. */
  beside(id: PageId, by: number): PageId | undefined {
    const scenes = this.scenes()
    if (isScene(id)) return scenes[scenes.indexOf(id) + by]
    const { scene, pages } = chapterOf(id)
    const order = this.views(pages)
    const next = order[order.indexOf(id) + by]
    return next ?? (by > 0 && isScene(scene) ? scenes[scenes.indexOf(scene) + 1] : undefined)
  }

  told(show: Show = this.state.show): Told | null {
    if (!this.ready(show) || (show === this.state.show && this.state.thought?.now === 'reading')) return null
    const { lang, have, later, lens, view } = this.state
    // A scene keeps its picture while more data arrives; an answer may use what came in.
    const key = JSON.stringify(show.kind === 'scene' ? [show, lang, lens, isScene(show.id) || view] : [show, lang, lens, have.has('steps'), have.has('values')])
    const shown = show === this.state.show
    const old = this.cache.get(key)
    if (old) {
      if (shown) this.here = old.here
      return old.told
    }
    let out: Told | null
    let here: Context = {}
    if (show.kind === 'scene') {
      const c = this.ctx()!
      const s = show.id === 'line' ? line(c) : later!.scene(show.id, c, view)
      out = s && { id: `${show.id}:${lang}`, c, question: s.question, parts: [s], layout: s.layout }
      if (s?.reads && s.question) here = { before: { plan: { steps: s.reads.steps }, winner: s.reads.winner }, earlier: { question: s.question, reading: plain(s.headline).slice(0, 300) } }
    } else {
      const c = this.ctx(show.lang)!
      const t = later!.tell(c, show.question, show.plan)
      here = { before: later!.leanOn(show.plan, t.winner, this.from.before), earlier: { question: show.question, reading: t.reading ?? plain(t.parts[0].headline).slice(0, 300) } }
      // What was just asked is not worth asking again, not even in other words.
      const last = t.parts[t.parts.length - 1]
      const next = later!.leadOn(last.next, show.question, show.plan, this.whole(show.lang)!.items, show.lang, this.state.data === this.company)
      t.parts[t.parts.length - 1] = { ...last, next }
      out = { id: key, c, question: show.question, reading: t.reading ?? (show.known ? undefined : later!.readingOf(show.plan, show.lang) || undefined), parts: t.parts, layout: 'split' }
    }
    if (this.cache.size > 60) this.cache.clear()
    this.cache.set(key, { told: out, here })
    if (shown) this.here = here
    return out
  }

  // ---- Moving around

  private display(show: Show, how: 'push' | 'replace' | 'silent' = 'push', thought: Thought | null = null, from: Context = {}) {
    this.thinking?.abort()
    this.from = from
    // Until the answer has been worked out, its plan is all there is to lean on.
    this.here = show.kind === 'asked' && show.plan.steps.length && this.state.later ? { before: this.state.later.leanOn(show.plan, undefined, from.before) } : {}
    this.set({ show, thought, pending: null, marked: -1, part: 0, sheet: null })
    void this.need(show.kind === 'scene' ? NEEDS[show.id] : (this.state.later?.needsOf(show.plan) ?? [])).catch(() => {})
    this.record(how, thought, from)
  }
  /** Puts the page into the browser history, with the part of the company and what is set on the view. */
  private record(how: 'push' | 'replace' | 'silent', thought: Thought | null = this.state.thought, from: Context = this.from) {
    if (typeof history === 'undefined' || how === 'silent') return
    const { show, lens, view } = this.state
    const url = `${location.pathname}${location.search}${linkTo(show, lens, view)}`
    const at = `${this.visitId}-${this.pages.size}`
    this.pages.set(at, { show, lens, view, from, thought: thought?.now === 'done' ? thought : null })
    if (how === 'push') history.pushState({ at }, '', url)
    else history.replaceState({ at }, '', url)
  }

  /** Looks at a part of the company; everything on the page is counted again for it. */
  look(lens: Filter) {
    if (JSON.stringify(lens) === JSON.stringify(this.state.lens)) return
    this.set({ lens, marked: -1, playing: false })
    void this.need(needs(lens)).catch(() => {})
    this.record('push')
  }
  /** Changes what is set on a view. */
  turn(change: Partial<ViewState>) {
    this.set({ view: { ...this.state.view, ...change }, marked: -1, playing: false })
    this.record('replace')
  }
  /** Follows a tap on something in a picture or a table. */
  tap({ look, page, view }: Tap) {
    // On the way to another page a part of the company is never given up, only on the page itself.
    const { lens } = this.state
    const next = !look ? lens : page && look.every((c) => lens.some((x) => JSON.stringify(x) === JSON.stringify(c))) ? lens : lookedAt(lens, look)
    if (!page) {
      if (!view) return this.look(next)
      // Such as the profile of a vendor: the way back leads to the list.
      this.set({ view: { ...this.state.view, ...view }, lens: next, marked: -1, playing: false })
      void this.need(needs(next)).catch(() => {})
      this.record('push')
      return scrollTo({ top: 0, behavior: 'instant' })
    }
    this.set({ lens: next, view: { ...this.state.view, ...view } })
    void this.need(needs(next)).catch(() => {})
    this.go(page)
  }
  /** The page of this visit that the browser stands on. */
  private page = () => (typeof history === 'undefined' ? undefined : this.pages.get(history.state?.at))

  /** Shows a scene. While the story plays, it does not fill the browser history. */
  /** The scene a visitor left for a question, to come back to. */
  left: PageId = 'line'

  go(id: PageId, how: 'push' | 'replace' = 'push') {
    this.left = id
    this.display({ kind: 'scene', id }, how)
  }

  /**
   * `plan` comes with old links; `offered` questions are the app's own suggestions, so it knows them.
   * Only a question a visitor typed or pressed may ever leave the device.
   */
  ask(question: string, o: { how?: 'push' | 'replace' | 'silent'; plan?: Plan; typed?: boolean; offered?: boolean } = {}) {
    const text = question.trim()
    if (!text) return
    this.set({ playing: false })
    const { later } = this.state
    const c = this.ctx()
    const typed = o.typed ?? (o.how ?? 'push') === 'push'
    // The months come with the times: read without them, "in March" would mean nothing.
    if (!c || !later || (this.state.data === this.company && !this.state.have.has('times'))) {
      // Too early: the question stands on the page until everything it needs has arrived.
      this.early = () => this.ask(text, { ...o, how: o.how === 'silent' ? 'silent' : 'replace', typed })
      this.display({ kind: 'asked', question: text, plan: { steps: [] }, sure: true, known: true, lost: [], lang: this.state.lang }, o.how)
      return void this.wake()
    }
    const lang = later.languageOf(later.normal(text)) ?? this.state.lang
    // What the page says now is what "and there?" points at. A link starts from scratch.
    this.told()
    const from = o.how === 'silent' ? {} : this.here
    const old = this.thoughts.get(asked(lang, text, from))
    if (old && !o.plan) return this.display(old.show, o.how, old.thought, from)
    // Names are looked up in the whole company, whatever part of it is on the page.
    const all = this.whole()!.items
    const u: Understood = o.plan ? { plan: o.plan, sure: true, lost: [] } : this.hear(text, all, from)
    const known = !!o.plan || (u.sure && (!!o.offered || !!u.exact || this.knows(text, u.plan, all, from)))
    const lens = o.how === 'silent' ? this.state.lens : later.lensFor(u.plan, this.state.lens, all)
    if (lens !== this.state.lens) this.set({ lens })
    const show: Asked = { kind: 'asked', question: text, plan: u.plan, sure: u.sure, known, lost: u.lost, lang }
    if (known || !typed || !this.canThink()) return this.display(show, o.how, null, from)
    if (this.state.ai === 'ask') return this.set({ pending: { question: text, writes: u.plan.steps.some((s) => s.kind === 'write') } })
    this.think(show, u, from, o.how === 'replace' ? 'replace' : undefined)
  }

  private hear = (question: string, items: Items, { before } = this.here) => this.state.later!.understand(question, items, before, items === this.company?.items)
  private knows = (question: string, plan: Plan, items: Items, { before } = this.here) => this.state.later!.isKnown(question, plan, items, !!before, items === this.company?.items)

  /** What Enter would do with a question that is still being typed. */
  peek(question: string): { alone: boolean; answer?: Answer } | null {
    const c = this.ctx()
    const { later, have } = this.state
    if (!c || !later || question.trim().length < 6 || (this.state.data === this.company && !have.has('times'))) return null
    const all = this.whole()!.items
    const u = this.hear(question, all)
    if (!u.sure || (this.canThink() && !u.exact && !this.knows(question, u.plan, all))) return { alone: false }
    if (![...later.needsOf(u.plan)].every((p) => have.has(p))) return { alone: true }
    return { alone: true, answer: later.tell(this.ctx(later.languageOf(later.normal(question)), later.lensFor(u.plan, this.state.lens, all))!, question, u.plan).parts[0] }
  }

  // ---- The language model

  /** Never for a visitor's own file, and never after "keep it here". */
  canThink(): boolean {
    return this.state.data === this.company && (this.state.ai === 'on' || this.state.ai === 'ask')
  }
  /** Even after "keep it here" the visitor can send a single question by hand. */
  canAskModel(): boolean {
    const { ai, data, show, thought } = this.state
    return ai !== 'none' && data === this.company && show.kind === 'asked' && !show.by && !thought
  }
  setAi(ai: 'on' | 'off') {
    this.set({ ai })
    keep('p2p-ai', ai)
  }
  /** The answer to "may this question be sent?" */
  decide(yes: boolean) {
    const { pending } = this.state
    this.setAi(yes ? 'on' : 'off')
    this.set({ pending: null })
    if (pending?.explain) yes && this.explain()
    else if (pending) this.ask(pending.question)
  }
  /** The model takes too long: the app's own reading has to do. */
  giveUp() {
    const { show, thought } = this.state
    if (show.kind !== 'asked' || thought?.now !== 'reading') return
    this.thinking?.abort()
    this.set({ thought: null })
    void this.need(this.state.later!.needsOf(show.plan))
  }
  /** The visitor wants the model for the question on the page, whatever the switch says. */
  askModel() {
    const { show, later } = this.state
    const c = this.ctx()
    if (show.kind === 'asked' && c && later && this.state.ai !== 'none') this.think(show, this.hear(show.question, this.whole()!.items, this.from), this.from, 'replace')
  }
  /** Puts the answer on the page into simple words. */
  explain() {
    const { show, ai } = this.state
    if (show.kind !== 'asked') return
    if (ai === 'ask') return this.set({ pending: { question: show.question, writes: true, explain: true } })
    this.thinking?.abort()
    void this.write(show, { now: 'writing', reply: 'explain', below: true }, 'simple')
  }

  /** Lets the model read the question. The app checks what comes back and does the counting. */
  private think(show: Asked, own: Understood, from: Context, how?: 'replace') {
    // An order for a text is clear enough: the facts for it are at hand, only the wording is missing.
    if (show.plan.steps.some((s) => s.kind === 'write')) {
      this.display(show, how, { now: 'writing', reply: 'text' }, from)
      return void this.write(show, { now: 'writing', reply: 'text' })
    }
    const what: ToRead = { question: show.question, lang: show.lang, before: from.earlier, heard: [], own: this.ownAnswer(show) }
    // Without an answer to check, the words the app recognised are the next best help.
    if (!what.own) what.heard = this.state.later!.heardAs(own.heard)
    this.display(show, how, { now: 'reading', reply: 'numbers' }, from)
    void this.readQuestion(show, what, { ...own, shown: !!what.own })
  }

  /** What the app would say by itself, for the model to check. */
  private ownAnswer(show: Asked): string | undefined {
    if (!show.sure || !this.ready(show)) return undefined
    const { parts } = this.state.later!.tell(this.ctx(show.lang)!, show.question, show.plan)
    return parts.map((a) => plain(a.headline)).join(' ').slice(0, MAX_OWN)
  }

  private done(show: Asked, thought: Thought) {
    // A model that was busy may have time later, so that is not worth remembering.
    if (thought.trouble !== 'away' && thought.trouble !== 'limit') {
      this.thoughts.set(asked(show.lang, show.question, this.from), { show, thought })
      const page = this.page()
      if (page?.show.kind === 'asked' && page.show.question === show.question) Object.assign(page, { show, thought })
    }
    this.set({ show, thought })
  }

  private async readQuestion(show: Asked, what: ToRead, own: Own) {
    const stop = (this.thinking = new AbortController())
    const failed = (trouble: Thought['trouble']) => this.done(show, { now: 'done', reply: 'numbers', trouble })
    const later = this.state.later!
    let raw: unknown
    try {
      raw = await askPlan(what, stop.signal)
    } catch (e) {
      if (!stop.signal.aborted) failed(e instanceof Unanswered ? e.why : 'away')
      return
    }
    if (stop.signal.aborted) return
    const found = later.readPlan(raw, this.company!.items, show.question, own)
    if (!found) return failed('unread')
    const all = !found.open.length
    const next: Asked = { ...show, plan: found.plan, sure: all, known: all, lost: found.open, by: 'model' }
    if (found.reply !== 'numbers') return this.write(next, { now: 'writing', reply: found.reply })
    this.done(next, { now: 'done', reply: 'numbers' })
    await this.need(later.needsOf(next.plan))
  }

  /** Lets the model put counted facts into words, and shows only sentences that pass the check. */
  private async write(show: Asked, thought: Thought, style: Style = thought.reply) {
    const stop = (this.thinking = new AbortController())
    const { reply } = thought
    const { lang } = show
    const { needsOf, factsOf, readText } = this.state.later!
    this.set({ show, thought, part: 0 })
    try {
      await this.need(needsOf(show.plan))
      if (stop.signal.aborted) return
      const facts = factsOf(this.told(show)!.parts, lang)
      const once = async () => {
        const all = await askText(show.question, lang, facts.lines, style, stop.signal, (raw) => {
          const written = readText(raw, facts, show.question, { ended: false, reply, lang })
          if (!written.useless) this.set({ thought: { ...thought, written } })
        })
        return readText(all, facts, show.question, { ended: true, reply, lang })
      }
      let written = await once()
      // A second try costs little and mostly works.
      if (written.useless) written = await once()
      this.done(show, written.useless ? { ...thought, now: 'done', trouble: 'useless' } : { ...thought, now: 'done', written })
    } catch (e) {
      if (!stop.signal.aborted) this.done(show, { ...thought, now: 'done', trouble: e instanceof Unanswered ? e.why : 'away' })
    }
  }

  follow(target: Target, how: 'replace' | 'silent' = 'silent') {
    const lens = target.lens ?? []
    this.set({ lens, view: { ...VIEW, ...target.view } })
    void this.need(needs(lens)).catch(() => {})
    if ('scene' in target) {
      this.display({ kind: 'scene', id: target.scene }, how)
      if (target.file) this.set({ sheet: { kind: 'file' } })
    } else this.ask(target.question, { how })
  }

  /** The address bar changed: back, forward or an old link. */
  visit() {
    this.set({ playing: false })
    const page = this.page()
    if (page) {
      this.set({ lens: page.lens, view: page.view })
      this.display(page.show, 'silent', page.thought, page.from)
    }
    else this.follow(read(location.hash))
  }

  open(sheet: Sheet) {
    const { lens } = this.state
    // A number belongs to the part of the company it was counted for.
    if (sheet.kind === 'number' && lens.length && !sheet.query.within) sheet = { ...sheet, query: { ...sheet.query, within: lens } }
    this.set({ sheet, playing: false })
    void this.wake().catch(() => {})
  }

  /** The choice wins over an old ?lang= in the address, so that goes. */
  setLang(lang: Lang) {
    const { show, thought } = this.state
    // What the model wrote is in the other language; the counted answer is there in both.
    this.thinking?.abort()
    this.set({ lang, show: show.kind === 'asked' ? { ...show, lang, plan: { ...show.plan, ...(show.by ? { reading: undefined } : {}) } } : show, thought: null, pending: null })
    keep('p2p-lang', lang)
    const url = new URL(location.href)
    url.searchParams.delete('lang')
    history.replaceState(history.state, '', url)
    const page = this.page()
    if (page) Object.assign(page, { show: this.state.show, thought: null })
    // It had not finished reading, so it reads again.
    if (thought?.now === 'reading') this.askModel()
  }

  setTheme(theme: Theme) {
    this.set({ theme })
    keep('p2p-theme', theme)
  }
}

/** The same words after another answer are another question. */
const asked = (lang: Lang, text: string, { before }: Context) => `${lang}|${text}|${before ? JSON.stringify([before.plan.steps, before.winner]) : ''}`

/** Whether there is a language model, and what the visitor said about it last time. */
export function modelState(): State['ai'] {
  if (!modelThere()) return 'none'
  try {
    const said = localStorage.getItem('p2p-ai')
    return said === 'on' || said === 'off' ? said : 'ask'
  } catch {
    return 'ask'
  }
}

/** Private windows may refuse to store anything; the choice then lasts until the tab closes. */
function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Nothing to do.
  }
}

export const StoreContext = createContext<Store | null>(null)
export function useStore(): Store {
  const s = useContext(StoreContext)
  if (!s) throw new Error('No store')
  return s
}
export function useApp(): State {
  const s = useStore()
  return useSyncExternalStore(s.subscribe, s.get, s.get)
}
