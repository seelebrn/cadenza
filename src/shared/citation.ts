// Where a passage is, for citing it: its paragraph (§3) or its lines
// (l. 12–14). IPA tables, an appendix transcript and quotes in a thesis
// usually give line numbers, and a paragraph of an interview can run long.
// A document's lines are its paragraphs wrapped at a fixed width, numbered
// across the whole transcript — the same whatever the window's size, so a
// line number read in the reader is the one in every export.

import type { ProjectData } from './types'
import { getParagraphStartOffsets } from './text'

/** Characters per line: a transcript laid out for line numbering. Fixed
 * for good — changing it would shift every line number already cited. */
export const LINE_WIDTH = 60

/** Where each line of a paragraph starts (offsets within it), wrapping at
 * `width` characters after a space, or mid-word when a word is longer. An
 * empty paragraph still has its one line. */
export function wrapParagraph(text: string, width = LINE_WIDTH): number[] {
  const starts = [0]
  let pos = 0
  while (text.length - pos > width) {
    const room = text.slice(pos, pos + width + 1)
    const space = room.lastIndexOf(' ')
    pos = space > 0 ? pos + space + 1 : pos + width
    starts.push(pos)
  }
  return starts
}

/** Every line's start in the document's joined text, in order: line n
 * (from 1) starts at index n − 1. */
export function documentLineStarts(paragraphs: string[], width = LINE_WIDTH): number[] {
  const paragraphStarts = getParagraphStartOffsets(paragraphs)
  return paragraphs.flatMap((p, i) => wrapParagraph(p, width).map((offset) => paragraphStarts[i] + offset))
}

/** The line (from 1) an offset of the joined text falls on. */
export function lineAt(lineStarts: number[], offset: number): number {
  let lo = 0
  let hi = lineStarts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (lineStarts[mid] <= offset) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}

export type CitationMode = 'paragraph' | 'line'

export function citationMode(data: Pick<ProjectData, 'numbering'>): CitationMode {
  return data.numbering === 'line' ? 'line' : 'paragraph'
}

/** "§3", or "l. 12" / "l. 12–14" — a passage's place in its document. */
export function locatePassage(paragraphs: string[], start: number, end: number, mode: CitationMode): string {
  if (mode === 'line') {
    const starts = documentLineStarts(paragraphs)
    const first = lineAt(starts, start)
    const last = lineAt(starts, Math.max(start, end - 1))
    return last > first ? `l. ${first}–${last}` : `l. ${first}`
  }
  let paragraph = 0
  getParagraphStartOffsets(paragraphs).forEach((offset, i) => {
    if (offset <= start) paragraph = i
  })
  return `§${paragraph + 1}`
}

/** The same, for a passage of a project's document, as the project cites. */
export function locateInProject(
  data: Pick<ProjectData, 'documents' | 'numbering'>,
  documentId: string,
  start: number,
  end: number
): string {
  const doc = data.documents.find((d) => d.id === documentId)
  return doc ? locatePassage(doc.paragraphs, start, end, citationMode(data)) : ''
}
