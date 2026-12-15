// The transcripts as an appendix: every interview with the numbers its
// quotes are cited by — its lines when the project numbers lines, its
// paragraphs otherwise — so a reader can find "l. 212" or "§14" again.

import type { Report, ReportBlock } from '@shared/reportModel'
import type { ProjectData } from '@shared/types'
import { citationMode, wrapParagraph } from '@shared/citation'
import { getCases } from '@shared/comparison'
import type { ReportLanguage } from './reportBuilders'

const STRINGS = {
  en: {
    title: 'Transcripts',
    byLine: 'Lines numbered as cited in the analysis.',
    byParagraph: 'Paragraphs numbered as cited in the analysis (§).',
    line: 'Line',
    paragraph: '§',
    text: 'Text'
  },
  fr: {
    title: 'Transcriptions',
    byLine: "Lignes numérotées comme dans les citations de l'analyse.",
    byParagraph: "Paragraphes numérotés comme dans les citations de l'analyse (§).",
    line: 'Ligne',
    paragraph: '§',
    text: 'Texte'
  }
}

export function buildTranscriptsReport(data: ProjectData, language: ReportLanguage): Report {
  const s = STRINGS[language]
  const byLine = citationMode(data) === 'line'
  const documentById = new Map(data.documents.map((d) => [d.id, d]))
  const blocks: ReportBlock[] = [{ kind: 'paragraph', text: byLine ? s.byLine : s.byParagraph, style: 'meta' }]
  for (const { documentId } of getCases(data)) {
    const doc = documentById.get(documentId)!
    const rows: string[][] = []
    if (byLine) {
      let n = 1
      for (const paragraph of doc.paragraphs) {
        const starts = wrapParagraph(paragraph)
        starts.forEach((start, i) => rows.push([String(n++), paragraph.slice(start, starts[i + 1]).trimEnd()]))
      }
    } else {
      doc.paragraphs.forEach((paragraph, i) => rows.push([String(i + 1), paragraph]))
    }
    blocks.push({ kind: 'heading', level: 2, text: doc.title })
    blocks.push({ kind: 'table', headers: [byLine ? s.line : s.paragraph, s.text], rows, widths: [8, 92] })
  }
  return { title: `${data.name} — ${s.title}`, blocks }
}
