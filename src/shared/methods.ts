// The analysis method a project is set up for. Cadenza serves several
// methods whose tools differ; showing them all to a first-year student
// doing one of them is mostly noise. A project chooses its method when it
// is created (and can change it later): the interface then shows the tools
// that method uses (see the renderer's lib/methods.ts), and the project gets
// the note types it needs. Changing method hides and shows; it never
// deletes. Projects made before methods existed are "free": everything.

import { nanoid } from 'nanoid'
import type { NoteCategoryDef, ProjectData } from './types'
import { STATEMENT_CATEGORY_COLOR, STATEMENT_CATEGORY_NAME } from './ipaStatements'

export type Method = 'thematic' | 'ipa' | 'aqa' | 'free'

export const METHODS: Method[] = ['thematic', 'ipa', 'aqa', 'free']

export function projectMethod(data: Pick<ProjectData, 'method'>): Method {
  return data.method ?? 'free'
}

const EXPLORATORY = [
  { name: 'Note Descriptive', color: '#22c55e' },
  { name: 'Note Linguistique', color: '#3b82f6' },
  { name: 'Note Conceptuelle', color: '#ef4444' }
]

/** The note types each method works with (names are data, in French like
 * the rest of the seeded catalog; the student can rename them). */
export const METHOD_NOTE_TYPES: Record<Method, Array<{ name: string; color: string }>> = {
  // Reflexive thematic analysis: a reflexive journal, memo by memo.
  thematic: [{ name: 'Note réflexive', color: '#0ea5e9' }],
  // IPA: exploratory comments of three kinds, and experiential statements.
  ipa: [...EXPLORATORY, { name: STATEMENT_CATEGORY_NAME, color: STATEMENT_CATEGORY_COLOR }],
  // AQA: question-and-answer notes need no type.
  aqa: [],
  free: [...EXPLORATORY, { name: STATEMENT_CATEGORY_NAME, color: STATEMENT_CATEGORY_COLOR }]
}

function sameName(a: string, b: string): boolean {
  const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  return fold(a) === fold(b)
}

/** Sets a project's method: the note types it uses are added if missing
 * (none removed), and a project not yet numbering its transcripts starts
 * with line numbers for IPA (its tables cite lines) and paragraph numbers
 * for AQA. */
export function applyMethod(data: ProjectData, method: Method): ProjectData {
  const now = new Date().toISOString()
  const missing: NoteCategoryDef[] = METHOD_NOTE_TYPES[method]
    .filter((type) => !data.noteCategories.some((c) => sameName(c.name, type.name)))
    .map((type) => ({ id: nanoid(), name: type.name, color: type.color, createdAt: now }))
  const numbering =
    data.numbering ?? (method === 'ipa' ? 'line' : method === 'aqa' ? 'paragraph' : undefined)
  return {
    ...data,
    method,
    noteCategories: [...data.noteCategories, ...missing],
    ...(numbering ? { numbering } : {})
  }
}
