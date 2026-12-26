// Everything the visitor sees of the language model: the question before anything is sent, the
// waiting, the text with its checked numbers, and what happens when it does not work.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MODEL } from '../ai/model.ts'
import type { Written } from '../ai/write.ts'
import { AUTHOR } from '../author.ts'
import { asWritten } from '../question/normal.ts'
import type { Lang } from '../text/format.ts'
import { plain } from '../text/rich.ts'
import { ui } from '../text/ui.ts'
import { Letter } from './Answer.tsx'
import { RichText } from './Rich.tsx'
import { Sheet } from './Sheet.tsx'
import { useApp, useStore, type Asked, type Thought } from './store.ts'

/** Before the first question leaves the device. The answer is kept. */
export function MayI({ done }: { done(): void }) {
  const store = useStore()
  const { lang, pending } = useApp()
  const yes = useRef<HTMLButtonElement>(null)
  useEffect(() => yes.current?.focus(), [])
  const say = (x: boolean) => {
    store.decide(x)
    done()
  }
  return (
    <section
      className="may"
      aria-labelledby="may"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        store.set({ pending: null })
        document.getElementById('ask')?.focus()
      }}
    >
      <h2 id="may">{ui('mayTitle', lang)}</h2>
      <p>{ui(pending?.writes ? 'mayWrite' : 'mayRead', lang)}</p>
      <p>
        <button type="button" className="solid" ref={yes} onClick={() => say(true)}>
          {ui('mayYes', lang)}
        </button>
        <button type="button" className="plain" onClick={() => say(false)}>
          {ui('mayNo', lang)}
        </button>
        <button type="button" className="plain" onClick={() => store.open({ kind: 'privacy' })}>
          {ui('mayMore', lang)}
        </button>
      </p>
    </section>
  )
}

export function Reading({ question, lang }: { question: string; lang: Lang }) {
  const store = useStore()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="text">
      <p className="asked">{question}</p>
      <p className="busy" role="status">
        {ui(slow ? 'modelSlow' : 'modelReads', lang)}
        <i className="walk" />
      </p>
      {slow && (
        <p className="doubt">
          <button type="button" className="plain" onClick={() => store.giveUp()}>
            {ui('giveUp', lang)}
          </button>
        </p>
      )}
    </div>
  )
}

const left = (w: Written | undefined, lang: Lang) => (w?.cut ? ` ${ui(w.cut === 1 ? 'cutOne' : 'cutTwo', lang)}` : '')

/** An explanation or an ordered text, sentence by sentence as it passes the check. */
export function Said({ thought, lang, evidence }: { thought: Thought; lang: Lang; evidence: boolean }) {
  const { now, reply, written, below } = thought
  const writing = now === 'writing'
  const lead = written?.lead ?? []
  const size = plain(lead).length > 105 ? 'long' : undefined
  const waits = (
    <span className="busy">
      {ui('modelWrites', lang)}
      <i className="walk" />
    </span>
  )
  return (
    <section className="said" aria-live="polite" aria-busy={writing} data-below={below || undefined}>
      {reply === 'text' ? (
        <>
          <h1>{written?.text.length ? ui('draft', lang) : waits}</h1>
          {!!written?.text.length && <Letter text={written.text} lang={lang} ready={!writing} />}
        </>
      ) : (
        <>
          {below ? <p className="lead">{lead.length ? <RichText text={lead} /> : waits}</p> : <h1 className={size}>{lead.length ? <RichText text={lead} /> : waits}</h1>}
          {written?.text.map((p, k) => (
            <p key={k}>
              <RichText text={p} />
            </p>
          ))}
        </>
      )}
      {now === 'done' && (
        <p className="note">
          {ui(evidence && !below ? 'writtenBelow' : 'writtenHere', lang)}
          {left(written, lang)}
        </p>
      )}
    </section>
  )
}

/** Why the app answers alone, and which words it left out. `clueless`: there is no answer at all. */
export function Doubts({ show, thought, clueless }: { show: Asked; thought: Thought | null; clueless: boolean }) {
  const store = useStore()
  const { lang } = show
  const { trouble } = thought ?? {}
  if (trouble) {
    const own = show.plan.steps.some((s) => s.kind === 'write')
    const text = thought!.reply === 'numbers' ? ui(trouble === 'limit' ? 'troubleLimit' : trouble === 'unread' ? 'troubleUnread' : 'troubleAway', lang) : `${ui(trouble === 'limit' ? 'troubleLimit' : trouble === 'useless' ? 'troubleUseless' : 'troubleText', lang)} ${ui(own ? 'troubleOwnDraft' : 'troubleEvidence', lang)}`
    return <p className="doubt">{text}</p>
  }
  if (show.known || clueless) return null
  const lost = asWritten(show.question, show.lost)
  const can = store.canAskModel()
  if (!lost.length && !can) return null
  const [before, after] = ui('lost', lang).split('{}')
  return (
    <p className="doubt">
      {lost.length > 0 && (
        <>
          {before}
          {lost.slice(0, 4).join(', ')}
          {after}{' '}
        </>
      )}
      {can && (
        <button type="button" className="plain" onClick={() => store.askModel()}>
          {ui('askModel', lang)}
        </button>
      )}
    </p>
  )
}

/** The app has no idea what was meant, but a language model might. */
export function AskModel({ lang }: { lang: Lang }) {
  const store = useStore()
  return (
    <p className="askmodel">
      <button type="button" className="solid" onClick={() => store.askModel()}>
        {ui('askModelShort', lang)}
      </button>
      <span>{ui('mayShort', lang)}</span>
    </p>
  )
}

export function Switch({ on, onChange, children }: { on: boolean; onChange(on: boolean): void; children: ReactNode }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <i />
      <span>{children}</span>
    </button>
  )
}

export function PrivacySheet() {
  const store = useStore()
  const { lang, ai } = useApp()
  const de = lang === 'de'
  return (
    <Sheet title={ui('privacy', lang)}>
      <h3>{de ? 'Fragen' : 'Questions'}</h3>
      {ai === 'none' ? (
        <p>{de ? 'Die App beantwortet alle Fragen auf Ihrem Gerät. Gesendet wird nichts.' : 'The app answers all questions on your device. Nothing is sent.'}</p>
      ) : (
        <>
          <p>
            {de
              ? `Fragen, die sie kennt, beantwortet die App auf Ihrem Gerät. Bei allen anderen hilft ${MODEL.name}, ein offenes KI-Modell von ${MODEL.maker}, das bei ${MODEL.host} läuft, aber erst, wenn Sie es erlauben.`
              : `Questions it knows are answered on your device. With all others ${MODEL.name} helps, an open AI model by ${MODEL.maker} that runs at ${MODEL.host}, but only once you allow it.`}
          </p>
          <p>
            {de
              ? `${MODEL.name} bekommt dann den Wortlaut Ihrer Frage, die Frage davor und die Zahlen, die die App gezählt hat. ${MODEL.host} speichert solche Fragen nach eigener Aussage nicht und trainiert nicht damit. Auch die App führt keine Liste.`
              : `${MODEL.name} then gets the words of your question, the question before it and the numbers the app has counted. ${MODEL.host} says it neither stores such questions nor trains with them. The app keeps no list of questions either.`}
          </p>
          <Switch on={ai === 'on'} onChange={(on) => store.setAi(on ? 'on' : 'off')}>
            {ui('switch', lang)}
          </Switch>
        </>
      )}
      <h3>{de ? 'Dateien' : 'Files'}</h3>
      <p>
        {de
          ? 'Eine eigene Datei wird nur in Ihrem Browser gelesen und nie gesendet. Solange sie geöffnet ist, geht auch keine Frage hinaus. Mit dem Tab ist alles wieder weg.'
          : 'A file of your own is only read in your browser and never sent. While it is open, no question leaves your device either. When you close the tab, it is all gone.'}
      </p>
      <h3>{de ? 'Besuch dieser Seite' : 'Visiting this page'}</h3>
      <p>
        {de
          ? 'Es gibt kein Konto, keine Cookies und kein Tracking. Ihr Browser merkt sich nur Sprache, Farben und den Schalter oben. Wie jeder Webserver sieht auch dieser hier Ihre IP-Adresse; er steht bei Google Cloud in Frankfurt, wo solche technischen Protokolle nach 30 Tagen gelöscht werden.'
          : 'There is no account, no cookie and no tracking. Your browser only remembers the language, the colours and the switch above. Like any web server, this one sees your IP address; it runs at Google Cloud in Frankfurt, where such technical logs are deleted after 30 days.'}
      </p>
      <h3>{de ? 'Menschen in den Daten' : 'People in the data'}</h3>
      <p>
        {de
          ? 'Der öffentliche Datensatz ist anonymisiert. Die App zeigt nie, was eine einzelne Person getan hat, auch nicht in Ihrer eigenen Datei. Solche Auswertungen brauchen in Deutschland in der Regel die Zustimmung des Betriebsrats.'
          : 'The public data set is anonymised. The app never shows what a single person did, not even in your own file. In Germany, such reports usually need the works council.'}
      </p>
      <p className="note">
        {de ? 'Verantwortlich' : 'Responsible'}: {AUTHOR.name}, <a href={`mailto:${AUTHOR.email}`}>{AUTHOR.email}</a>
      </p>
    </Sheet>
  )
}
