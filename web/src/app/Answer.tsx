// One answer: the sentence itself, the evidence, what is only a guess, and where to go from here.

import { useCallback, useEffect, useRef, useState } from 'react'
import { lettersText } from '../answer/letters.ts'
import type { Answer as Said, Ctx, PictureSpec, Table } from '../answer/types.ts'
import { say } from '../answer/words.ts'
import { AUTHOR } from '../author.ts'
import type { Lang } from '../text/format.ts'
import { named } from '../text/names.ts'
import { plain, type Rich } from '../text/rich.ts'
import { ui } from '../text/ui.ts'
import { AuthorCard } from './Author.tsx'
import { Calls } from './Calls.tsx'
import { Code } from './Number.tsx'
import { PowerBi } from './PowerBi.tsx'
import { RichText } from './Rich.tsx'
import { saveTable } from './save.ts'
import { useStore } from './store.ts'
import { Tools } from './Tools.tsx'
import { WhatIf } from './WhatIf.tsx'

export function Letter({ text: paragraphs, lang, ready = true, print }: { text: Rich[]; lang: Lang; ready?: boolean; print?: boolean }) {
  const [copied, setCopied] = useState(false)
  const text = named(lettersText(paragraphs), lang)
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
        {print && (
          <button type="button" className="plain" onClick={() => window.print()}>
            {ui('print', lang)}
          </button>
        )}
      </footer>
    </div>
  )
}

/** So many rows stand there at once; the others follow on demand. */
const ROWS = 15

/** What a picture shows, as a table: names lead on, long ones grow, and all rows can be saved for Excel. */
function Rows({ table: t, lang }: { table: Table; lang: Lang }) {
  const [rows, setRows] = useState(ROWS)
  const more = t.rows.length - rows
  return (
    <details className="table" open={t.open}>
      <summary>{ui('asTable', lang)}</summary>
      <div>
        <table>
          <thead>
            <tr>
              {t.head.map((h, k) => (
                <th key={k} scope="col">
                  {named(h, lang)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.slice(0, rows).map((row, k) => (
              <tr key={k}>
                {row.map((cell, j) => (
                  <td key={j}>
                    <RichText text={cell} tap={j ? undefined : t.taps?.[k]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="under">
          {more > 0 && (
            <button type="button" className="plain" onClick={() => setRows(rows + 50)}>
              {ui('lensMore', lang).replace('#', String(Math.min(50, more)))}
            </button>
          )}
          <button type="button" className="plain" onClick={() => saveTable(t, lang)}>
            {ui('csv', lang)}
          </button>
        </p>
      </div>
    </details>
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
      {a.fixes ? (
        <WhatIf c={c} fixes={a.fixes} title={Heading ?? 'h2'} headline={a.live ? undefined : a.headline} tour={tour} still={still} onPicture={show} />
      ) : (
        Heading && (
          <Heading>
            <RichText text={a.headline} />
          </Heading>
        )
      )}
      {/* What to choose here comes before what it leads to. */}
      {a.extra === 'calls' && <Calls c={c} />}
      {a.tools && a.extra === 'calls' && <Tools tools={a.tools} />}
      {a.body.length > 0 && (
        <div className="body">
          {a.body.map((p, k) => (
            <p key={k}>
              <RichText text={p} />
            </p>
          ))}
        </div>
      )}
      {a.tools && a.extra !== 'calls' && <Tools tools={a.tools} />}
      {a.code && <Code label="SQL" text={a.code} />}
      {a.letter && <Letter text={a.letter} lang={lang} print={a.extra === 'plan'} />}
      {a.guess && (
        <p className="guess">
          <b>{ui('guess', lang)}</b>
          <RichText text={a.guess} />
        </p>
      )}
      {a.extra === 'author' && <AuthorCard lang={lang} brief={a.body.some((b) => plain(b).includes(say(AUTHOR.wants, lang)))} />}
      {a.extra === 'powerbi' && <PowerBi lang={lang} />}
      {a.extra === 'file' && (
        <p>
          <button type="button" className="solid" onClick={() => store.open({ kind: 'file' })}>
            {ui('own', lang)}
          </button>
        </p>
      )}
      {a.note && (
        <p className="note">
          <RichText text={a.note} />
        </p>
      )}
      {a.door && (
        <p className="door">
          <button type="button" className="solid" onClick={() => store.tap(a.door!.tap)}>
            {a.door.text}
          </button>
        </p>
      )}
      {a.table && <Rows table={a.table} lang={lang} />}
    </section>
  )
}
