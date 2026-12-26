// What the app knows and shows, in one place. Components read it with `useApp` and call its
// methods; nothing else keeps state that matters to more than one component.

import { createContext, useContext, useSyncExternalStore } from 'react'
import { context, needsOf, tell } from '../answer/answer.ts'
import type { Answer, Ctx, Plan } from '../answer/types.ts'
import type { Theme } from '../crowd/palette.ts'
import type { CompanyFacts, Items, Sketch } from '../data/items.ts'
import type { Part, Query } from '../engine/query.ts'
import type { Answers, Built, Note, Opened } from '../file/contract.ts'
import { languageOf } from '../question/language.ts'
import { normal } from '../question/normal.ts'
import { understand, type Before } from '../question/understand.ts'
import { scene, SCENES, type SceneId } from '../story/scenes.ts'
import type { Lang } from '../text/format.ts'
import { linkTo, read, type Target } from './links.ts'
import { Pack } from './load.ts'

export interface Data {
  items: Items
  sketch: Sketch
  facts?: CompanyFacts
  /** What the visitor should know about their own file. */
  notes?: Note[]
}

export type Show =
  | { kind: 'scene'; id: SceneId }
  | { kind: 'asked'; question: string; plan: Plan; sure: boolean; lost: string[]; lang: Lang }

export type Sheet = { kind: 'number'; text: string; query: Query } | { kind: 'file'; files?: File[] } | { kind: 'author' } | { kind: 'privacy' }

export interface State {
  lang: Lang
  theme: Theme
  data: Data | null
  have: ReadonlySet<Part>
  show: Show
  /** The app leads through the story on its own. */
  playing: boolean
  /** The dots walk. Off after "pause" and for visitors who prefer less motion. */
  moving: boolean
  sheet: Sheet | null
  /** The item being followed, or -1. */
  marked: number
  /** The part of a long answer whose picture is on stage. */
  part: number
  failed: boolean
}

const PARTS: Part[] = ['paths', 'times', 'values', 'steps']
/** Which data a scene needs before it can be told. */
const NEEDS: Record<SceneId, Part[]> = { line: [], where: [], why: ['paths', 'times'], fix: [], author: [] }

/** What stands on the page: one or more answers, or nothing while data is on its way. */
export interface Told {
  id: string
  /** The data and the language it was told in; a question in German gets a German answer. */
  c: Ctx
  question?: string
  reading?: string
  parts: Answer[]
  layout: 'wide' | 'split'
}

export class Store {
  state: State
  private listeners = new Set<() => void>()
  private pack = new Pack()
  /** The public data, to come back to after a visitor's own file. */
  private company: Data | null = null
  /** The visitor's own file stays open, so that a column can still be changed. */
  file: { opened: Opened; answers: Answers; built: Built } | null = null
  private before?: Before
  private contexts?: { data: Data } & Partial<Record<Lang, Ctx>>
  private cache = new Map<string, Told | null>()

  constructor(first: Pick<State, 'lang'> & Partial<State>) {
    this.state = { theme: 'light', data: null, have: new Set(), show: { kind: 'scene', id: 'line' }, playing: false, moving: true, sheet: null, marked: -1, part: 0, failed: false, ...first }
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
      const { items, sketch, facts } = await this.pack.open()
      this.company = { items, sketch, facts }
      this.set({ data: this.company, failed: false })
      if (target) this.follow(target)
      await this.need(['paths', 'times'])
      await this.need(['values', 'steps'])
    } catch {
      if (!this.state.data) this.set({ failed: true })
    }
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
    this.before = undefined
    const next = data ?? this.company
    const have = new Set(PARTS.filter((p) => (p === 'values' ? next?.items.value : next?.items[p])))
    this.set({ data: next, have, sheet: null, playing: false })
    this.go('line', 'replace')
  }

  /** The visitor's own file, read and understood: from now on everything is about it. */
  useFile(file: NonNullable<Store['file']>, sketch: Sketch) {
    if (this.file && this.file.opened !== file.opened) this.file.opened.close()
    this.file = file
    this.use({ items: file.built.items, sketch, notes: file.built.notes })
  }

  ctx(lang: Lang = this.state.lang): Ctx | null {
    const { data } = this.state
    if (!data) return null
    if (this.contexts?.data !== data) this.contexts = { data }
    return (this.contexts[lang] ??= context(data.items, data.sketch, data.facts, lang))
  }

  // ---- What is on the page

  ready(show: Show = this.state.show): boolean {
    const { data, have } = this.state
    if (!data) return false
    if (data !== this.company) return true
    return [...(show.kind === 'scene' ? NEEDS[show.id] : needsOf(show.plan))].every((p) => have.has(p))
  }

  /** Scenes this data can tell; the public data can tell them all. */
  scenes(): SceneId[] {
    const c = this.ctx()
    if (!c || c.facts) return [...SCENES]
    return SCENES.filter((id) => this.told({ kind: 'scene', id }))
  }

  told(show: Show = this.state.show): Told | null {
    if (!this.ready(show)) return null
    const { lang, have } = this.state
    // A scene keeps its picture while more data arrives; an answer may use what came in.
    const key = JSON.stringify(show.kind === 'scene' ? [show, lang] : [show, lang, have.has('steps'), have.has('values')])
    const old = this.cache.get(key)
    if (old !== undefined) return old
    let out: Told | null
    if (show.kind === 'scene') {
      const c = this.ctx()!
      const s = scene(show.id, c)
      out = s && { id: `${show.id}:${lang}`, c, question: s.question, parts: [s], layout: s.layout }
    } else {
      const c = this.ctx(show.lang)!
      const t = tell(c, show.question, show.plan)
      this.before = { plan: show.plan, winner: t.winner }
      out = { id: key, c, question: show.question, reading: t.reading, parts: t.parts, layout: 'split' }
    }
    if (this.cache.size > 60) this.cache.clear()
    this.cache.set(key, out)
    return out
  }

  // ---- Moving around

  private display(show: Show, how: 'push' | 'replace' | 'silent' = 'push') {
    this.set({ show, marked: -1, part: 0, sheet: null })
    void this.need(show.kind === 'scene' ? NEEDS[show.id] : needsOf(show.plan)).catch(() => {})
    if (typeof history === 'undefined' || how === 'silent') return
    const url = `${location.pathname}${location.search}${linkTo(show)}`
    if (how === 'push') history.pushState(null, '', url)
    else history.replaceState(null, '', url)
  }

  /** Shows a scene. While the story plays, it does not fill the browser history. */
  go(id: SceneId, how: 'push' | 'replace' = 'push') {
    this.before = undefined
    this.display({ kind: 'scene', id }, how)
  }

  ask(question: string, o: { how?: 'push' | 'replace' | 'silent'; plan?: Plan } = {}) {
    const text = question.trim()
    const c = this.ctx()
    if (!text || !c) return
    const u = o.plan ? { plan: o.plan, sure: true, lost: [] } : understand(text, c.items, this.before)
    this.set({ playing: false })
    this.display({ kind: 'asked', question: text, ...u, lang: languageOf(normal(text)) ?? this.state.lang }, o.how)
  }

  /** The headline of an answer while the question is still being typed, if there is no doubt. */
  peek(question: string): Answer | null {
    const c = this.ctx()
    if (!c || question.trim().length < 6) return null
    const u = understand(question, c.items, this.before)
    if (!u.sure || ![...needsOf(u.plan)].every((p) => this.state.have.has(p))) return null
    return tell(this.ctx(languageOf(normal(question)))!, question, u.plan).parts[0] ?? null
  }

  follow(target: Target, how: 'replace' | 'silent' = 'silent') {
    if ('scene' in target) {
      this.display({ kind: 'scene', id: target.scene }, how)
      if (target.file) this.set({ sheet: { kind: 'file' } })
    } else this.ask(target.question, { how, plan: 'plan' in target ? target.plan : undefined })
  }

  /** The address bar changed: back, forward or an old link. */
  visit() {
    this.set({ playing: false })
    this.follow(read(location.hash, this.state.lang))
  }

  open(sheet: Sheet) {
    this.set({ sheet, playing: false })
  }

  /** The choice wins over an old ?lang= in the address, so that goes. */
  setLang(lang: Lang) {
    const { show } = this.state
    this.set({ lang, show: show.kind === 'asked' ? { ...show, lang } : show })
    keep('p2p-lang', lang)
    const url = new URL(location.href)
    url.searchParams.delete('lang')
    history.replaceState(null, '', url)
  }

  setTheme(theme: Theme) {
    this.set({ theme })
    keep('p2p-theme', theme)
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
