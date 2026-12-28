// The pages of the app. Five scenes tell the story; behind each of them stand the views for whoever
// wants to look closer. Only names live here, because the first screen shows them before the rest
// of the app has arrived.

import type { Fix } from '../engine/whatif.ts'
import type { Part } from '../engine/query.ts'
import type { Pair } from '../answer/words.ts'

export const SCENES = ['line', 'where', 'why', 'fix', 'author'] as const
export type SceneId = (typeof SCENES)[number]

export const VIEWS = ['map', 'paths', 'waiting', 'matrix', 'months', 'vendors', 'changes', 'blocks', 'duties', 'calls', 'actions', 'board', 'powerbi'] as const
export type ViewId = (typeof VIEWS)[number]
export type PageId = SceneId | ViewId

/** A scene with everything that looks closer at the same question. */
export const CHAPTERS: { scene: PageId; pages: PageId[] }[] = [
  { scene: 'line', pages: ['line', 'map', 'paths', 'waiting'] },
  { scene: 'where', pages: ['where', 'matrix', 'months', 'vendors'] },
  { scene: 'why', pages: ['why', 'changes', 'blocks', 'duties'] },
  { scene: 'fix', pages: ['fix', 'calls', 'actions'] },
  { scene: 'board', pages: ['board', 'powerbi'] },
  { scene: 'author', pages: ['author'] },
]
export const chapterOf = (id: PageId) => CHAPTERS.find((c) => c.pages.includes(id))!
export const isScene = (id: PageId): id is SceneId => (SCENES as readonly string[]).includes(id)
export const isPage = (id: string): id is PageId => (SCENES as readonly string[]).includes(id) || (VIEWS as readonly string[]).includes(id)

export const PAGE_NAME: Record<PageId, Pair> = {
  line: ['The line', 'Die Linie'],
  map: ['Process map', 'Prozesskarte'],
  paths: ['Paths', 'Wege'],
  waiting: ['Waiting', 'Wartezeiten'],
  where: ['Spend areas', 'Warengruppen'],
  matrix: ['Heatmap', 'Heatmap'],
  months: ['Months', 'Monate'],
  vendors: ['Vendors', 'Lieferanten'],
  why: ['Long waits', 'Lange Wartezeiten'],
  changes: ['What gets changed', 'Was geändert wird'],
  blocks: ['Blocked payments', 'Gesperrte Zahlungen'],
  duties: ['One person, two jobs', 'Eine Person, zwei Aufgaben'],
  fix: ['What would help', 'Was helfen würde'],
  calls: ['Vendors to call', 'Wen anrufen'],
  actions: ['Action plan', 'Maßnahmenplan'],
  board: ['Dashboard', 'Dashboard'],
  powerbi: ['Power BI', 'Power BI'],
  author: ['Who made this', 'Wer das gemacht hat'],
}

/** Which data a page needs before it can be told. */
export const NEEDS: Record<PageId, Part[]> = {
  line: [],
  where: [],
  why: ['paths', 'times'],
  fix: [],
  author: [],
  map: ['paths', 'times', 'steps'],
  paths: ['paths', 'times', 'steps'],
  waiting: ['paths', 'times', 'steps'],
  matrix: ['times'],
  months: ['times', 'paths'],
  vendors: ['times', 'values'],
  changes: ['paths', 'times', 'steps'],
  blocks: ['paths', 'times'],
  duties: ['paths', 'times'],
  calls: ['times', 'paths', 'values'],
  actions: ['paths', 'times'],
  board: ['paths', 'times', 'values'],
  powerbi: [],
}

/** What a visitor has set on the views. It stays while they look around, and it is part of the link. */
export interface ViewState {
  /** The map: how many go this way, or where the days go. */
  by: 'often' | 'long'
  /** How many steps the map shows. */
  steps: number
  /** What the heatmap, the months and the vendors are about. */
  see: 'problem' | 'changed' | 'early' | 'duties' | 'prepaid'
  /** The vendors: each on its own, or how few of them make up half of the cases. */
  how: 'each' | 'few'
  /** The vendor whose profile is open, and which side of it. */
  vendor: string
  draft: 'facts' | 'questions' | 'mail'
  /** The switches under "What would help". The action plan follows them. */
  doing: Doing
}
export interface Doing {
  /** Changes that are switched off: the problem they are about, or `own0` for the visitor's first own one. */
  off: string[]
  /** Changes a visitor has added. */
  own: Fix[]
  /** In how many of ten cases the changes work. Nothing works everywhere. */
  reach: number
}
export const ALL_ON: Doing = { off: [], own: [], reach: 10 }
export const VIEW: ViewState = { by: 'often', steps: 12, see: 'problem', how: 'each', vendor: '', draft: 'facts', doing: ALL_ON }
