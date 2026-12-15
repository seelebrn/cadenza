// The analysis method a project is set up for. Cadenza serves several
// methods whose tools differ; showing them all to a first-year student
// doing one of them is mostly noise. A project chooses its method when it
// is created (and can change it later): the interface then shows the tools
// that method uses (see the renderer's lib/methods.ts), and the project gets
// the note types it needs. Changing method hides and shows; it never
// deletes. Projects made before methods existed are "free": everything.

import { nanoid } from 'nanoid'
import type { CategoryRecord, NoteCategoryDef, ProjectData } from './types'
import { isStatementCategory, STATEMENT_CATEGORY_COLOR, STATEMENT_CATEGORY_NAME } from './ipaStatements'

export type Method = 'thematic' | 'ipa' | 'aqa' | 'kaufmann' | 'free'

export const METHODS: Method[] = ['thematic', 'ipa', 'aqa', 'kaufmann', 'free']

export function projectMethod(data: Pick<ProjectData, 'method'>): Method {
  return data.method ?? 'free'
}

// A reflexive journal: every method asks the researcher to keep track of
// their own position and decisions.
const REFLEXIVE = { name: 'Note réflexive', color: '#0ea5e9' }

const EXPLORATORY = [
  { name: 'Note Descriptive', color: '#22c55e' },
  { name: 'Note Linguistique', color: '#3b82f6' },
  { name: 'Note Conceptuelle', color: '#ef4444' }
]

/** The note types each method works with (names are data, in French like
 * the rest of the seeded catalog; the student can rename them). */
export const METHOD_NOTE_TYPES: Record<Method, Array<{ name: string; color: string }>> = {
  // Reflexive thematic analysis: a reflexive journal, memo by memo.
  thematic: [REFLEXIVE],
  // IPA: exploratory comments of three kinds, experiential statements, and the journal.
  ipa: [...EXPLORATORY, { name: STATEMENT_CATEGORY_NAME, color: STATEMENT_CATEGORY_COLOR }, REFLEXIVE],
  // AQA: question-and-answer notes need no type; the journal does.
  aqa: [REFLEXIVE],
  // The comprehensive interview: interpretive sheets (fiches) case by case, and the journal.
  kaufmann: [{ name: 'Fiche interprétative', color: '#d97706' }, REFLEXIVE],
  free: [...EXPLORATORY, { name: STATEMENT_CATEGORY_NAME, color: STATEMENT_CATEGORY_COLOR }, REFLEXIVE]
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
  const next: ProjectData = {
    ...data,
    method,
    noteCategories: [...data.noteCategories, ...missing],
    ...(numbering ? { numbering } : {})
  }
  return method === 'ipa' ? ensureInterviewFolders(next) : next
}

// --- IPA: one folder per interview ---------------------------------------

function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** "Camille" for "Entretien — Camille (ICU)": what comes after the last
 * dash, without a trailing parenthesis (as the results draft signs quotes). */
function shortName(title: string): string {
  const base = title.replace(/\s*\([^()]*\)\s*$/, '').trim()
  return base.split(/\s+[—–-]\s+/).pop()?.trim() || title
}

const FOLDER_PREFIX = /^(dossier|entretien|cas|participant|participante|tep|pet|folder|interview|case)s?\s+(de\s+|d'|du\s+|of\s+)?/

/** The cluster standing for an interview: declared (folderFor), or named
 * after it ("Camille", "Dossier Camille"). */
export function interviewFolder(data: ProjectData, documentId: string): CategoryRecord | null {
  const declared = data.categories.find((c) => c.folderFor === documentId)
  if (declared) return declared
  const doc = data.documents.find((d) => d.id === documentId)
  if (!doc) return null
  const names = new Set([fold(doc.title), fold(shortName(doc.title))])
  return (
    data.categories.find(
      (c) => !c.parentCategoryId && (names.has(fold(c.name)) || names.has(fold(c.name).replace(FOLDER_PREFIX, '')))
    ) ?? null
  )
}

/** In IPA, each interview has its folder, where its participant's
 * statements land and its personal themes are made: the ones missing are
 * created (named after the participant), the existing ones kept. */
export function ensureInterviewFolders(data: ProjectData): ProjectData {
  const shortNames = data.documents.map((d) => shortName(d.title))
  const created: CategoryRecord[] = []
  data.documents.forEach((doc, i) => {
    if (interviewFolder(data, doc.id)) return
    const name = shortNames.filter((n) => n === shortNames[i]).length > 1 ? doc.title : shortNames[i]
    created.push({
      id: nanoid(),
      kind: 'theme',
      name,
      color: '#64748b',
      definition: '',
      codeIds: [],
      noteIds: [],
      segmentIds: [],
      parentCategoryId: null,
      folderFor: doc.id,
      createdAt: new Date().toISOString()
    })
  })
  return created.length > 0 ? { ...data, categories: [...data.categories, ...created] } : data
}

/** In IPA, a new experiential statement goes straight into its interview's
 * folder, ready to be grouped into personal themes; a note of another kind,
 * or one already filed somewhere, is left alone. */
export function fileStatementInFolder(data: ProjectData, noteId: string): ProjectData {
  if (data.method !== 'ipa') return data
  const note = data.notes.find((n) => n.id === noteId)
  if (!note?.noteCategoryId) return data
  const type = data.noteCategories.find((c) => c.id === note.noteCategoryId)
  if (!type || !isStatementCategory(type)) return data
  if (data.categories.some((c) => c.noteIds.includes(noteId))) return data
  const at = note.attachedTo
  const documentId =
    at.kind === 'document' ? at.documentId : at.kind === 'segment' ? data.segments.find((s) => s.id === at.segmentId)?.documentId : undefined
  if (!documentId) return data
  const withFolders = ensureInterviewFolders(data)
  const folder = interviewFolder(withFolders, documentId)
  if (!folder) return data
  return {
    ...withFolders,
    categories: withFolders.categories.map((c) => (c.id === folder.id ? { ...c, noteIds: [...c.noteIds, noteId] } : c))
  }
}
