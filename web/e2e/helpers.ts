import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

/** Fails on console errors, uncaught errors and any request that leaves the site. */
export function watch(page: Page) {
  const problems: string[] = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.protocol.startsWith('http') && u.hostname !== 'localhost') problems.push(`left the site: ${u.href}`)
  })
  return problems
}

/** Every rule of WCAG 2.2 AA that a machine can check, plus the usual good practice. */
export async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).slice(0, 4).join(' | ')}`)
}
