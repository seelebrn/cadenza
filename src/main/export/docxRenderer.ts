import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType
} from 'docx'
import type { Report, ReportBlock } from '../../shared/reportModel'

const HEADING_LEVEL_BY_BLOCK_LEVEL = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4
} as const

// Quote/meta paragraph styling mirrors reportModel.ts's HTML CSS (italic
// grayish quote, small pale meta line) — kept visually equivalent across
// formats rather than each renderer inventing its own look.
const QUOTE_COLOR = '475569'
const META_COLOR = '94A3B8'
const META_SIZE_HALF_POINTS = 18 // 9pt
const INTRO_COLOR = '64748B'
// Word's default "Normal" has no space between paragraphs, so a run of
// quotes and notes read as one dense block; a little space after each
// (in twentieths of a point: 120 = 6pt) keeps them apart.
const PARAGRAPH_AFTER = 120
// The text width of an A4 page with 2.54 cm margins (Letter's is a little more).
const TABLE_WIDTH_TWIPS = 9026
// A little room inside table cells (twentieths of a point), as in the HTML.
const CELL_MARGINS = { top: 40, bottom: 40, left: 80, right: 80 }

function blockToDocxElement(block: ReportBlock): Paragraph | Table {
  if (block.kind === 'heading') {
    return new Paragraph({
      heading: HEADING_LEVEL_BY_BLOCK_LEVEL[block.level],
      children: [new TextRun({ text: block.text, color: block.color?.replace('#', '') })]
    })
  }

  if (block.kind === 'paragraph') {
    if (block.style === 'quote') {
      return new Paragraph({
        indent: { left: 480 },
        spacing: { after: PARAGRAPH_AFTER },
        children: [new TextRun({ text: block.text, italics: true, color: QUOTE_COLOR })]
      })
    }
    if (block.style === 'label') {
      return new Paragraph({
        spacing: { before: 200, after: 80 },
        children: [new TextRun({ text: block.text, bold: true })]
      })
    }
    if (block.style === 'prompt') {
      return new Paragraph({
        spacing: { before: 160, after: 80 },
        children: [new TextRun({ text: block.text, highlight: 'yellow' })]
      })
    }
    if (block.style === 'intro') {
      return new Paragraph({
        spacing: { after: PARAGRAPH_AFTER },
        children: [new TextRun({ text: block.text, italics: true, color: INTRO_COLOR })]
      })
    }
    if (block.style === 'meta') {
      return new Paragraph({
        children: [new TextRun({ text: block.text, color: META_COLOR, size: META_SIZE_HALF_POINTS })]
      })
    }
    const lead = block.lead ? [new TextRun({ text: block.lead, bold: true })] : []
    return new Paragraph({ spacing: { after: PARAGRAPH_AFTER }, children: [...lead, new TextRun({ text: block.text })] })
  }

  // Table. A cell's lines are paragraphs of their own; the header row comes
  // back at the top of each page a long table runs onto; given widths fix
  // the columns (in twentieths of a point, out of the text width of an A4
  // or Letter page with Word's default margins).
  const lines = (text: string, bold = false): Paragraph[] =>
    text.split('\n').map((line) => new Paragraph({ children: [new TextRun({ text: line, bold })] }))
  const columnWidths = block.widths?.map((w) => Math.round((TABLE_WIDTH_TWIPS * w) / 100))
  const cellWidth = (i: number): { width?: { size: number; type: (typeof WidthType)['DXA'] } } =>
    columnWidths?.[i] !== undefined ? { width: { size: columnWidths[i], type: WidthType.DXA } } : {}
  const headerRow = new TableRow({
    tableHeader: true,
    children: block.headers.map((h, i) => new TableCell({ ...cellWidth(i), margins: CELL_MARGINS, children: lines(h, true) }))
  })
  const bodyRows = block.rows.map(
    (row) => new TableRow({ children: row.map((cell, i) => new TableCell({ ...cellWidth(i), margins: CELL_MARGINS, children: lines(cell) })) })
  )
  if (columnWidths) {
    return new Table({
      rows: [headerRow, ...bodyRows],
      columnWidths,
      layout: TableLayoutType.FIXED,
      width: { size: TABLE_WIDTH_TWIPS, type: WidthType.DXA }
    })
  }
  return new Table({ rows: [headerRow, ...bodyRows], width: { size: 100, type: WidthType.PERCENTAGE } })
}

/** Renders a Report to a real .docx file's bytes, via the `docx` package —
 * the only one of the three export formats that needs a dedicated library
 * (HTML is plain string building, PDF is "print the HTML"). */
export async function renderReportToDocx(report: Report): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: report.title, bold: true })] }),
          ...report.blocks.map(blockToDocxElement)
        ]
      }
    ]
  })
  return Packer.toBuffer(doc)
}
