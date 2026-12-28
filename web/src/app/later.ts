// Everything the first screen can do without: understanding questions, finding answers, the other
// scenes and all sheets. It comes in one piece, right after the crowd has appeared, so a phone on
// a slow connection does not have to wait for it.

export { heardAs, readPlan } from '../ai/plan.ts'
export { factsOf, read as readText } from '../ai/write.ts'
export { needsOf, tell } from '../answer/answer.ts'
export { readingOf } from '../answer/reading.ts'
export { isKnown } from '../question/known.ts'
export { languageOf } from '../question/language.ts'
export { normal } from '../question/normal.ts'
export { leanOn, understand } from '../question/understand.ts'
export { kpis } from '../story/board.ts'
export { scene } from '../story/scenes.ts'
export { gapsText } from '../text/file.ts'
export { Part } from './Answer.tsx'
export { AuthorCard } from './Author.tsx'
export { FileSheet } from './File.tsx'
export { ItemCard, ItemHint } from './Item.tsx'
export { LensPanel } from './Lens.tsx'
export { AskModel, Doubts, MayI, PrivacySheet, Reading, Said } from './Model.tsx'
export { Kpis } from './Kpis.tsx'
export { NumberSheet, RecountSheet } from './Number.tsx'
export { Sheet } from './Sheet.tsx'
