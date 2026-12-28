// One shape for everything the app says. The story, the answers to questions and the analysis of
// a visitor's own file all use it, so a number looks and behaves the same everywhere.

import type { Check, CompanyFacts, Items, Sketch } from '../data/items.ts'
import type { Fix } from '../engine/whatif.ts'
import type { GroupId, ShareId, SpanId } from '../engine/measure.ts'
import type { Measure, Percentile, Stat } from '../engine/query.ts'
import type { Filter } from '../engine/select.ts'
import type { Picture, Room } from '../stage/pictures.ts'
import type { PageId, ViewState } from '../story/pages.ts'
import type { Format, Lang } from '../text/format.ts'
import type { Rich } from '../text/rich.ts'

export interface Ctx {
  items: Items
  sketch: Sketch
  /** Totals that cannot be counted from the items in the browser; only for the public data. */
  facts?: CompanyFacts
  lang: Lang
  f: Format
  /** The visitor looks at a part of the company: `items` holds only that part. */
  lens?: Filter
  /** Number of each item in the whole data, while there is a lens. */
  index?: Uint32Array
}

/** Where a tap leads: to a part of the company, to another view, or both. */
export interface Tap {
  look?: Filter
  page?: PageId
  view?: Partial<ViewState>
}

export interface Label {
  /** The one the picture is about. */
  big?: boolean
  /** The name of a station on the line, and whether a visitor's file leaves it out. */
  stop?: boolean
  gone?: boolean
  /** The name of a step on the map: small, on paper, so that roads pass behind it. */
  sign?: boolean
  /** What fits where there is little room, such as under nine bars on a phone. */
  tiny?: Rich
  text: Rich
  /** The number before a change of rules, struck out in front of the new one. */
  was?: string
  /** A second, quieter line. */
  small?: Rich
  /** Number of the ink the label belongs to (see crowd/formation.ts). */
  ink?: number
  /** The question a tap on the label asks. */
  ask?: string
  /** Where a tap on the label leads instead. */
  tap?: Tap
}

export interface PictureSpec {
  /** Places the crowd for a given room; called again whenever the window changes. */
  build(room: Room): Picture
  /** Texts for the anchors of the picture, by anchor id. */
  labels: Record<string, Label>
  /** What the colours mean, where no label says it. The most frequent comes first. */
  legend?: { ink: number; text: string; tiny?: string }[]
  /** The height it needs to be readable, for a given width. */
  needs?(width: number, phone: boolean): number
  /** What the picture shows, for people who cannot see it. */
  alt: string
}

/** A key figure of the dashboard. */
export interface Kpi {
  id: string
  name: string
  value: Rich
  /** Its value month by month, or nothing. */
  line: number[]
  tap: Tap
}

export interface Table {
  head: string[]
  rows: Rich[][]
  /** Where the first cell of each row leads. */
  taps?: (Tap | undefined)[]
  /** The name of the file it can be saved as. */
  file?: string
  /** It is what the page is about, so it stands open. */
  open?: true
}

export interface Answer {
  /** The answer itself, one or two sentences. */
  headline: Rich
  /** The evidence, in short paragraphs. */
  body: Rich[]
  /** What the data cannot prove. Always shown as a guess, never mixed with the evidence. */
  guess?: Rich
  /** What a reader has to know to read the numbers right. */
  note?: Rich
  /** The same once more in full sentences, for the language model, where headline and body are written for the eye. */
  facts?: Rich[]
  /** The view of the app where a visitor can look closer. */
  door?: { text: string; tap: Tap }
  /** A text to copy: summary, email, agenda. */
  letter?: Rich[]
  picture?: PictureSpec
  table?: Table
  /** The query itself, when somebody asks for it. */
  code?: string
  /** Questions that lead on. */
  next: string[]
  /** Fixes shown as switches. */
  fixes?: Fix[]
  /** The headline follows the switches from the start, not only once a visitor moves one. */
  live?: true
  /** What a visitor can set on this view, above the picture. */
  tools?: Tool[]
  /** Shows how to reach the author, or how to open a file. */
  kpis?: Kpi[]
  extra?: 'author' | 'file' | 'calls' | 'plan' | 'powerbi'
}

/** A few words to choose from, or a slider. */
export type Tool =
  | { kind: 'choice'; id: keyof ViewState; name: string; now: string; options: { value: string; text: string; ink?: number }[] }
  | { kind: 'range'; id: keyof ViewState; name: string; now: number; min: number; max: number; says: string }

export type RankBy = GroupId | 'check' | 'rule' | 'step'
/** What a yes-or-no question claims. */
export type Claim = 'more' | 'less'
/** "Is it really all the time?", "does that hardly ever happen?" */
export type HowOften = 'always' | 'rarely'

/** What stands across the top of a table with two directions; a quarter is three months. */
export type Across = GroupId | 'quarter'

/** A question, taken apart. One question can need several steps. */
export type Step =
  /** A view of the app that shows exactly this, for a part of the company if the question names one. */
  /** `claim`: a yes or no was asked for ("do blocked payments take longer?"). */
  | { kind: 'view'; page: PageId; view?: Partial<ViewState>; where: Filter; claim?: 'more'; /** The kind of change asked about: how many of them came after the goods. */ step?: string }
  /** Two groupings at once: "rework by spend area and month". */
  | { kind: 'cross'; measure: Measure; by: GroupId; across: Across; where: Filter; byNumber?: true; least?: boolean }
  /** Which group got better or worse from one period to another. */
  | { kind: 'shift'; measure: Measure; by: GroupId; /** Without periods the two halves of the finished months are compared. */ from?: [string, string]; to?: [string, string]; where: Filter; worse?: boolean }
  /** How often one step comes before another. */
  | { kind: 'before'; first: string; then: string; yesNo?: boolean; by?: GroupId; where: Filter }
  /** The usual size of an item: average and median of its value. */
  | { kind: 'worth'; where: Filter }
  /** Two kinds of change side by side: how often each happens and how long such items take. */
  | { kind: 'versus'; steps: [string, string]; where: Filter }
  /** Vendors with exactly so many purchase orders. */
  /** Vendors by how often they were ordered from, or vendors without a single case of something. */
  | { kind: 'loyal'; orders?: number; free?: ShareId; where: Filter }
  /** "Do larger orders have more problems?" */
  | { kind: 'size'; measure: ShareId; where: Filter; claim?: Claim }
  /** "What share is paid within 30 days?" */
  | { kind: 'within'; span: SpanId; days: number; yesNo?: boolean; where: Filter }
  | { kind: 'count'; measure: Measure; stat: Stat; where: Filter; yesNo?: boolean; /** "More often than others?" asks for a yes or a no against the rest. */ versus?: Claim; often?: HowOften; points?: true }
  | { kind: 'rank'; by: RankBy; measure: Measure; stat: Stat; where: Filter; top?: number; least?: boolean; min?: number; than?: 'average'; /** "Which are above 20%?": a share, a number of days or a number of items. */ over?: number; under?: number; /** "And the second?": the ones behind the first are the answer. */ after?: true; /** "How many items per vendor on average?" */ mean?: boolean; /** "How many vendors ...?": the number of groups is the answer. */ many?: boolean; /** "... never had one", "... have only one item": the groups with exactly so many. */ exactly?: number; /** Weekdays the question names, such as "on Mondays": they are the answer, the other days stand beside them. */ days?: string[]; /** "Is Monday worse than Friday?" */ claim?: Claim }
  | { kind: 'compare'; measures: Measure[]; sides: Filter[]; where: Filter; stat?: Stat; /** "Is A worse than B?": what is said about the first side. */ claim?: Claim }
  | { kind: 'gap'; measure: Measure; high: Filter; low: Filter }
  /** How few groups make up a `part` of the cases, or how much the `top` few hold. */
  | { kind: 'half'; measure: Measure; by: GroupId; part: number; top?: number; where: Filter }
  /** Order value: who holds most of it (`by`), how few vendors make up a `part` of it (an ABC analysis), or how much `where` holds. */
  | { kind: 'spend'; by?: GroupId; part?: number; top?: number; least?: boolean; /** "Do we depend on a few?" */ depend?: boolean; /** "Is that an A vendor?" */ as?: string; where: Filter }
  /** `claim`: "it went up in December, right?" is checked for that `month`. */
  | { kind: 'trend'; measure: Measure; where: Filter; quarters?: true; focus?: 'summer' | 'end'; claim?: Claim; month?: string }
  /** `stat`: asked for something else than the usual median. */
  | { kind: 'time'; where: Filter; span?: SpanId; stat?: 'mean' | 'sd' | Percentile }
  /** `byNumber`: the place was found by counting cases, so its size may be all there is to it. */
  /** `cause`: "is it demand or the vendor?" asks for a reason nobody wrote down. */
  | { kind: 'why'; measure: Measure; where: Filter; worst?: boolean; byNumber?: boolean; cause?: true }
  | { kind: 'fix'; fixes: Fix[]; see: Measure; where: Filter; versus?: boolean; /** The visitor asked for a framework agreement, not for the result. */ means?: 'contract'; /** "If I could fix only one thing": the answer names the one with the largest effect. */ only?: true }
  /** What to do first; with a `check`, what helps most against that one problem. */
  | { kind: 'first'; check?: Check; where?: Filter }
  | { kind: 'profile'; where: Filter }
  | { kind: 'orders'; where: Filter }
  | { kind: 'paths'; where: Filter }
  | { kind: 'item'; name: string }
  /** "Show me an example": the app looks for one item that is typical, or for the slowest. */
  | { kind: 'example'; where: Filter; pick?: 'longest' | 'shortest' }
  /** `sameDay`: what counts when both things happen on one day. */
  | { kind: 'define'; term: string; sameDay?: boolean }
  | { kind: 'about'; topic: string; /** The skill somebody asked about, or "why" for reasons to hire. */ of?: string; /** "Two reasons." */ n?: number }
  /** Which problems come together, which two are worth solving, how many items have several, or why the four rates add up to more. */
  | { kind: 'pairs'; where: Filter; goal?: 'solve' | 'several' | 'sum' }
  /** The SQL behind a number. */
  | { kind: 'sql'; measure: Measure; stat: Stat; where: Filter }
  /** How many steps an item takes. */
  | { kind: 'events'; total?: true; where: Filter }
  /** Which steps are booked by batch jobs, and which by hand. */
  | { kind: 'automatic' }
  /** "Show me something interesting." */
  | { kind: 'surprise' }
  | { kind: 'missing'; topic: string; where?: Filter; measure?: Measure; /** A vendor that does not exist. */ name?: string }
  | { kind: 'write'; what: 'summary' | 'mail' | 'agenda' | 'simple' | 'questions'; where: Filter; measure?: Measure; minutes?: number; /** "In three sentences." */ lines?: number; /** An email to colleagues, to a manager or to internal audit instead of a vendor. */ to?: 'team' | 'boss' | 'audit' }

export interface Plan {
  steps: Step[]
  /** The question asked for euros, which this data cannot give. */
  euros?: true
  /** Said when the question can be read in more than one way: "read as: ...". */
  reading?: string
}
