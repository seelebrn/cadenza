// Kaufmann's fiches, gathered by interview. His fiche is one sentence or a
// short passage on top and the researcher's commentary below — a note on a
// passage here. Gathering them by interview is Cadenza's own: on top, what
// is written on the interview as a whole (its synthesis, optional); then each
// commented passage, in the order of the text, with where it is, the codes on
// it, the clusters (hypotheses, the evolving plan) its note is filed in, and
// how it is marked: a striking phrase, or a recurrent one (said again from
// interview to interview, with the same words — his tool). Reflexive notes
// stay in the journal. Read off the notes as they are: nothing is stored apart.

import type { CategoryRecord, NoteCategoryDef, NoteRecord, ProjectData, Segment } from '@shared/types'
import type { Report, ReportBlock } from '@shared/reportModel'
import { locateInProject } from '@shared/citation'
import { getCases } from '@shared/comparison'
import { isReflexiveType } from './journal'
import type { ReportLanguage } from './reportBuilders'

/** The tag that marks a striking phrase: one to keep for the writing. */
export const KEY_PHRASE_TAG = 'phrase-clé'
/** The tag that marks a recurrent phrase: said again from interview to
 * interview, with the same words (Kaufmann's "phrases récurrentes"). */
export const RECURRENT_TAG = 'phrase récurrente'

export function isFicheType(category: NoteCategoryDef): boolean {
  return /fiche|sheet/i.test(category.name)
}

export function ficheTypeId(data: ProjectData): string | null {
  return data.noteCategories.find(isFicheType)?.id ?? null
}

function normalizeTag(tag: string): string {
  return tag
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .trim()
}

const KEY_PHRASE_FORMS = new Set(['phrase cle', 'phrases cles', 'key phrase', 'key phrases'])

const RECURRENT_FORMS = new Set(['phrase recurrente', 'phrases recurrentes', 'recurrent phrase', 'recurrent phrases'])

export function isKeyPhrase(note: NoteRecord): boolean {
  return note.tags.some((tag) => KEY_PHRASE_FORMS.has(normalizeTag(tag)))
}

export function isRecurrent(note: NoteRecord): boolean {
  return note.tags.some((tag) => RECURRENT_FORMS.has(normalizeTag(tag)))
}

/** The note's tags with the key-phrase tag added, or taken away. */
export function withKeyPhrase(tags: string[], on: boolean): string[] {
  const others = tags.filter((tag) => !KEY_PHRASE_FORMS.has(normalizeTag(tag)))
  return on ? [...others, KEY_PHRASE_TAG] : others
}

/** The note's tags with the recurrent-phrase tag added, or taken away. */
export function withRecurrent(tags: string[], on: boolean): string[] {
  const others = tags.filter((tag) => !RECURRENT_FORMS.has(normalizeTag(tag)))
  return on ? [...others, RECURRENT_TAG] : others
}

export interface FicheEntry {
  note: NoteRecord
  segment: Segment
  /** "§3" or "l. 12–14", as the project cites. */
  location: string
  codeNames: string[]
  clusters: CategoryRecord[]
  keyPhrase: boolean
  recurrent: boolean
}

export interface Fiche {
  documentId: string
  title: string
  attributes: Record<string, string>
  /** Notes on the interview as a whole, fiches first. */
  synthesis: NoteRecord[]
  /** Notes on its passages, in the order of the text. */
  entries: FicheEntry[]
  /** The clusters this case's notes are filed in, most used first. */
  hypotheses: Array<{ cluster: CategoryRecord; count: number }>
}

export interface FicheOptions {
  /** Only notes of the fiche type, and marked phrases (whatever their type). */
  onlyFicheType: boolean
}

export function buildFiche(data: ProjectData, documentId: string, options: FicheOptions): Fiche | null {
  const doc = data.documents.find((d) => d.id === documentId)
  if (!doc) return null
  const reflexive = new Set(data.noteCategories.filter(isReflexiveType).map((c) => c.id))
  const ficheType = ficheTypeId(data)
  const keep = (note: NoteRecord): boolean => {
    if (note.noteCategoryId && reflexive.has(note.noteCategoryId)) return false
    if (!options.onlyFicheType) return true
    return note.noteCategoryId === ficheType || isKeyPhrase(note) || isRecurrent(note)
  }
  const segmentById = new Map(data.segments.map((s) => [s.id, s]))
  const codeById = new Map(data.codes.map((c) => [c.id, c]))
  const byCreation = (a: NoteRecord, b: NoteRecord): number => a.createdAt.localeCompare(b.createdAt)

  const synthesis = data.notes
    .filter((n) => n.attachedTo.kind === 'document' && n.attachedTo.documentId === documentId && keep(n))
    .sort((a, b) => {
      const aFiche = a.noteCategoryId === ficheType ? 0 : 1
      const bFiche = b.noteCategoryId === ficheType ? 0 : 1
      return aFiche - bFiche || byCreation(a, b)
    })

  const entries: FicheEntry[] = []
  for (const note of data.notes) {
    const at = note.attachedTo
    if (at.kind !== 'segment' || !keep(note)) continue
    const segment = segmentById.get(at.segmentId)
    if (!segment || segment.documentId !== documentId) continue
    const codeNames = data.codings
      .filter((c) => c.segmentId === segment.id)
      .map((c) => codeById.get(c.codeId)?.name)
      .filter((name): name is string => Boolean(name))
    entries.push({
      note,
      segment,
      location: locateInProject(data, documentId, segment.start, segment.end),
      codeNames: [...new Set(codeNames)],
      clusters: data.categories.filter((c) => c.noteIds.includes(note.id)),
      keyPhrase: isKeyPhrase(note),
      recurrent: isRecurrent(note)
    })
  }
  entries.sort((a, b) => a.segment.start - b.segment.start || a.segment.end - b.segment.end || byCreation(a.note, b.note))

  const counts = new Map<string, { cluster: CategoryRecord; count: number }>()
  for (const note of [...synthesis, ...entries.map((e) => e.note)]) {
    for (const cluster of data.categories.filter((c) => c.noteIds.includes(note.id))) {
      const entry = counts.get(cluster.id) ?? { cluster, count: 0 }
      entry.count++
      counts.set(cluster.id, entry)
    }
  }
  const hypotheses = [...counts.values()].sort((a, b) => b.count - a.count || a.cluster.name.localeCompare(b.cluster.name))

  return { documentId, title: doc.title, attributes: doc.attributes ?? {}, synthesis, entries, hypotheses }
}

const STRINGS = {
  en: {
    title: 'Sheets',
    one: 'Sheets of the interview',
    synthesis: 'The case',
    entries: 'Commented passages',
    hypotheses: 'Hypotheses (clusters) this case feeds',
    nothing: 'Nothing written on this interview yet.',
    keyPhrase: 'Striking phrase',
    recurrent: 'Recurrent phrase',
    codes: 'Codes',
    clusters: 'Clusters',
    question: 'Question: '
  },
  fr: {
    title: 'Fiches',
    one: 'Fiches de l’entretien',
    synthesis: 'Le cas',
    entries: 'Extraits commentés',
    hypotheses: 'Hypothèses (clusters) que ce cas nourrit',
    nothing: 'Rien encore d’écrit sur cet entretien.',
    keyPhrase: 'Phrase marquante',
    recurrent: 'Phrase récurrente',
    codes: 'Codes',
    clusters: 'Clusters',
    question: 'Question : '
  }
}

function noteBlocks(note: NoteRecord, s: (typeof STRINGS)['fr']): ReportBlock[] {
  const blocks: ReportBlock[] = []
  if (note.question) blocks.push({ kind: 'paragraph', text: `${s.question}${note.question}` })
  if (note.answer.trim()) blocks.push({ kind: 'paragraph', text: note.answer })
  return blocks
}

function ficheBlocks(fiche: Fiche, s: (typeof STRINGS)['fr']): ReportBlock[] {
  const blocks: ReportBlock[] = [{ kind: 'heading', level: 2, text: fiche.title }]
  const attributes = Object.entries(fiche.attributes).filter(([, v]) => v.trim())
  if (attributes.length > 0) {
    blocks.push({ kind: 'paragraph', text: attributes.map(([k, v]) => `${k} : ${v}`).join(' · '), style: 'meta' })
  }
  if (fiche.synthesis.length === 0 && fiche.entries.length === 0) {
    blocks.push({ kind: 'paragraph', text: s.nothing, style: 'meta' })
    return blocks
  }
  if (fiche.synthesis.length > 0) {
    blocks.push({ kind: 'heading', level: 3, text: s.synthesis })
    for (const note of fiche.synthesis) blocks.push(...noteBlocks(note, s))
  }
  if (fiche.entries.length > 0) {
    blocks.push({ kind: 'heading', level: 3, text: s.entries })
    for (const entry of fiche.entries) {
      blocks.push({
        kind: 'paragraph',
        text: [entry.location, entry.keyPhrase ? s.keyPhrase : '', entry.recurrent ? s.recurrent : ''].filter(Boolean).join(' — '),
        style: 'label'
      })
      blocks.push({ kind: 'paragraph', text: `« ${entry.segment.text.trim()} »`, style: 'quote' })
      blocks.push(...noteBlocks(entry.note, s))
      const meta = [
        entry.codeNames.length > 0 ? `${s.codes} : ${entry.codeNames.join(', ')}` : '',
        entry.clusters.length > 0 ? `${s.clusters} : ${entry.clusters.map((c) => c.name).join(', ')}` : ''
      ].filter(Boolean)
      if (meta.length > 0) blocks.push({ kind: 'paragraph', text: meta.join(' · '), style: 'meta' })
    }
  }
  if (fiche.hypotheses.length > 0) {
    blocks.push({ kind: 'heading', level: 3, text: s.hypotheses })
    blocks.push({
      kind: 'paragraph',
      text: fiche.hypotheses.map(({ cluster, count }) => `${cluster.name} (${count})`).join(' · ')
    })
  }
  return blocks
}

/** One sheet, or every case's in import order, ready for the report exporter. */
export function buildFicheReport(
  data: ProjectData,
  documentIds: string[] | 'all',
  options: FicheOptions & { language: ReportLanguage }
): Report {
  const s = STRINGS[options.language]
  const ids = documentIds === 'all' ? getCases(data).map((c) => c.documentId) : documentIds
  const fiches = ids.map((id) => buildFiche(data, id, options)).filter((f): f is Fiche => Boolean(f))
  const title = fiches.length === 1 ? `${s.one} — ${fiches[0].title}` : `${data.name} — ${s.title}`
  return { title, blocks: fiches.flatMap((f) => ficheBlocks(f, s)) }
}
