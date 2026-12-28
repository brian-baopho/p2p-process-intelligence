// Who made this and where the data comes from, in one place.

import type { Pair } from './answer/words.ts'

/** The page of the public data set. */
export const DATA = 'https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1'

export const AUTHOR = {
  name: 'Pho Duc Gia Bao',
  email: 'brian.baopho@gmail.com',
  linkedin: 'https://www.linkedin.com/in/brian-baopho/',
  github: 'https://github.com/brian-baopho',
  repo: 'https://github.com/brian-baopho/p2p-process-intelligence',
  /** The address of the published Power BI report, once there is one. */
  powerBi: '',
  study: ['M.Sc. International Information Systems, FAU Erlangen-Nürnberg', 'M.Sc. International Information Systems, FAU Erlangen-Nürnberg'] as Pair,
  wants: [
    'Looking for a working student job in data analysis, BI, purchasing and supply chain, or ERP',
    'Sucht eine Stelle als Werkstudent in Datenanalyse, BI, Einkauf und Supply Chain oder ERP',
  ] as Pair,
  when: ['Available now, up to 20 hours a week', 'Ab sofort, bis zu 20 Stunden pro Woche'] as Pair,
  facts: [
    [
      ['Tools', 'Werkzeuge'],
      ['Python, SQL, DuckDB, dbt, Power BI, BPMN, process mining, Git', 'Python, SQL, DuckDB, dbt, Power BI, BPMN, Process Mining, Git'],
    ],
    [
      ['Experience', 'Erfahrung'],
      [
        'SQL and Excel at LPBank, Power BI in a student organisation, partnership and sales lead in student organisations',
        'SQL und Excel bei der LPBank, Power BI in einer Studierendenorganisation, Leitung für Partnerschaften und Vertrieb in Studierendenorganisationen',
      ],
    ],
    [
      ['Degree', 'Abschluss'],
      ['B.A. Industrial Management, HCMUT, final grade "excellent", rank 4 of 69', 'B.A. Industrial Management, HCMUT, Gesamturteil „Excellent“, Platz 4 von 69'],
    ],
    [
      ['Languages', 'Sprachen'],
      ['English C1 (IELTS 8.0), German A2 and learning', 'Englisch C1 (IELTS 8.0), Deutsch A2, lernt weiter'],
    ],
  ] as [Pair, Pair][],
}
