import { afterEach, describe, expect, test, vi } from 'vitest'
import { FileError, openFiles } from '../../src/file/index.ts'
import { openHere } from '../../src/file/open.ts'
import type { Reply } from '../../src/file/worker.ts'
import { file as load } from '../data.ts'
import { file } from './make.ts'

const sample = () => new File([load('../public/samples/event-log.csv')], 'event-log.csv')
afterEach(() => void vi.unstubAllGlobals())

/** Runs worker.ts in this thread, with messages that are copied or handed over as between threads. */
async function withWorker(): Promise<{ sent: Reply[]; ended: number }> {
  const state = { sent: [] as Reply[], ended: 0 }
  let page: { onmessage?: (e: { data: Reply }) => void }
  const inside = {
    onmessage: undefined as undefined | ((e: { data: unknown }) => void),
    postMessage(message: Reply, transfer: Transferable[]) {
      const data = structuredClone(message, { transfer })
      state.sent.push(data)
      page.onmessage!({ data })
    },
  }
  vi.stubGlobal('self', inside)
  vi.resetModules()
  await import('../../src/file/worker.ts')
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (e: { data: Reply }) => void
      constructor() {
        page = this
      }
      postMessage = (data: unknown) => inside.onmessage!({ data })
      terminate = () => void state.ended++
    },
  )
  return state
}

describe('opening files from the page', () => {
  test('in a worker: the same result, with the memory handed over', async () => {
    const state = await withWorker()
    const progress: number[] = []
    const opened = await openFiles([sample()], (share) => progress.push(share))
    const here = await openHere([sample()])
    expect(opened.inspection).toEqual(here.inspection)
    expect(progress.at(-1)).toBe(1)
    // Two answers at once do not get mixed up.
    const [all, less] = await Promise.all([opened.build(), opened.build({ chosen: { user: '' } })])
    expect(all).toEqual(await here.build())
    expect([all.items.checks.length, less.items.checks]).toEqual([4, ['changed', 'early', 'prepaid']])
    expect(state.ended).toBe(0)
    opened.close()
    expect(state.ended).toBe(1)
  })

  test('errors keep their code, and an answer that does not work leaves the file open', async () => {
    const state = await withWorker()
    const e = await openFiles([file('a.pdf', '%PDF-1.7')]).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(FileError)
    expect([(e as FileError).code, (e as FileError).detail]).toEqual(['format', 'pdf'])
    expect(state.ended).toBe(1)

    const opened = await openFiles([sample()])
    await expect(opened.build({ chosen: { order: '' } })).rejects.toMatchObject({ code: 'noItems' })
    expect((await opened.build()).items.n).toBe(1217)
  })

  test('without workers the page does it itself', async () => {
    vi.stubGlobal('Worker', undefined)
    const opened = await openFiles([sample()])
    expect((await opened.build()).items.n).toBe(1217)
  })

  test('also when a worker is there but may not start', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        onerror?: (e: { message: string }) => void
        postMessage = () => void queueMicrotask(() => this.onerror?.({ message: '' }))
        terminate = () => {}
      },
    )
    const opened = await openFiles([sample()])
    expect((await opened.build()).items.n).toBe(1217)
  })
})
