import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useApp } from '../state.tsx'

/** Shown inside another page, where the browser blocks printing and downloads. */
export const framed = window.self !== window.top

/** Copies text; falls back to a hidden field where the clipboard is not allowed. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.style.position = 'fixed'
    box.style.opacity = '0'
    // Inside an open dialog only its own content can take the focus.
    ;(document.querySelector('dialog[open]') ?? document.body).append(box)
    box.select()
    const ok = document.execCommand('copy')
    box.remove()
    return ok
  }
}

export function CopyButton({ text, label, className = 'button' }: { text: () => string; label: string; className?: string }) {
  const { t } = useApp()
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), 2500)
    return () => clearTimeout(timer)
  }, [state])
  return (
    <button type="button" className={className} onClick={async () => setState((await copyText(text())) ? 'done' : 'failed')}>
      <span aria-live="polite">{state === 'done' ? t.ui.copied : state === 'failed' ? t.ui.copyFailed : label}</span>
    </button>
  )
}

/** A native dialog: focus stays inside, Escape closes it, focus returns afterwards. */
export function Sheet({ open, onClose, title, children, className = '' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string }) {
  const { t } = useApp()
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  return (
    <dialog ref={ref} className={`sheet ${className}`} aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="quiet" onClick={onClose}>
            {t.ui.close}
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Popover({ label, active, children }: { label: string; active: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    addEventListener('pointerdown', outside)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('pointerdown', outside)
      removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div className="popover" ref={ref}>
      <button ref={button} type="button" className={`button drop-button ${active ? 'on' : ''}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {open && (
        <div className="popover-body" id={id}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function Segmented<T extends string | number>({ label, options, value, onChange, hideLabel = false }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; hideLabel?: boolean }) {
  const name = useId()
  return (
    <fieldset className="segmented">
      <legend className={hideLabel ? 'sr' : ''}>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'on' : ''}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Slider({ label, value, min, max, step = 1, text, onChange }: { label: string; value: number; min: number; max: number; step?: number; text: string; onChange: (v: number) => void }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <output>{text}</output>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} style={{ '--fill': `${((value - min) / (max - min || 1)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

export function mailto(subject: string, body: string) {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
