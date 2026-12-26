// The sheet that comes in from the side, or from below on a phone. The browser's own dialog
// keeps the focus inside, closes on Escape and gives the focus back.

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useApp, useStore } from './store.ts'
import { ui } from '../text/ui.ts'

export function Sheet({ title, children }: { title: ReactNode; children: ReactNode }) {
  const store = useStore()
  const { lang } = useApp()
  const box = useRef<HTMLDialogElement>(null)
  // Closing it before it leaves the page gives the focus back to where it was.
  useLayoutEffect(() => {
    const d = box.current!
    if (!d.open) d.showModal()
    // The title comes first for screen readers, not the button that closes the sheet.
    d.querySelector('h2')!.focus()
    return () => d.close()
  }, [])
  const close = () => store.set({ sheet: null })
  return (
    <dialog ref={box} className="sheet" aria-labelledby="sheet-title" onCancel={close} onClick={(e) => e.target === box.current && close()}>
      <div>
        <div className="sheet-head">
          <h2 id="sheet-title" tabIndex={-1}>{title}</h2>
          <button type="button" className="plain" onClick={close}>
            {ui('close', lang)}
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
