// Turns a finding into words: what stands out, the evidence, and a first draft of the action.

import type { Check, Finding } from '../core/signals.ts'
import type { Fmt } from './format.ts'
import type { Dict } from './en.ts'
import { areaName, flowName } from './names.ts'

export interface Described {
  title: string
  /** The flow, for findings about one spend area in one flow. */
  place: string
  why: string[]
  owner: string
  step: string
  target: string
}

export const placeName = (area: string, flow: string, f: Fmt) => `${areaName(area, f.lang)} (${flowName(flow, f.lang)})`

export function describe(x: Finding, t: Dict, f: Fmt): Described {
  const a = t.findings.action
  const act = (k: { owner: string; step: string; target: (a: string, b: string) => string }, from: string, to = '') => ({
    owner: k.owner,
    step: k.step,
    target: k.target(from, to),
  })
  switch (x.kind) {
    case 'segment': {
      const top = x.checks[0]
      return {
        title: t.findings.segment(areaName(x.spend_area, f.lang), t.metric[top.issue], f.dec(top.ratio), x.checks.length - 1),
        place: flowName(x.flow, f.lang),
        why: x.checks.map((c) => t.findings.segmentWhy(t.metric[c.issue], f.pct(c.rate), f.pct(c.rest_rate), f.dec(c.ratio))),
        ...act(a[top.issue], f.pct(top.rate), f.pct(top.rest_rate)),
      }
    }
    case 'month':
      return {
        title: t.findings.month(areaName(x.spend_area, f.lang), t.metric[x.issue as Check], f.month(x.month, 'long'), f.pct(x.rate)),
        place: flowName(x.flow, f.lang),
        why: [t.findings.monthWhy(f.pct(x.usual_rate), f.n(x.cases), f.n(x.base))],
        ...act(a.month, f.pct(x.rate), f.pct(x.usual_rate)),
      }
    case 'vendor':
      return {
        title: t.findings.vendor(x.vendor_id, f.pct(x.rate, 0)),
        place: '',
        why: [t.findings.vendorWhy(f.n(x.cases), f.n(x.base), f.pct(x.share, x.share < 0.01 ? 1 : 0))],
        ...act(a.vendor, f.pct(x.rate, 0)),
      }
    case 'person':
      return {
        title: t.findings.person(t.rule[x.rule_id][0], f.pct(x.share, 0)),
        place: '',
        why: [t.findings.personWhy(f.n(x.cases), f.n(x.base), f.n(x.n_people))],
        ...act(a.person, f.pct(x.share, 0)),
      }
  }
}
