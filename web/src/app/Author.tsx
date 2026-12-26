// Who made this, and how to reach them.

import { say } from '../answer/words.ts'
import { AUTHOR, DATA } from '../author.ts'
import type { Lang } from '../text/format.ts'
import { ui } from '../text/ui.ts'
import { useStore } from './store.ts'

/** `brief` leaves out what the text above has already said; `full` adds the details. */
export function AuthorCard({ lang, full, brief }: { lang: Lang; full?: boolean; brief?: boolean }) {
  const store = useStore()
  const de = lang === 'de'
  return (
    <address className="author">
      {!brief && (
        <p>
          {say(AUTHOR.study, lang)}.
          <br />
          {say(AUTHOR.wants, lang)}. {say(AUTHOR.when, lang)}.
        </p>
      )}
      {/* The way to reach them comes first; whoever wants to know more reads on. */}
      <ul>
        <li>
          <a href={`mailto:${AUTHOR.email}`}>{AUTHOR.email}</a>
        </li>
        <li>
          <a href={AUTHOR.linkedin}>LinkedIn</a>
        </li>
        <li>
          <a href={AUTHOR.github}>GitHub</a>
        </li>
        <li>
          <a href={AUTHOR.repo}>{de ? 'Code und Methode' : 'Code and method'}</a>
        </li>
        <li>
          <button type="button" onClick={() => store.open({ kind: 'privacy' })}>
            {ui('privacy', lang)}
          </button>
        </li>
      </ul>
      {full && (
        <dl>
          {AUTHOR.facts.map(([what, value]) => (
            <div key={what[0]}>
              <dt>{say(what, lang)}</dt>
              <dd>{say(value, lang)}</dd>
            </div>
          ))}
          <div>
            <dt>{de ? 'Diese App' : 'This app'}</dt>
            <dd>
              {de
                ? 'P2P heißt Purchase-to-Pay: der Weg eines Einkaufs von der Bestellung bis zur Zahlung. Die App verfolgt jede Position, die ein Farbenhersteller 2018 bestellt hat.'
                : 'P2P means purchase-to-pay: the way of a purchase from the order to the payment. The app follows every item that a paint company ordered in 2018.'}{' '}
              <a href={DATA}>{de ? 'Öffentliche Daten: BPI Challenge 2019, B. F. van Dongen, CC BY 4.0' : 'Public data: BPI Challenge 2019, B. F. van Dongen, CC BY 4.0'}</a>
            </dd>
          </div>
        </dl>
      )}
    </address>
  )
}
