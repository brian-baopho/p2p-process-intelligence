// Addresses. Every page, every question and every part of the company has a link that can be sent
// to somebody. Links from version 2 (#process, #controls?issue=..., #vendors?vendor=..., with their
// filters by area, rule and month) keep working: each opens the page that shows the same thing now.

import { CHECKS, type Check, type DimensionId } from '../data/items.ts'
import type { Condition, Filter } from '../engine/select.ts'
import { isPage, VIEW, type PageId, type ViewState } from '../story/pages.ts'

export type Target = ({ scene: PageId; file?: boolean } | { question: string }) & { lens?: Filter; view?: Partial<ViewState> }

const DIMENSIONS: DimensionId[] = ['area', 'flow', 'vendor', 'type', 'subarea', 'document', 'company', 'class']
const ISSUES: Record<string, ViewState['see']> = { rework: 'changed', invoice_before_po: 'early', sod: 'duties', paid_before_gr: 'prepaid', not_clean: 'problem' }
const MONTH = /^\d{4}-\d{2}$/

/** The part of the company in an address. What it does not know is left out. */
export function lensOf(q: URLSearchParams): Filter {
  const lens: Filter = []
  for (const by of DIMENSIONS) {
    const is = by === 'vendor' ? [...q.getAll('vendor'), ...q.getAll('only')] : q.getAll(by)
    if (is.length) lens.push({ by, is })
  }
  // Somebody who writes an address by hand may say `month` for a single one.
  const one = q.get('month')
  const [from, to] = [q.get('from') ?? q.get('to') ?? one, q.get('to') ?? q.get('from') ?? one]
  if (from && to && MONTH.test(from) && MONTH.test(to) && from <= to) lens.push({ ordered: [from, to] })
  const check = q.get('check')
  if (check === 'none') lens.push({ check: 'any', not: true })
  else if (check === 'any' || CHECKS.includes(check as Check)) lens.push({ check: check as Check | 'any' })
  for (const step of q.getAll('step')) lens.push({ step })
  const path = q.getAll('path').map(Number).filter((k) => k > 0 && Number.isInteger(k))
  if (path.length) lens.push({ path })
  return lens
}

function write(q: URLSearchParams, c: Condition) {
  if ('by' in c) for (const name of c.is) q.append(c.by, name)
  else if ('ordered' in c) {
    q.set('from', c.ordered[0])
    q.set('to', c.ordered[1])
  } else if ('check' in c) q.set('check', c.not ? 'none' : c.check)
  else if ('step' in c) q.append('step', c.step)
  else if ('path' in c) for (const k of c.path) q.append('path', String(k))
}

export function read(hash: string): Target {
  const [name, query = ''] = hash.replace(/^#/, '').split('?')
  const q = new URLSearchParams(query)
  if (name === 'ask' && q.get('q')) return { question: q.get('q')!, lens: lensOf(q) }
  if (name === 'log' || name === 'file') return { scene: 'line', file: true }
  if (name === 'about') return { scene: 'author' }
  const view: Partial<ViewState> = {}
  if (q.get('by') === 'days') view.by = 'long'
  const steps = Number(q.get('steps'))
  if (steps >= 4 && steps <= 60) view.steps = steps
  if (q.get('show') === 'few') view.how = 'few'
  const issue = q.get('issue') ?? q.get('see')
  if (issue) view.see = ISSUES[issue] ?? (CHECKS.includes(issue as Check) ? (issue as Check) : 'problem')
  // Version 2 opened the profile of a vendor on its page of vendors.
  const profile = name === 'vendors' ? q.get('vendor') : name === 'calls' ? q.get('open') : null
  if (profile) {
    view.vendor = profile
    const draft = q.get('draft')
    if (draft === 'questions' || draft === 'mail') view.draft = draft
    if (name === 'vendors') q.delete('vendor')
    return { scene: 'calls', view, lens: lensOf(q) }
  }
  const scene: PageId = name === 'process' ? 'map' : name === 'controls' ? 'matrix' : name === 'plan' ? 'fix' : isPage(name) ? name : 'line'
  if (name === 'controls' && !issue) view.see = 'changed'
  return { scene, view, lens: lensOf(q) }
}

export function linkTo(show: { kind: 'scene'; id: PageId } | { kind: 'asked'; question: string }, lens: Filter = [], view: ViewState = VIEW): string {
  const q = new URLSearchParams()
  if (show.kind === 'asked') q.set('q', show.question)
  else if (show.id === 'map') {
    if (view.by !== VIEW.by) q.set('by', 'days')
    if (view.steps !== VIEW.steps) q.set('steps', String(view.steps))
  } else if (['matrix', 'months', 'vendors', 'board'].includes(show.id) && view.see !== VIEW.see) q.set('see', view.see)
  else if (show.id === 'calls' && view.vendor) {
    q.set('open', view.vendor)
    if (view.draft !== VIEW.draft) q.set('draft', view.draft)
  }
  if (show.kind === 'scene' && show.id === 'vendors' && view.how === 'few') q.set('show', 'few')
  for (const c of lens) write(q, c)
  // There, a vendor in the address means its profile.
  if (show.kind === 'scene' && show.id === 'vendors') {
    for (const v of q.getAll('vendor')) q.append('only', v)
    q.delete('vendor')
  }
  const query = q.toString().replace(/\+/g, '%20')
  const name = show.kind === 'asked' ? 'ask' : show.id === 'line' ? (query ? 'line' : '') : show.id === 'fix' ? 'plan' : show.id
  return `#${name}${query ? `?${query}` : ''}`
}
