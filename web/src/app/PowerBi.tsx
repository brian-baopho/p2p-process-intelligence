// The Power BI report: get it, open it, and read its measures.

import { AUTHOR } from '../author.ts'
import { MEASURES } from '../story/model.ts'
import type { Lang } from '../text/format.ts'
import { ui } from '../text/ui.ts'
import { Code } from './Number.tsx'

export function PowerBi({ lang }: { lang: Lang }) {
  const de = lang === 'de'
  return (
    <div className="powerbi">
      <p className="doors">
        <a className="solid" href="power-bi.zip" download="P2P-Process-Intelligence-Power-BI.zip">
          {ui('getReport', lang)}
        </a>
        {AUTHOR.powerBi && <a href={AUTHOR.powerBi}>{ui('liveReport', lang)}</a>}
        <a href={`${AUTHOR.repo}/tree/main/powerbi`}>{ui('onGithub', lang)}</a>
      </p>
      <details>
        <summary>{de ? 'So öffnen Sie ihn' : 'How to open it'}</summary>
        <ol>
          <li>{de ? 'Power BI Desktop läuft unter Windows.' : 'Power BI Desktop runs on Windows.'}</li>
          <li>{de ? 'Datei entpacken und „P2P Process Intelligence.pbip“ öffnen.' : 'Unpack the file and open “P2P Process Intelligence.pbip”.'}</li>
          <li>{de ? '„Aktualisieren“ drücken. Die Daten kommen von GitHub, Anmeldung: Anonym.' : 'Press “Refresh”. The data comes from GitHub, sign in as: Anonymous.'}</li>
        </ol>
      </details>
      <details>
        <summary>{de ? `Die ${MEASURES.length} Kennzahlen in DAX` : `The ${MEASURES.length} measures in DAX`}</summary>
        {MEASURES.map((m) => (
          <Code key={m.name} label={m.name} text={`${m.name} =\n${m.dax}`} />
        ))}
      </details>
      <details>
        <summary>{de ? 'Wie er geprüft ist' : 'How it is checked'}</summary>
        <p>
          {de
            ? 'Automatische Tests berechnen die Kennzahlen aus den Tabellen des Berichts und vergleichen sie mit den offiziellen Zahlen, mit und ohne Filter. Im Bericht macht die Seite „Check“ denselben Vergleich in Power BI selbst.'
            : 'Automated tests calculate the measures from the tables of the report and compare them with the official numbers, with and without filters. In the report, the page “Check” makes the same comparison in Power BI itself.'}
        </p>
      </details>
    </div>
  )
}
