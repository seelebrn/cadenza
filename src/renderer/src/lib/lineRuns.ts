import type { ParagraphRun } from '@shared/highlightRuns'

/** A paragraph's runs cut at its line starts (offsets within it), one list
 * per line — the line-numbered view renders each line as a block, the text
 * nodes inside the paragraph staying exactly its text, so selections and
 * measures work as without numbers. */
export function splitRunsIntoLines(runs: ParagraphRun[], lineStarts: number[]): ParagraphRun[][] {
  const lines: ParagraphRun[][] = lineStarts.map(() => [])
  let offset = 0
  for (const run of runs) {
    let from = 0
    while (from < run.text.length) {
      const at = offset + from
      let line = 0
      while (line + 1 < lineStarts.length && lineStarts[line + 1] <= at) line++
      const lineEnd = line + 1 < lineStarts.length ? lineStarts[line + 1] - offset : run.text.length
      const to = Math.min(run.text.length, lineEnd)
      lines[line].push({ ...run, text: run.text.slice(from, to) })
      from = to
    }
    offset += run.text.length
  }
  return lines
}
