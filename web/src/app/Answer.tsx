// One answer: the sentence itself, the evidence, what is only a guess, and where to go from here.

import { useCallback, useEffect, useRef, useState } from 'react'
import { lettersText } from '../answer/letters.ts'
import type { Answer as Said, Ctx, PictureSpec } from '../answer/types.ts'
import { opening } from '../story/scenes.ts'
import type { Lang } from '../text/format.ts'
import type { Rich } from '../text/rich.ts'
import { ui } from '../text/ui.ts'
import { AuthorCard } from './Author.tsx'
import { RichText } from './Rich.tsx'
import { useStore } from './store.ts'
import { WhatIf } from './WhatIf.tsx'

/** The first sentence stays grey like the dots in line; the second one steps out with the crowd. */
export function Opening({ lang, n, problems, file, checked, gaps, out }: {
  lang: Lang
  n: number
  problems: number
  file?: string
  /** False for a file in which nothing can be checked. */
  checked: boolean
  gaps: string
  out: boolean
}) {
  const store = useStore()
  const o = opening(lang, n, problems, file, checked)
  const [before, verb, after] = o.reality.split(/\b(steps|step|tanzt|tanzen)\b/)
  return (
    <div className="head" data-out={out || undefined}>
      <h1 className="opening">
        <span>{o.plan}</span>{' '}
        <span className="reality">
          {before}
          {verb && <span className="hop">{verb}</span>}
          {after}
        </span>
      </h1>
      <p className="key">
        {o.key}
        {file && (
          <>
            {gaps && ` ${gaps}`}{' '}
            <button type="button" className="plain" onClick={() => store.open({ kind: 'file' })}>
              {ui('howRead', lang)}
            </button>
          </>
        )}
      </p>
    </div>
  )
}

export function Letter({ text: paragraphs, lang, ready = true }: { text: Rich[]; lang: Lang; ready?: boolean }) {
  const [copied, setCopied] = useState(false)
  const text = lettersText(paragraphs)
  const subject = text.match(/^(?:Subject|Betreff): (.+)\n\n/)
  const mail = `mailto:?subject=${encodeURIComponent(subject?.[1] ?? '')}&body=${encodeURIComponent(subject ? text.slice(subject[0].length) : text)}`
  return (
    <div className="letter">
      {paragraphs.map((p, k) => (
        <p key={k}>
          <RichText text={p} />
        </p>
      ))}
      <footer>
        <button
          type="button"
          className="solid"
          disabled={!ready}
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => setCopied(true))
            setTimeout(() => setCopied(false), 2500)
          }}
        >
          {ui(copied ? 'copied' : 'copy', lang)}
        </button>
        {subject && <a href={mail}>{ui('mail', lang)}</a>}
      </footer>
    </div>
  )
}

export function Part({ a, c, title, tour, still, index, onPicture, onSeen }: {
  a: Said
  c: Ctx
  /** The heading of this part; a scene has its heading above the picture. */
  title: 'h1' | 'h2' | null
  tour: boolean
  still: boolean
  /** Which part of the answer this is. */
  index: number
  onPicture(part: number, p: PictureSpec): void
  /** This part is the one being read, so its picture belongs on stage. */
  onSeen?(): void
}) {
  const store = useStore()
  const { lang } = c
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!onSeen) return
    const watch = new IntersectionObserver((e) => e[0].isIntersecting && onSeen(), { rootMargin: '-35% 0px -45% 0px' })
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [onSeen])
  const show = useCallback((p: PictureSpec) => onPicture(index, p), [onPicture, index])
  const Heading = title
  return (
    <section className="part" ref={box}>
      {Heading && (
        <Heading>
          <RichText text={a.headline} />
        </Heading>
      )}
      {a.fixes && <WhatIf c={c} fixes={a.fixes} tour={tour} still={still} onPicture={show} />}
      {a.body.length > 0 && (
        <div className="body">
          {a.body.map((p, k) => (
            <p key={k}>
              <RichText text={p} />
            </p>
          ))}
        </div>
      )}
      {a.letter && <Letter text={a.letter} lang={lang} />}
      {a.guess && (
        <p className="guess">
          <b>{ui('guess', lang)}</b>
          <RichText text={a.guess} />
        </p>
      )}
      {a.extra === 'author' && <AuthorCard lang={lang} />}
      {a.extra === 'file' && (
        <p>
          <button type="button" className="solid" onClick={() => store.open({ kind: 'file' })}>
            {ui('own', lang)}
          </button>
        </p>
      )}
      {a.table && (
        <details className="table">
          <summary>{ui('asTable', lang)}</summary>
          <div>
            <table>
              <thead>
                <tr>
                  {a.table.head.map((h, k) => (
                    <th key={k} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {a.table.rows.map((row, k) => (
                  <tr key={k}>
                    {row.map((cell, j) => (
                      <td key={j}>
                        <RichText text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {a.note && (
        <p className="note">
          <RichText text={a.note} />
        </p>
      )}
    </section>
  )
}
