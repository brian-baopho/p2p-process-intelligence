// The page: a header, the stage with the crowd, the text of the scene or answer, and the floor.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { linePicture } from '../answer/kit.ts'
import type { Ctx, PictureSpec } from '../answer/types.ts'
import { share } from '../engine/measure.ts'
import type { Filter } from '../engine/select.ts'
import { FIRST } from '../story/opening.ts'
import { format, type Lang } from '../text/format.ts'
import { named } from '../text/names.ts'
import { ui } from '../text/ui.ts'
import { AUTHOR } from '../author.ts'
import { Drop } from './Drop.tsx'
import { Floor } from './Floor.tsx'
import { Header } from './Header.tsx'
import { Opening } from './Opening.tsx'
import { Ask, RichText, Source, Speech } from './Rich.tsx'
import { Stage } from './Stage.tsx'
import { Strip } from './Strip.tsx'
import { useStory } from './story.ts'
import { useApp, useStore, type Asked } from './store.ts'

export function App() {
  const store = useStore()
  const { lang, theme, data, show, lens, playing, moving, sheet, part, marked, failed, thought, later } = useApp()
  const c = store.ctx()
  const told = store.told()
  const ms = useStory(told)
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

  // Arrow keys and swipes turn the pages of the story, and so does scrolling on at its end.
  useEffect(() => {
    if (!scene) return
    const turn = (by: number) => {
      const next = store.beside(scene, by)
      if (!next) return
      store.set({ playing: false })
      store.go(next)
    }
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog, [tabindex]'))) return
      if (e.key === 'ArrowRight') turn(1)
      if (e.key === 'ArrowLeft') turn(-1)
    }
    const swipe = (e: Event) => turn((e as CustomEvent<number>).detail)
    const page = document.documentElement
    const inPage = (e: Event) => e.target instanceof Element && !e.target.closest('dialog, .floor, .item, .scroll, .table')
    const atEnd = () => page.scrollTop + innerHeight >= page.scrollHeight - 3
    let from: { x: number; y: number } | null = null
    const down = (e: TouchEvent) => (from = e.touches.length === 1 && inPage(e) && atEnd() ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null)
    const up = (e: TouchEvent) => {
      const t = e.changedTouches[0]
      if (from && from.y - t.clientY > 60 && Math.abs(from.x - t.clientX) < 60) turn(1)
      from = null
    }
    // One movement of the wheel is one step, however long it rolls on; and it has to begin at the end,
    // where the page has stood for a moment. The browser may already have scrolled when it reports the
    // wheel, so the last known place counts as well.
    let last = -1e9
    let turned = -1e9
    let sum = 0
    let end = 0
    let top = page.scrollTop
    let moved = -1e9
    const scroll = () => {
      top = page.scrollTop
      moved = performance.now()
    }
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !inPage(e)) return
      if (e.timeStamp - Math.max(last, turned + 500) > 220) {
        sum = 0
        const stood = page.scrollTop === top && e.timeStamp - moved > 450
        end = !stood ? 0 : atEnd() && e.deltaY > 0 ? 1 : top <= 0 && e.deltaY < 0 ? -1 : 0
      }
      last = e.timeStamp
      sum += e.deltaY
      if (!end || sum * end < 90) return
      turn(end)
      turned = e.timeStamp
      end = 0
    }
    addEventListener('keydown', key)
    addEventListener('swipe', swipe)
    addEventListener('touchstart', down, { passive: true })
    addEventListener('touchend', up, { passive: true })
    addEventListener('wheel', wheel, { passive: true })
    addEventListener('scroll', scroll, { passive: true })
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('swipe', swipe)
      removeEventListener('touchstart', down)
      removeEventListener('touchend', up)
      removeEventListener('wheel', wheel)
      removeEventListener('scroll', scroll)
    }
  }, [scene, store])

  const calm = useMemo(() => (c ? linePicture(c, { out: false }) : null), [c])
  /** The page stays and only what a visitor has set on it changes: the crowd goes there straight away. */
  const page = useRef({ id: '', part: 0 })
  const same = page.current.id === id && page.current.part === part
  useEffect(() => {
    page.current = { id, part }
  }, [id, part])
  const switched = live !== null && live.id === id && live.part === part
  /** An answer without a picture of its own leaves the crowd on its way. */
  const usual = useMemo(() => (told ? linePicture(told.c) : null), [told])
  /** While the model reads, the picture from before stays, a little faded. */
  const before = useRef<PictureSpec | null>(null)
  const picture = reads ? (before.current ?? calm) : switched ? live.spec : (told?.parts[part]?.picture ?? told?.parts.find((p) => p.picture)?.picture ?? usual)
  useEffect(() => {
    before.current = picture
  }, [picture])
  const still = !moving
  /** The first page stands there at once; the words of every later one wait for the crowd to leave. */
  const first = useRef(id)
  const turned = useRef(false)
  if (id !== first.current) turned.current = true
  /** Some pictures cannot be read below a certain height; the page then grows with them. */
  const tall = picture?.needs?.(hole.current?.clientWidth || innerWidth - 60, innerWidth < 760)
  const ghost = !file && <Ghost gone={here} />
  // An answer that is a whole view, or a picture too tall to stand above the text on a phone, gets the page to itself.
  const alone = !!asked && told?.parts.length === 1 && !reads && (asked.plan.steps[0]?.kind === 'view' || (innerWidth < 760 && (tall ?? 0) > 340))
  // On a phone only the switches need their picture in sight; a long text to read gets the room.
  const read = !!scene && scene !== 'fix' && scene !== 'line' && innerWidth < 760
  const layout = alone || read ? 'wide' : told?.layout ?? (asked || scene === 'fix' ? 'split' : 'wide')
  const wait = <h1 className="wait">{ui('counting', lang).replace('#', format[lang].int(c?.items.n ?? FIRST.items))}</h1>
  // While the story runs, nothing else asks for attention. The row of views comes as soon as somebody
  // takes over, but not under a finger that is still down: what it touches must not move away.
  const [alive, setAlive] = useState(!playing)
  useEffect(() => {
    if (playing) return setAlive(false)
    const timer = window.setTimeout(() => setAlive(true), 400)
    return () => clearTimeout(timer)
  }, [playing])
  const onPicture = useCallback((part: number, spec: PictureSpec) => setLive({ id, part, spec }), [id])

  return (
    <div className="app" data-layout={layout} data-scene={scene ?? 'asked'} data-turned={turned.current || undefined} data-reads={reads || undefined} style={tall ? ({ '--needs': `${tall}px` } as object) : undefined}>
      <a className="skip" href="#ask" onClick={(e) => (e.preventDefault(), document.getElementById('ask')?.focus())}>
        {ui('skip', lang)}
      </a>
      <Header />
      {alive && <Strip />}
      <Speech value={told?.c.lang ?? lang}>
      <main data-id={id}>
        {scene === 'line' ? (
          <Opening key="opening" lang={lang} n={c?.items.n ?? FIRST.items} problems={(file || lens.length) && c ? count(c) : FIRST.problems} file={file} checked={!data || data.items.checks.length > 0} gaps={later && data?.notes ? later.gapsText(data.notes, lang) : ''} lens={c?.lens ?? NONE} out={out} />
        ) : layout === 'wide' ? (
          <div className="head" key={`${id}:head`}>
            {told && later ? (
              <>
                {asked && <p className="asked">{asked.question}</p>}
                <h1>
                  <RichText text={told.parts[0].headline} />
                </h1>
                {told.parts[0].kpis && <later.Kpis list={told.parts[0].kpis} c={told.c} />}
              </>
            ) : later && store.ready() ? null : (
              wait
            )}
          </div>
        ) : null}
        <Stage picture={picture} index={(told?.c ?? c)?.index} intro={file ? null : calm} hold={scene === 'line' ? 1100 : 200} swift={switched || same} hole={hole} onHere={() => setHere(true)} onOut={() => setOut(true)} onSpot={setSpot}>
          {ghost}
        </Stage>
        {reads && asked && later ? (
          <later.Reading question={asked.question} lang={asked.lang} />
        ) : scene && scene !== 'line' && later && !told && store.ready() ? (
          <Empty none={!c?.items.n} lang={lang} />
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
              {asked && !alone && <p className="asked">{asked.question}</p>}
              {told.reading && !onTop && (
                <p className="reading">
                  {ui(asked?.by ? 'modelRead' : 'readAs', told.c.lang)}: {named(told.reading, told.c.lang, false)}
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
                    title={layout === 'wide' ? null : k || onTop ? 'h2' : 'h1'}
                    tour={playing}
                    still={still}
                    index={k}
                    onPicture={onPicture}
                    onSeen={told.parts.length > 1 ? () => store.state.part !== k && store.set({ part: k }) : undefined}
                  />
                ))}
              {clueless && asked && store.canAskModel() && <later.AskModel lang={asked.lang} />}
              {said && !onTop && <later.Said thought={said} lang={told.c.lang} evidence />}
              {/* What one would ask at this point of the story; it also shows that one can. */}
              {scene && scene !== 'author' && told.parts[0].next[0] && (
                <p className="dig">
                  <Ask question={told.parts[0].next[0]} />
                </p>
              )}
              {asked && <Next asked={asked} questions={told.parts[told.parts.length - 1].next.slice(0, 4)} lang={told.c.lang} explain={!thought || (thought.reply === 'numbers' && !thought.trouble)} />}
              <Source />
            </div>
          )
        )}
      </main>
      </Speech>
      <div className="hole" ref={hole}>
        {ghost}
      </div>
      {marked >= 0 && c && later && <later.ItemCard i={marked} spot={spot} />}
      <Floor told={told} ms={ms} />
      {failed && <p role="alert">{ui('failed', lang)}</p>}
      <Drop />
      {later && sheet?.kind === 'file' && <later.FileSheet files={sheet.files} />}
      {later && sheet?.kind === 'number' && c && <later.NumberSheet text={sheet.text} query={sheet.query} />}
      {later && sheet?.kind === 'recount' && c && <later.RecountSheet text={sheet.text} fixes={sheet.fixes} />}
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

/** A part of the company can be too small for a view, or hold nothing at all. */
function Empty({ none, lang }: { none: boolean; lang: Lang }) {
  const store = useStore()
  return (
    <div className="text">
      <h1>{ui(none ? 'lensEmpty' : 'partEmpty', lang)}</h1>
      {store.state.lens.length > 0 && (
        <p>
          <button type="button" className="solid" onClick={() => store.look([])}>
            {ui('lensAll', lang)}
          </button>
        </p>
      )}
    </div>
  )
}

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

const NONE: Filter = []
const count = (c: Ctx) => share(c.items, 'problem').hit
