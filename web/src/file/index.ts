// Opens the visitor's own files. The heavy code is only loaded when it is needed, and runs in a
// worker where there is one. Nothing leaves the computer: there is no request in this module.

import { FileError, type Built, type Opened, type OpenFiles } from './contract.ts'
import type { Reply, Request } from './worker.ts'

export * from './contract.ts'

export const openFiles: OpenFiles = async (files, onProgress) => {
  let worker: Worker
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  } catch {
    // No workers here (an old or locked-down browser): the page has to do it itself.
    return (await import('./open.ts')).openHere(files, onProgress)
  }
  const send = (message: Request) => worker.postMessage(message)
  const waiting = new Map<number, { done: (b: Built) => void; fail: (e: Error) => void }>()

  return new Promise<Opened>((resolve, reject) => {
    let started = false
    let id = 0
    const fail = (e: Error, of?: number) => {
      const one = of === undefined ? undefined : waiting.get(of)
      if (one) {
        waiting.delete(of!)
        one.fail(e)
        return
      }
      reject(e)
      for (const w of waiting.values()) w.fail(e)
      worker.terminate()
    }
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      started = true
      if ('progress' in data) onProgress?.(data.progress)
      else if ('failed' in data) fail(data.failed.code ? new FileError(data.failed.code, data.failed.detail) : new Error(data.failed.detail), data.id)
      else if ('built' in data) {
        waiting.get(data.id)?.done(data.built)
        waiting.delete(data.id)
      } else {
        resolve({
          inspection: data.opened,
          build: (answers) =>
            new Promise<Built>((done, no) => {
              waiting.set(++id, { done, fail: no })
              send({ build: answers, id })
            }),
          close: () => worker.terminate(),
        })
      }
    }
    worker.onerror = (e) => {
      if (started) return fail(new Error(e.message || 'worker'))
      // The worker could not even start, e.g. because of a strict security policy.
      worker.terminate()
      import('./open.ts').then((m) => m.openHere(files, onProgress)).then(resolve, reject)
    }
    send({ open: files })
  })
}
