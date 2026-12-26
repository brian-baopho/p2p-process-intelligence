// Files may be dropped anywhere on the page, and a table copied in Excel can simply be pasted.

import { useEffect, useState } from 'react'
import { ui } from '../text/ui.ts'
import { useApp, useStore } from './store.ts'

export function Drop() {
  const store = useStore()
  const { lang } = useApp()
  const [over, setOver] = useState(false)
  useEffect(() => {
    let depth = 0
    const has = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files')
    const enter = (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      depth++
      setOver(true)
    }
    const move = (e: DragEvent) => has(e) && e.preventDefault()
    const leave = (e: DragEvent) => {
      if (has(e) && --depth <= 0) setOver(false)
    }
    const drop = (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      depth = 0
      setOver(false)
      const files = [...(e.dataTransfer?.files ?? [])]
      if (files.length) store.open({ kind: 'file', files })
    }
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((x) => !x.type.startsWith('image/'))
      const text = e.clipboardData?.getData('text/plain') ?? ''
      // A table: at least three rows, all with the same number of tabs.
      const rows = text.trimEnd().split(/\r?\n/)
      const wide = rows[0].split('\t').length
      const table = rows.length >= 3 && wide >= 3 && rows.slice(0, 20).every((x) => x.split('\t').length === wide)
      if (!files.length && !table) return
      e.preventDefault()
      store.open({ kind: 'file', files: files.length ? files : [new File([text], lang === 'de' ? 'Eingefügte Tabelle' : 'Pasted table', { type: 'text/tab-separated-values' })] })
    }
    addEventListener('dragenter', enter)
    addEventListener('dragover', move)
    addEventListener('dragleave', leave)
    addEventListener('drop', drop)
    addEventListener('paste', paste)
    return () => {
      removeEventListener('dragenter', enter)
      removeEventListener('dragover', move)
      removeEventListener('dragleave', leave)
      removeEventListener('drop', drop)
      removeEventListener('paste', paste)
    }
  }, [store, lang])
  return over ? (
    <div className="drop" aria-hidden="true">
      <p>
        <b>{ui('drop', lang)}</b>
        {ui('stays', lang)}
      </p>
    </div>
  ) : null
}
