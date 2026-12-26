// Who made this, and how to reach them.

import { say } from '../answer/words.ts'
import { AUTHOR } from '../author.ts'
import type { Lang } from '../text/format.ts'
import { ui } from '../text/ui.ts'
import { useStore } from './store.ts'

export function AuthorCard({ lang, full }: { lang: Lang; full?: boolean }) {
  const store = useStore()
  return (
    <address className="author">
      <p>
        {say(AUTHOR.study, lang)}.
        <br />
        {say(AUTHOR.wants, lang)}. {say(AUTHOR.when, lang)}.
      </p>
      {full && (
        <dl>
          {AUTHOR.facts.map(([what, value]) => (
            <div key={what[0]}>
              <dt>{say(what, lang)}</dt>
              <dd>{say(value, lang)}</dd>
            </div>
          ))}
        </dl>
      )}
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
          <a href={AUTHOR.repo}>{lang === 'de' ? 'Code und Methode' : 'Code and method'}</a>
        </li>
        <li>
          <button type="button" onClick={() => store.open({ kind: 'privacy' })}>
            {ui('privacy', lang)}
          </button>
        </li>
      </ul>
    </address>
  )
}
