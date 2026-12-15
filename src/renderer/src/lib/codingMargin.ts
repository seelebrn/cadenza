import type { CodeNode, Coding, NoteCategoryDef, NoteRecord, Segment } from '@shared/types'

// The coding margin beside the reader: per paragraph, a label for every
// code/item applied and every note written on a passage that *starts* in
// that paragraph (so a passage spanning paragraphs is named once), and a
// thin bar for every one that *covers* part of it (so its extent shows all
// the way down). Labels are stacked per paragraph rather than placed on
// their exact line, so they can never overprint each other.

export interface MarginEntry {
  /** The coding id, or the note id. */
  key: string
  kind: 'code' | 'note'
  /** The code's id for a code, the note's id for a note. */
  refId: string
  label: string
  color: string
  segment: Segment
  /** For a note, read in full (the margin's "notes in full" mode, where an
   * IPA student reads the descriptive, linguistic and conceptual comments
   * beside the text): its question, its whole text, its type. */
  note?: { question: string | null; text: string; categoryName: string | null; sources?: string[] }
}

export interface MarginBar {
  key: string
  kind: 'code' | 'note'
  color: string
  /** The part of the paragraph covered, in offsets within the paragraph. */
  start: number
  end: number
  /** Which thin column it sits in, 0 nearest the label column. */
  lane: number
}

export interface ParagraphMargin {
  labels: MarginEntry[]
  bars: MarginBar[]
}

export const NOTE_COLOR = '#64748b'
/** Past this many side-by-side bars, the rest share the last column. */
export const MAX_LANES = 8

function noteLabel(note: NoteRecord): string {
  const text = (note.question?.trim() || note.answer.trim()).replace(/\s+/g, ' ')
  return text.length > 80 ? `${text.slice(0, 79)}…` : text
}

export function buildCodingMargin(
  documentId: string,
  paragraphStarts: number[],
  paragraphLengths: number[],
  data: {
    codings: Coding[]
    segments: Segment[]
    codes: CodeNode[]
    notes: NoteRecord[]
    noteCategories?: NoteCategoryDef[]
  }
): ParagraphMargin[] {
  const categoryById = new Map((data.noteCategories ?? []).map((c) => [c.id, c]))
  const noteById = new Map(data.notes.map((n) => [n.id, n]))
  // Notes on one passage come in the order of their types (descriptive,
  // linguistic, conceptual, as the catalog lists them), untyped last.
  const categoryRank = new Map((data.noteCategories ?? []).map((c, i) => [c.id, i]))
  const rankOf = new Map<string, number>()
  const segmentById = new Map(data.segments.map((s) => [s.id, s]))
  const codeById = new Map(data.codes.map((c) => [c.id, c]))
  const entries: MarginEntry[] = []
  for (const coding of data.codings) {
    const segment = segmentById.get(coding.segmentId)
    const code = codeById.get(coding.codeId)
    if (!segment || !code || segment.documentId !== documentId) continue
    entries.push({ key: coding.id, kind: 'code', refId: code.id, label: code.name, color: code.color, segment })
  }
  for (const note of data.notes) {
    const at = note.attachedTo
    if (at.kind !== 'segment') continue
    const segment = segmentById.get(at.segmentId)
    if (!segment || segment.documentId !== documentId) continue
    // A note takes its type's color, so descriptive, linguistic and
    // conceptual comments can be told apart at a glance.
    const category = note.noteCategoryId ? categoryById.get(note.noteCategoryId) : undefined
    rankOf.set(note.id, note.noteCategoryId ? categoryRank.get(note.noteCategoryId) ?? Infinity : Infinity)
    entries.push({
      key: note.id,
      kind: 'note',
      refId: note.id,
      label: noteLabel(note),
      color: category?.color ?? NOTE_COLOR,
      segment,
      note: {
        question: note.question?.trim() || null,
        text: note.answer.trim(),
        categoryName: category?.name ?? null,
        // What a statement was drawn from: its sources' types.
        ...(note.derivedFrom && note.derivedFrom.length > 0
          ? {
              sources: note.derivedFrom
                .map((id) => noteById.get(id))
                .filter((n): n is NoteRecord => Boolean(n))
                .map((n) => (n.noteCategoryId ? categoryById.get(n.noteCategoryId)?.name : undefined) ?? 'Note')
            }
          : {})
      }
    })
  }
  const noteRank = (id: string): number => {
    const rank = rankOf.get(id) ?? Infinity
    return rank === Infinity ? Number.MAX_SAFE_INTEGER : rank
  }
  // Reading order: by where the passage starts, a longer one first (it
  // encloses the shorter), codes before notes, notes by type, then by name.
  entries.sort(
    (a, b) =>
      a.segment.start - b.segment.start ||
      b.segment.end - a.segment.end ||
      (a.kind === b.kind ? 0 : a.kind === 'code' ? -1 : 1) ||
      (a.kind === 'note' && b.kind === 'note' ? noteRank(a.key) - noteRank(b.key) : 0) ||
      a.label.localeCompare(b.label)
  )

  return paragraphStarts.map((paragraphStart, i) => {
    const paragraphEnd = paragraphStart + paragraphLengths[i]
    // A passage starting in the separator after the last character still
    // belongs to this paragraph rather than to none.
    const nextStart = i + 1 < paragraphStarts.length ? paragraphStarts[i + 1] : Infinity
    const labels = entries.filter((e) => e.segment.start >= paragraphStart && e.segment.start < nextStart)
    const bars: MarginBar[] = []
    for (const e of entries) {
      if (e.segment.start >= paragraphEnd || e.segment.end <= paragraphStart) continue
      bars.push({
        key: e.key,
        kind: e.kind,
        color: e.color,
        start: Math.max(e.segment.start, paragraphStart) - paragraphStart,
        end: Math.min(e.segment.end, paragraphEnd) - paragraphStart,
        lane: Math.min(bars.length, MAX_LANES - 1)
      })
    }
    return { labels, bars }
  })
}
