// Fetches the item pack piece by piece: the small core first, because the opening needs nothing
// else, the rest while the visitor is reading or as soon as an answer asks for it.

import { addPaths, addSteps, addTimes, addValues, readCore, type Company, type Items } from '../data/items.ts'
import type { Part } from '../engine/query.ts'
import core from '../pack/core.bin?url'
import paths from '../pack/paths.bin?url'
import steps from '../pack/steps.bin?url'
import times from '../pack/times.bin?url'
import values from '../pack/values.bin?url'

/** The names carry a fingerprint of the content, so old code never meets new data. */
const URLS: Record<Part | 'core', string> = { core, paths, times, values, steps }
const ADD: Record<Part, (items: Items, b: ArrayBuffer) => void> = { paths: addPaths, times: addTimes, values: addValues, steps: addSteps }

async function fetchPack(name: Part | 'core', tries = 2): Promise<ArrayBuffer> {
  try {
    const res = await fetch(URLS[name])
    if (!res.ok) throw new Error(`${name}: ${res.status}`)
    return await res.arrayBuffer()
  } catch (e) {
    if (!tries) throw e
    await new Promise((done) => setTimeout(done, 700 * (3 - tries)))
    return fetchPack(name, tries - 1)
  }
}

export class Pack {
  private parts = new Map<Part, Promise<void>>()
  private core?: Promise<Company>

  open(): Promise<Company> {
    return (this.core ??= fetchPack('core').then(readCore))
  }

  /** Loads a part once; the steps can only be read when the paths are there. */
  part(p: Part): Promise<void> {
    let job = this.parts.get(p)
    if (!job) {
      job = (async () => {
        const [{ items }, buffer] = await Promise.all([this.open(), fetchPack(p), p === 'steps' ? this.part('paths') : null])
        ADD[p](items, buffer)
      })()
      // A lost connection must not block the part for good.
      job.catch(() => this.parts.delete(p))
      this.parts.set(p, job)
    }
    return job
  }
}
