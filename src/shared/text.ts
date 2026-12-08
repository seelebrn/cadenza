/** Shared conventions for turning a document's paragraphs into the single
 * string that Segment start/end offsets are measured against. Keeping this
 * in one place means the reader pane, the future coding engine, and any
 * verbatim-extraction logic all agree on the same join. */

export const PARAGRAPH_JOIN = '\n\n'

export function joinParagraphs(paragraphs: string[]): string {
  return paragraphs.join(PARAGRAPH_JOIN)
}

/**
 * Splits raw extracted text (plain .txt files, or a document's flattened
 * text) into trimmed, non-empty paragraphs. Prefers blank-line boundaries;
 * falls back to splitting on every line break when the text has none (e.g.
 * one turn per line with no blank separators, common in transcripts).
 */
export function splitIntoParagraphs(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n')
  const hasBlankLineBreaks = /\n\s*\n/.test(normalized)
  const rawParagraphs = hasBlankLineBreaks ? normalized.split(/\n\s*\n/) : normalized.split('\n')
  return rawParagraphs.map((p) => p.trim()).filter((p) => p.length > 0)
}

/** Up to `wordCount` whole words immediately before `start` and immediately
 * after `end` in `fullText` — used to show a verbatim quote "in context"
 * (e.g. the code-usage info window's expand-context checkbox). The context
 * stays within the paragraph the passage starts in (before) and the one it
 * ends in (after): the next paragraph is often someone else speaking (the
 * interviewer's question), which must not read as part of the quote. Clamps
 * naturally at those edges (fewer words, never an error). */
export function getSurroundingWords(
  fullText: string,
  start: number,
  end: number,
  wordCount: number
): { before: string; after: string } {
  const { before, after } = surroundingWords(fullText, start, end, wordCount)
  return { before, after }
}

function surroundingWords(
  fullText: string,
  start: number,
  end: number,
  wordCount: number
): { before: string; after: string; cutBefore: boolean; cutAfter: boolean } {
  const paragraphStart = fullText.lastIndexOf(PARAGRAPH_JOIN, Math.max(0, start - 1))
  const from = paragraphStart === -1 || paragraphStart + PARAGRAPH_JOIN.length > start ? 0 : paragraphStart + PARAGRAPH_JOIN.length
  const paragraphEnd = fullText.indexOf(PARAGRAPH_JOIN, end)
  const to = paragraphEnd === -1 ? fullText.length : paragraphEnd
  const beforeWords = fullText.slice(from, start).trim().split(/\s+/).filter(Boolean)
  const afterWords = fullText.slice(end, Math.max(end, to)).trim().split(/\s+/).filter(Boolean)
  // Punctuation right after the passage (", and") isn't a word of its own.
  if (afterWords.length > 1 && /^[^\p{L}\p{N}]+$/u.test(afterWords[0])) afterWords.splice(0, 2, `${afterWords[0]} ${afterWords[1]}`)
  return {
    before: beforeWords.slice(Math.max(0, beforeWords.length - wordCount)).join(' '),
    after: afterWords.slice(0, wordCount).join(' '),
    cutBefore: beforeWords.length > wordCount,
    cutAfter: afterWords.length > wordCount
  }
}

/** A quote in its context, for an exported document: "…words before
 * [the quote] words after…", the coded part in brackets, an ellipsis
 * only where the context was cut inside the paragraph, and no space
 * before punctuation that follows the quote ("[…], and"). */
export function quoteInContext(fullText: string, start: number, end: number, quote: string, wordCount: number): string {
  const ctx = surroundingWords(fullText, start, end, wordCount)
  let text = `[${quote}]`
  if (ctx.before) text = `${ctx.cutBefore ? '…' : ''}${ctx.before} ${text}`
  if (ctx.after) text += `${/^[,.;:!?)\]…»]/.test(ctx.after) ? '' : ' '}${ctx.after}${ctx.cutAfter ? '…' : ''}`
  return text
}

/** The offset each paragraph starts at within joinParagraphs(paragraphs) —
 * i.e. where Segment.start/end for that paragraph's text begin counting
 * from. Used to map a DOM selection inside one rendered paragraph back to a
 * global offset into the joined text. */
export function getParagraphStartOffsets(paragraphs: string[]): number[] {
  const offsets: number[] = []
  let cursor = 0
  for (const paragraph of paragraphs) {
    offsets.push(cursor)
    cursor += paragraph.length + PARAGRAPH_JOIN.length
  }
  return offsets
}

/** Characters XML 1.0 doesn't allow at all, even escaped — control
 * characters (other than tab, line feed and carriage return), lone
 * surrogates, U+FFFE/U+FFFF. Text pasted from Word or PDFs can carry some
 * (a vertical tab for a manual line break, say), and a strict parser
 * rejects the whole file on the first one. */
export function stripIllegalXmlChars(value: unknown): string {
  return String(value).replace(
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    ''
  )
}
