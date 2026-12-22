// The process map: which steps and hand-overs to show at a level of detail, and where to put them.

import dagre from '@dagrejs/dagre'
import { steps } from './kpi.ts'
import type { Dataset, Edge, StageOrRework } from './types.ts'

export const START = '(start)'
export const END = '(end)'

export interface MapNode {
  id: string
  stage: StageOrRework | 'end'
  /** Items' visits to this step (transitions into it). */
  n: number
  loops: number
  x: number
  y: number
  w: number
  h: number
}
export interface MapEdge extends Edge {
  id: string
  points: { x: number; y: number }[]
}
export interface ProcessMap {
  nodes: MapNode[]
  edges: MapEdge[]
  width: number
  height: number
  /** Activities in the log, so the slider knows its end. */
  total: number
}

export const stageOf = (d: Pick<Dataset, 'catalog'>, activity: string): StageOrRework => {
  const c = d.catalog[activity]
  return !c ? 'order' : c.rework ? 'rework' : c.stage
}

export const edgeId = (from: string, to: string) => `${from}→${to}`

export function processMap(d: Dataset, nSteps: number, wide: boolean): ProcessMap {
  const into = new Map<string, number>()
  const loops = new Map<string, number>()
  for (const e of d.dfg) {
    if (e.to_activity !== END) into.set(e.to_activity, (into.get(e.to_activity) ?? 0) + e.n_transitions)
    if (e.from_activity === e.to_activity) loops.set(e.from_activity, e.n_items)
  }
  const ranked = [...into].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  const shown = new Set([START, END, ...ranked.slice(0, nSteps).map(([a]) => a)])
  const possible = d.dfg.filter(
    (e) => e.from_activity !== e.to_activity && shown.has(e.from_activity) && shown.has(e.to_activity),
  )
  // Keep the strongest hand-overs, plus the best way into and out of every step shown, so no
  // step hangs in the air.
  const keep = new Set(possible.slice(0, Math.round(nSteps * 1.6)))
  for (const node of shown) {
    const inTo = possible.find((e) => e.to_activity === node)
    const out = possible.find((e) => e.from_activity === node)
    if (inTo) keep.add(inTo)
    if (out) keep.add(out)
  }
  const g = new dagre.graphlib.Graph()
  g.setGraph(wide ? { rankdir: 'LR', nodesep: 26, ranksep: 64, marginx: 12, marginy: 12 } : { rankdir: 'TB', nodesep: 16, ranksep: 46, marginx: 8, marginy: 8 })
  g.setDefaultEdgeLabel(() => ({}))
  const [w, h] = wide ? [168, 58] : [140, 58]
  for (const id of shown) {
    const terminal = id === START || id === END
    g.setNode(id, terminal ? { width: 18, height: 18 } : { width: w, height: h })
  }
  for (const e of keep) g.setEdge(e.from_activity, e.to_activity, { weight: 1 + Math.log10(e.n_transitions + 1) })
  dagre.layout(g)
  const nodes = [...shown].map((id): MapNode => {
    const p = g.node(id)
    return {
      id,
      stage: id === START || id === END ? 'end' : stageOf(d, id),
      n: into.get(id) ?? 0,
      loops: loops.get(id) ?? 0,
      x: p.x!,
      y: p.y!,
      w: p.width,
      h: p.height,
    }
  })
  const edges = [...keep].map((e): MapEdge => ({
    ...e,
    id: edgeId(e.from_activity, e.to_activity),
    points: g.edge(e.from_activity, e.to_activity).points!,
  }))
  const size = g.graph()
  return { nodes, edges, width: size.width ?? 0, height: size.height ?? 0, total: ranked.length }
}

/** The hand-overs a path uses. */
export function pathEdges(variant: string): string[] {
  const s = [START, ...steps(variant), END]
  return s.slice(1).map((to, i) => edgeId(s[i], to))
}
