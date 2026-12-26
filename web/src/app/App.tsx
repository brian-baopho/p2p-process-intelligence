// The page: a header, the stage with the crowd, the text of the scene or answer, and the floor.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { linePicture } from '../answer/kit.ts'
import type { Ctx, PictureSpec } from '../answer/types.ts'
import { share } from '../engine/measure.ts'
import { FIRST } from '../story/opening.ts'
import { format, type Lang } from '../text/format.ts'
import { ui } from '../text/ui.ts'
import { AUTHOR } from '../author.ts'
import { Drop } from './Drop.tsx'
import { Floor } from './Floor.tsx'
import { Header } from './Header.tsx'
import { Opening } from './Opening.tsx'
import { Ask, RichText } from './Rich.tsx'
import { Stage } from './Stage.tsx'
import { useStory } from './story.ts'
import { useApp, useStore, type Asked } from './store.ts'

export function App() {
  const store = useStore()
  const { lang, theme, data, show, playing, moving, sheet, part, marked, failed, thought, later } = useApp()
  const c = store.ctx()
  const told = store.told()
  const { typed, ms } = useStory(told)
  const hole = useRef<HTMLDivElement>(null)
  const [out, setOut] = useState(false)
  /** The crowd has been drawn for the first time; until then a line of plain dots walks in its place. */
  const [here, setHere] = useState(false)
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null)
  /** The picture of the switches; it replaces the one of the answer while it is open. */
  const [live, setLive] = useState<{ id: string; part: number; spec: PictureSpec } | null>(null)
  const scene = show.kind === 'scene' ? show.id : null
  const asked = show.kind === 'asked' ? show : null
  const reads = thought?.now === 'reading'
  /** The model's own text stands above the evidence, or instead of the app's draft. */
  const said = thought && thought.reply !== 'numbers' && !thought.trouble ? thought : null
  const onTop = !!said && !said.below
  const letter = !!asked?.plan.steps.some((s) => s.kind === 'write')
  const clueless = !!asked?.plan.steps.some((s) => s.kind === 'missing' && s.topic === 'unknown')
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
  const picture = reads ? calm : switched ? live.spec : (told?.parts[part]?.picture ?? told?.parts.find((p) => p.picture)?.picture ?? usual)
  const still = !moving
  const ghost = !file && <Ghost gone={here} />
  const layout = told?.layout ?? (asked || scene === 'fix' ? 'split' : 'wide')
  const wait = <h1 className="wait">{ui('counting', lang).replace('#', format[lang].int(c?.items.n ?? FIRST.items))}</h1>
  const onPicture = useCallback((part: number, spec: PictureSpec) => setLive({ id, part, spec }), [id])

  return (
    <div className="app" data-layout={layout} data-scene={scene ?? 'asked'}>
      <a className="skip" href="#ask" onClick={(e) => (e.preventDefault(), document.getElementById('ask')?.focus())}>
        {ui('skip', lang)}
      </a>
      <Header />
      <main data-id={id}>
        {scene === 'line' ? (
          <Opening key="opening" lang={lang} n={c?.items.n ?? FIRST.items} problems={file && c ? count(c) : FIRST.problems} file={file} checked={!data || data.items.checks.length > 0} gaps={later && data?.notes ? later.gapsText(data.notes, lang) : ''} out={out} />
        ) : layout === 'wide' ? (
          <div className="head" key={`${id}:head`}>
            {told && later ? (
              <h1>
                <RichText text={told.parts[0].headline} />
              </h1>
            ) : (
              wait
            )}
          </div>
        ) : null}
        <Stage picture={picture} intro={file ? null : calm} hold={scene === 'line' ? 1100 : 200} swift={switched} hole={hole} onHere={() => setHere(true)} onOut={() => setOut(true)} onSpot={setSpot}>
          {ghost}
        </Stage>
        {reads && asked && later ? (
          <later.Reading question={asked.question} lang={asked.lang} />
        ) : !told || !later ? (
          layout === 'split' && (
            <div className="text">
              {asked && <p className="asked">{asked.question}</p>}
              {wait}
            </div>
          )
        ) : (
          scene !== 'line' && (
            <div className="text" key={`${id}:text`}>
              {asked && <p className="asked">{asked.question}</p>}
              {told.reading && !onTop && (
                <p className="reading">
                  {ui(asked?.by ? 'modelRead' : 'readAs', told.c.lang)}: {told.reading}
                </p>
              )}
              {asked && <later.Doubts show={asked} thought={thought} clueless={clueless} />}
              {onTop && <later.Said thought={said} lang={told.c.lang} evidence={!letter} />}
              {!(onTop && letter) &&
                told.parts.map((a, k) => (
                  <later.Part
                    key={k}
                    a={a}
                    c={told.c}
                    title={told.layout === 'wide' ? null : k || onTop ? 'h2' : 'h1'}
                    tour={playing}
                    still={still}
                    index={k}
                    onPicture={onPicture}
                    onSeen={told.parts.length > 1 ? () => store.state.part !== k && store.set({ part: k }) : undefined}
                  />
                ))}
              {clueless && asked && store.canAskModel() && <later.AskModel lang={asked.lang} />}
              {said && !onTop && <later.Said thought={said} lang={told.c.lang} evidence />}
              {asked && <Next asked={asked} questions={told.parts[told.parts.length - 1].next.slice(0, 4)} lang={told.c.lang} explain={!thought || (thought.reply === 'numbers' && !thought.trouble)} />}
            </div>
          )
        )}
      </main>
      <div className="hole" ref={hole}>
        {ghost}
      </div>
      {marked >= 0 && c && later && <later.ItemCard i={marked} spot={spot} />}
      <Floor told={told} typed={typed} ms={ms} />
      {failed && <p role="alert">{ui('failed', lang)}</p>}
      <Drop />
      {later && sheet?.kind === 'file' && <later.FileSheet files={sheet.files} />}
      {later && sheet?.kind === 'number' && c && <later.NumberSheet text={sheet.text} query={sheet.query} />}
      {later && sheet?.kind === 'privacy' && <later.PrivacySheet />}
      {later && sheet?.kind === 'author' && (
        <later.Sheet title={AUTHOR.name}>
          <later.AuthorCard lang={lang} full />
        </later.Sheet>
      )}
    </div>
  )
}

/** Dots drawn by the style sheet alone, where the crowd will walk. It is there from the first moment. */
const Ghost = ({ gone }: { gone: boolean }) => (
  <div className="ghost" data-gone={gone || undefined} aria-hidden="true">
    <i />
  </div>
)

/** Counted answers can be put into simple words; what is said in words already cannot. */
const COUNTED = ['about', 'write', 'define', 'missing', 'item', 'example']

function Next({ asked, questions, lang, explain }: { asked: Asked; questions: string[]; lang: Lang; explain: boolean }) {
  const store = useStore()
  const simple = explain && store.canThink() && (asked.sure || asked.by === 'model') && !asked.plan.steps.every((s) => COUNTED.includes(s.kind))
  if (!questions.length && !simple) return null
  return (
    <nav className="next" aria-label={ui('next', lang)}>
      {questions.map((q) => (
        <Ask key={q} question={q} />
      ))}
      {simple && (
        <button type="button" onClick={() => store.explain()}>
          {ui('simply', lang)} <small>{ui('withAi', lang)}</small>
        </button>
      )}
    </nav>
  )
}

const count = (c: Ctx) => share(c.items, 'problem').hit
