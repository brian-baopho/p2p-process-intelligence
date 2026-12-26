// The worker side of "your own file": everything heavy happens here, so the page stays responsive.

import { FileError, type Answers, type Built, type Inspection, type Opened } from './contract.ts'
import { openHere } from './open.ts'

export type Request = { open: File[] } | { build: Answers | undefined; id: number }
export type Reply =
  | { progress: number }
  | { opened: Inspection }
  | { built: Built; id: number }
  | { failed: { code?: FileError['code']; detail: string }; id?: number }

const reply = (message: Reply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer)

const failure = (e: unknown) => (e instanceof FileError ? { code: e.code, detail: e.detail } : { detail: String(e) })

/** Collects the memory of all typed arrays, which changes hands instead of being copied. */
function buffersOf(value: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(value)) out.add(value.buffer as ArrayBuffer)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) if (typeof v === 'object') buffersOf(v, out)
  return out
}

let opened: Opened | null = null

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if ('open' in data) {
    try {
      opened = await openHere(data.open, (progress) => reply({ progress }))
      reply({ opened: opened.inspection })
    } catch (e) {
      reply({ failed: failure(e) })
    }
    return
  }
  try {
    const built = await opened!.build(data.build)
    reply({ built, id: data.id }, [...buffersOf(built)])
  } catch (e) {
    reply({ failed: failure(e), id: data.id })
  }
}
