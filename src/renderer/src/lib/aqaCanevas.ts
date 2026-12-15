// The AQA workspace (Analysis → AQA: questions): Paillé & Mucchielli's
// analysis through analytic questioning, where the corpus is put questions
// rather than labels. Its canevas investigatif is the tree of
// question-clusters; an answer is a note (question + answer) filed under a
// question. This works out, for the workspace, each question's answers and
// how much of the corpus they cover, and the answers not filed under any
// question yet.

import type { CategoryRecord, NoteRecord, ProjectData } from '@shared/types'
import { getCases, getClusterPassages } from '@shared/comparison'

/** A question's wording folded for comparison: accents, case, spacing and
 * final punctuation don't make two questions different. */
export function foldQuestion(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s?.!:;,«»"“”'’‘]+/g, ' ')
    .trim()
}

/** The question-cluster a note's question names, if any. */
export function matchingQuestion(data: ProjectData, question: string | null | undefined): CategoryRecord | null {
  const folded = foldQuestion(question ?? '')
  if (!folded) return null
  return data.categories.find((c) => c.kind === 'question' && foldQuestion(c.name) === folded) ?? null
}

export interface CanevasQuestion {
  cluster: CategoryRecord
  depth: number
  /** Its answer notes, oldest first (the order they were written in). */
  answers: NoteRecord[]
  /** Interviews it has an answer or a filed passage in, in case order. */
  documentIds: string[]
}

export interface AqaCanevas {
  questions: CanevasQuestion[]
  /** Notes that put a question to the corpus but sit under no question. */
  unfiled: NoteRecord[]
  caseCount: number
}

/** The interview a note speaks of: the one its passage is in, or the
 * interview it is written on; none for a note on the project or a cluster. */
export function noteDocumentId(data: ProjectData, note: NoteRecord): string | null {
  const at = note.attachedTo
  if (at.kind === 'document') return at.documentId
  if (at.kind === 'segment') return data.segments.find((s) => s.id === at.segmentId)?.documentId ?? null
  return null
}

export function buildAqaCanevas(data: ProjectData): AqaCanevas {
  const cases = getCases(data)
  const caseOrder = new Map(cases.map((c, i) => [c.documentId, i]))
  const noteById = new Map(data.notes.map((n) => [n.id, n]))
  const questions = data.categories.filter((c) => c.kind === 'question')
  const questionIds = new Set(questions.map((q) => q.id))
  const byCreation = (a: { createdAt: string }, b: { createdAt: string }): number => a.createdAt.localeCompare(b.createdAt)

  const out: CanevasQuestion[] = []
  const walk = (cluster: CategoryRecord, depth: number): void => {
    const answers = cluster.noteIds
      .map((id) => noteById.get(id))
      .filter((n): n is NoteRecord => Boolean(n))
      .sort(byCreation)
    const documents = new Set<string>()
    for (const note of answers) {
      const documentId = noteDocumentId(data, note)
      if (documentId) documents.add(documentId)
    }
    for (const p of getClusterPassages(data, cluster.id, false)) documents.add(p.documentId)
    out.push({
      cluster,
      depth,
      answers,
      documentIds: [...documents].filter((id) => caseOrder.has(id)).sort((a, b) => caseOrder.get(a)! - caseOrder.get(b)!)
    })
    questions
      .filter((q) => q.parentCategoryId === cluster.id)
      .sort(byCreation)
      .forEach((q) => walk(q, depth + 1))
  }
  // A question nested in a theme still starts a branch of the canevas.
  questions
    .filter((q) => !q.parentCategoryId || !questionIds.has(q.parentCategoryId))
    .sort(byCreation)
    .forEach((q) => walk(q, 0))

  const filed = new Set(questions.flatMap((q) => q.noteIds))
  const unfiled = data.notes.filter((n) => n.question?.trim() && !filed.has(n.id)).sort(byCreation)
  return { questions: out, unfiled, caseCount: cases.length }
}
