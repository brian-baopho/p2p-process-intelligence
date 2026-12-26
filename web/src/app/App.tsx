// The page: a header, the stage with the crowd, the text of the scene or answer, and the floor.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { linePicture } from '../answer/kit.ts'
import type { Ctx, PictureSpec } from '../answer/types.ts'
import { share } from '../engine/measure.ts'
import { FIRST } from '../story/scenes.ts'
import { ui } from '../text/ui.ts'
import { AUTHOR } from '../author.ts'
import { AuthorCard } from './Author.tsx'
import { gapsText } from '../text/file.ts'
import { Opening, Part } from './Answer.tsx'
import { Floor } from './Floor.tsx'
import { Drop, FileSheet } from './File.tsx'
import { Header } from './Header.tsx'
import { ItemCard } from './Item.tsx'
import { NumberSheet } from './Number.tsx'
import { Ask, RichText } from './Rich.tsx'
import { Sheet } from './Sheet.tsx'
import { Stage } from './Stage.tsx'
import { useStory } from './story.ts'
import { useApp, useStore } from './store.ts'

export function App() {
  const store = useStore()
  const { lang, theme, data, show, playing, moving, sheet, part, marked, failed } = useApp()
  const c = store.ctx()
  const told = store.told()
  const { typed, ms } = useStory(told)
  const hole = useRef<HTMLDivElement>(null)
  const [out, setOut] = useState(false)
  /** The picture of the switches; it replaces the one of the answer while it is open. */
  const [live, setLive] = useState<{ id: string; part: number; spec: PictureSpec } | null>(null)
  const scene = show.kind === 'scene' ? show.id : null
  const id = told?.id ?? ''
  const file = data?.items.source === 'file' ? data.items.title : undefined

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dataset.theme = theme
  }, [lang, theme])
  useEffect(() => {
    document.title = show.kind === 'asked' ? show.question : file ? file : `P2P Process Intelligence, ${ui('by', lang)} ${AUTHOR.name}`
  }, [show, lang, file])

  // A new scene starts at its top.
  useEffect(() => {
    scrollTo({ top: 0, behavior: 'instant' })
  }, [id])

  // Arrow keys and swipes turn the pages of the story.
  useEffect(() => {
    const turn = (by: number) => {
      const order = store.scenes()
      const now = scene ? order.indexOf(scene) : -1
      const next = order[now + by]
      if (now >= 0 && next) store.go(next)
    }
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog, [tabindex]'))) return
      if (e.key === 'ArrowRight') turn(1)
      if (e.key === 'ArrowLeft') turn(-1)
    }
    const swipe = (e: Event) => turn((e as CustomEvent<number>).detail)
    addEventListener('keydown', key)
    addEventListener('swipe', swipe)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('swipe', swipe)
    }
  }, [scene, store])

  const calm = useMemo(() => (c ? linePicture(c, { out: false }) : null), [data, lang]) // eslint-disable-line
  const switched = live !== null && live.id === id && live.part === part
  /** An answer without a picture of its own leaves the crowd on its way. */
  const usual = useMemo(() => (told ? linePicture(told.c) : null), [told])
  const picture = switched ? live.spec : (told?.parts[part]?.picture ?? told?.parts.find((p) => p.picture)?.picture ?? usual)
  const still = !moving
  const onPicture = useCallback((part: number, spec: PictureSpec) => setLive({ id, part, spec }), [id])

  return (
    <div className="app" data-layout={told?.layout ?? 'wide'} data-scene={scene ?? 'asked'}>
      <a className="skip" href="#ask" onClick={(e) => (e.preventDefault(), document.getElementById('ask')?.focus())}>
        {ui('skip', lang)}
      </a>
      <Header />
      <main data-id={id}>
        {scene === 'line' ? (
          <Opening key="opening" lang={lang} n={c?.items.n ?? FIRST.items} problems={file && c ? count(c) : FIRST.problems} file={file} checked={!data || data.items.checks.length > 0} gaps={gapsText(data?.notes ?? [], lang)} out={out} />
        ) : told?.layout === 'wide' ? (
          <div className="head" key={`${id}:head`}>
            <h1>
              <RichText text={told.parts[0].headline} />
            </h1>
          </div>
        ) : null}
        <Stage picture={picture} intro={scene === 'line' && !file ? calm : null} swift={switched} hole={hole} onOut={() => setOut(true)} />
        {!told ? (
          scene !== 'line' && <p className="wait">{ui(data ? 'thinking' : 'loading', lang)}</p>
        ) : (
          scene !== 'line' && (
            <div className="text" key={`${id}:text`}>
              {show.kind === 'asked' && <p className="asked">{show.question}</p>}
              {told.reading && (
                <p className="reading">
                  {ui('readAs', told.c.lang)}: {told.reading}
                </p>
              )}
              {told.parts.map((a, k) => (
                <Part
                  key={k}
                  a={a}
                  c={told.c}
                  title={told.layout === 'wide' ? null : k ? 'h2' : 'h1'}
                  tour={playing}
                  still={still}
                  index={k}
                  onPicture={onPicture}
                  onSeen={told.parts.length > 1 ? () => store.state.part !== k && store.set({ part: k }) : undefined}
                />
              ))}
              {show.kind === 'asked' && told.parts[told.parts.length - 1].next.length > 0 && (
                <nav className="next" aria-label={ui('next', lang)}>
                  {told.parts[told.parts.length - 1].next.slice(0, 4).map((q) => (
                    <Ask key={q} question={q} />
                  ))}
                </nav>
              )}
            </div>
          )
        )}
      </main>
      <div className="hole" ref={hole} />
      {marked >= 0 && c && <ItemCard i={marked} />}
      <Floor told={told} typed={typed} ms={ms} />
      {failed && !data && <p role="alert">{lang === 'de' ? 'Die Daten konnten nicht geladen werden. Bitte laden Sie die Seite neu.' : 'The data could not be loaded. Please reload the page.'}</p>}
      <Drop />
      {sheet?.kind === 'file' && <FileSheet files={sheet.files} />}
      {sheet?.kind === 'number' && c && <NumberSheet text={sheet.text} query={sheet.query} />}
      {sheet?.kind === 'author' && (
        <Sheet title={AUTHOR.name}>
          <AuthorCard lang={lang} full />
        </Sheet>
      )}
    </div>
  )
}

const count = (c: Ctx) => share(c.items, 'problem').hit
