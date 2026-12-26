// Opens the dropped files: reads them into tables, finds out what they are, and builds the items
// as often as the visitor changes an answer. Runs in the worker, or in the page without one.

import { orderOf } from './ask.ts'
import { build } from './build.ts'
import { FIELDS, FileError, type Answers, type ColumnMap, type FileKind, type OpenFiles } from './contract.ts'
import { detect, type Detected, type Part, type Where } from './detect.ts'
import { read } from './read.ts'
import { close, type Table } from './table.ts'

export const openHere: OpenFiles = async (files, onProgress) => {
  if (!files.length) throw new FileError('empty')
  const size = files.reduce((n, f) => n + f.size, 0)
  let seen = 0
  const progress = (bytes: number) => bytes && onProgress?.(Math.min(1, (seen += bytes) / size))
  let tables: Table[] = []
  try {
    for (const file of files) await read(file, tables, progress)
    // Not every byte of a workbook has to be read.
    progress(size - seen)
    tables.forEach(close)
  } catch (e) {
    throw tooLarge(e)
  }
  if (!tables.length) throw new FileError('noTable', files[0].name)
  const found = detect(tables, files[0].name)
  return {
    inspection: found.inspection,
    build: async (answers = {}) => {
      try {
        return answer(tables, found, answers)
      } catch (e) {
        throw tooLarge(e)
      }
    },
    close: () => {
      tables = []
    },
  }
}

/** The browser refuses arrays that do not fit into memory with a RangeError. */
const tooLarge = (e: unknown) => (e instanceof RangeError && /alloc|length|size/i.test(e.message) ? new FileError('tooLarge') : e)

function answer(tables: Table[], first: Detected, answers: Answers) {
  const { chosen = {}, dateOrder = chosen.dateOrder } = answers
  const kind = answers.kind ?? (chosen.kind as FileKind | undefined) ?? first.inspection.kind
  const { parts, inspection } = kind === first.inspection.kind ? first : detect(tables, first.inspection.name, kind)
  const map: ColumnMap = { ...(answers.map ?? inspection.map) }
  for (const field of FIELDS) {
    const value = chosen[field]
    if (value === undefined) continue
    if (value === '') delete map[field]
    else map[field] = +value
  }
  const own = parts.map((part, k) => withMap(part, map, inspection.map, k === 0))
  const order = dateOrder ?? orderOf(own).proven ?? inspection.questions.find((q) => q.about === 'dateOrder')?.options[0].value ?? 'dmy'
  return build(own, order === 'mdy' ? 'mdy' : 'dmy', tables.length)
}

/** Hands each table its share of the visitor's choice. What the visitor cannot see stays as detected. */
function withMap(part: Part, map: ColumnMap, before: ColumnMap, main: boolean): Part {
  if (!main && (part.kind !== 'items' || part.more)) return part
  const own: Where = { ...part.map }
  for (const field of FIELDS) {
    // The number that links a further table to the main one is not for choosing.
    if (!main && (field === 'order' || field === 'item')) continue
    const c = map[field] === undefined ? -1 : map[field] - part.first
    if (c >= 0 && c < part.table.columns.length) own[field] = c
    else if (main || before[field] !== map[field]) delete own[field]
  }
  return { ...part, map: own }
}
