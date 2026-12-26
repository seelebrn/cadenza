// Import of codes produced by an LLM run (format "llm-codes" v1): a codebook
// and coded passages, typically from a local model. Pure, like projectOps.
// Segment offsets are never invented: a passage whose words cannot be found
// in its document is skipped and reported.

import { addCode, applyCodeToSelection } from './projectOps'
import { addNote, addNoteCategory } from './notesOps'
import { joinParagraphs, splitIntoParagraphs } from './text'
import { nanoid } from 'nanoid'
import type { DocumentRecord, ProjectData } from './types'

export interface LlmCode {
  id: string
  name: string
  color?: string
  definition?: string
  parent_id?: string | null
}

export interface LlmDocument {
  id: string
  title: string
  text?: string | null
  [attribute: string]: unknown
}

export interface LlmSegment {
  id?: string
  doc_id: string
  order?: number
  text: string
  code_ids: string[]
  justification?: string | null
}

export interface LlmCodesPayload {
  format: 'llm-codes'
  version: 1
  study?: string
  model?: string
  codes: LlmCode[]
  documents: LlmDocument[]
  segments: LlmSegment[]
}

export interface LlmImportReport {
  codes: number
  codesReused: number
  documentsCreated: number
  documentsMatched: number
  segments: number
  codings: number
  notes: number
  skipped: string[]
}

export const JUSTIFICATION_CATEGORY = { name: 'LLM justification', color: '#8b5cf6' }

const PALETTE = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#999999']

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

export function parseLlmCodes(raw: unknown): { payload: LlmCodesPayload } | { error: string } {
  if (!isObject(raw)) return { error: 'Not a JSON object' }
  if (raw.format !== 'llm-codes') return { error: 'Not an "llm-codes" file (field "format")' }
  if (raw.version !== 1) return { error: `Unsupported "llm-codes" version: ${String(raw.version)}` }
  const { codes, documents, segments } = raw
  if (!Array.isArray(codes)) return { error: 'Missing "codes" list' }
  if (!Array.isArray(documents)) return { error: 'Missing "documents" list' }
  if (!Array.isArray(segments)) return { error: 'Missing "segments" list' }
  if (!codes.every((c) => isObject(c) && isText(c.id) && isText(c.name))) {
    return { error: 'Every code needs an "id" and a "name"' }
  }
  if (!documents.every((d) => isObject(d) && isText(d.id) && isText(d.title))) {
    return { error: 'Every document needs an "id" and a "title"' }
  }
  const validSegment = (s: unknown): boolean =>
    isObject(s) &&
    isText(s.doc_id) &&
    isText(s.text) &&
    Array.isArray(s.code_ids) &&
    s.code_ids.every((id) => typeof id === 'string')
  if (!segments.every(validSegment)) {
    return { error: 'Every segment needs a "doc_id", a "text" and a "code_ids" list' }
  }
  return { payload: raw as unknown as LlmCodesPayload }
}

/** `text` with each run of whitespace collapsed to one space, and for each
 * character kept, its position in the original. */
function collapseWhitespace(text: string): { collapsed: string; positions: number[] } {
  let collapsed = ''
  const positions: number[] = []
  for (let i = 0; i < text.length; i++) {
    const space = /\s/.test(text[i])
    if (space && collapsed.endsWith(' ')) continue
    collapsed += space ? ' ' : text[i]
    positions.push(i)
  }
  return { collapsed, positions }
}

/** Where `passage` stands in `full`, looking from `from` then from the top:
 * the exact words first, then ignoring differences in whitespace. */
function locate(full: string, passage: string, from: number): { start: number; end: number } | null {
  const wanted = passage.trim()
  let start = full.indexOf(wanted, from)
  if (start === -1) start = full.indexOf(wanted)
  if (start !== -1) return { start, end: start + wanted.length }

  const { collapsed, positions } = collapseWhitespace(full)
  const needle = collapseWhitespace(wanted).collapsed
  const collapsedFrom = positions.findIndex((p) => p >= from)
  let at = collapsed.indexOf(needle, Math.max(0, collapsedFrom))
  if (at === -1) at = collapsed.indexOf(needle)
  if (at === -1) return null
  return { start: positions[at], end: positions[at + needle.length - 1] + 1 }
}

const foldName = (s: string): string => s.trim().toLowerCase()

export function importLlmCodes(
  data: ProjectData,
  payload: LlmCodesPayload
): { data: ProjectData; report: LlmImportReport } {
  const report: LlmImportReport = {
    codes: 0,
    codesReused: 0,
    documentsCreated: 0,
    documentsMatched: 0,
    segments: 0,
    codings: 0,
    notes: 0,
    skipped: []
  }
  const model = isText(payload.model) ? payload.model : undefined
  let next = data

  // Codes, parents before children. A parent that loops back is ignored.
  const fileCodes = new Map(payload.codes.map((c) => [c.id, c]))
  const codeIds = new Map<string, string>()
  const visiting = new Set<string>()
  const createCode = (code: LlmCode): string => {
    const done = codeIds.get(code.id)
    if (done) return done
    visiting.add(code.id)
    const parent = code.parent_id ? fileCodes.get(code.parent_id) : undefined
    const parentId = parent && !visiting.has(parent.id) ? createCode(parent) : null
    visiting.delete(code.id)

    const existing = next.codes.find((c) => c.kind === 'code' && foldName(c.name) === foldName(code.name))
    let id: string
    if (existing) {
      id = existing.id
      report.codesReused++
    } else {
      const color = /^#[0-9a-f]{6}$/i.test(code.color ?? '') ? code.color! : PALETTE[next.codes.length % PALETTE.length]
      const added = addCode(next, { name: code.name.trim(), kind: 'code', color, definition: code.definition, parentId })
      id = added.codeId
      next = { ...added.data, codes: added.data.codes.map((c) => (c.id === id ? { ...c, origin: 'llm' } : c)) }
      report.codes++
    }
    codeIds.set(code.id, id)
    return id
  }
  payload.codes.forEach(createCode)

  // Documents: matched by title among those already there (each at most
  // once), otherwise created.
  const unmatched = [...data.documents]
  const documents = new Map<string, DocumentRecord>()
  for (const doc of payload.documents) {
    const index = unmatched.findIndex((d) => foldName(d.title) === foldName(doc.title))
    if (index !== -1) {
      documents.set(doc.id, unmatched.splice(index, 1)[0])
      report.documentsMatched++
      continue
    }
    const paragraphs = isText(doc.text)
      ? splitIntoParagraphs(doc.text)
      : payload.segments
          .map((s, i) => ({ s, rank: s.order ?? i }))
          .filter(({ s }) => s.doc_id === doc.id)
          .sort((a, b) => a.rank - b.rank)
          .map(({ s }) => s.text.trim())
    const attributes: Record<string, string> = {}
    for (const [key, value] of Object.entries(doc)) {
      if (key === 'id' || key === 'title' || key === 'text') continue
      if (['string', 'number', 'boolean'].includes(typeof value)) attributes[key] = String(value)
    }
    const record: DocumentRecord = {
      id: nanoid(),
      title: doc.title.trim(),
      paragraphs,
      sourceFormat: 'manual',
      assetRelPath: null,
      importedAt: new Date().toISOString(),
      attributes
    }
    next = { ...next, documents: [...next.documents, record] }
    documents.set(doc.id, record)
    report.documentsCreated++
  }

  // Passages, in reading order, so that a sentence said twice lands twice.
  const cursors = new Map<string, number>()
  const ordered = payload.segments
    .map((segment, i) => ({ segment, rank: segment.order ?? i, label: segment.id ?? `#${i + 1}` }))
    .sort((a, b) => a.rank - b.rank)
  let categoryId = next.noteCategories.find((c) => c.name === JUSTIFICATION_CATEGORY.name)?.id

  for (const { segment, label } of ordered) {
    const document = documents.get(segment.doc_id)
    if (!document) {
      report.skipped.push(`segment ${label}: unknown document "${segment.doc_id}"`)
      continue
    }
    const full = joinParagraphs(document.paragraphs)
    const found = locate(full, segment.text, cursors.get(document.id) ?? 0)
    if (!found) {
      report.skipped.push(`segment ${label}: text not found in "${document.title}"`)
      continue
    }
    cursors.set(document.id, found.end)

    const span = { documentId: document.id, ...found, text: full.slice(found.start, found.end) }
    const before = next.codings.length
    const segmentsBefore = next.segments.length
    for (const fileId of segment.code_ids) {
      const codeId = codeIds.get(fileId)
      if (!codeId) {
        report.skipped.push(`segment ${label}: unknown code "${fileId}"`)
        continue
      }
      const count = next.codings.length
      next = applyCodeToSelection(next, { ...span, codeId })
      if (next.codings.length > count) {
        const coding = next.codings[next.codings.length - 1]
        next = {
          ...next,
          codings: [...next.codings.slice(0, -1), { ...coding, origin: 'llm', ...(model ? { model } : {}) }]
        }
      }
    }
    report.codings += next.codings.length - before
    report.segments += next.segments.length - segmentsBefore

    const answer = segment.justification?.trim()
    const segmentId = next.segments.find(
      (s) => s.documentId === span.documentId && s.start === span.start && s.end === span.end
    )?.id
    if (!answer || !segmentId || !next.codings.some((c) => c.segmentId === segmentId && c.origin === 'llm')) continue
    const alreadyNoted = next.notes.some(
      (n) =>
        n.attachedTo.kind === 'segment' &&
        n.attachedTo.segmentId === segmentId &&
        n.answer === answer &&
        n.tags.includes('llm')
    )
    if (alreadyNoted) continue
    if (!categoryId) {
      const added = addNoteCategory(next, JUSTIFICATION_CATEGORY)
      next = added.data
      categoryId = added.categoryId
    }
    next = addNote(next, {
      attachedTo: { kind: 'segment', segmentId },
      question: null,
      answer,
      tags: model ? ['llm', model] : ['llm'],
      noteCategoryId: categoryId
    }).data
    report.notes++
  }

  return { data: next, report }
}
