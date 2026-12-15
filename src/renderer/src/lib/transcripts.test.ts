import { describe, expect, it } from 'vitest'
import { buildTranscriptsReport } from './transcripts'
import type { ProjectData } from '@shared/types'

const data = {
  name: 'Study',
  documents: [
    { id: 'a', title: 'Interview A', paragraphs: ['Hello.', 'word '.repeat(20).trim()], sourceFormat: 'txt', assetRelPath: null, importedAt: '1', attributes: {} }
  ]
} as unknown as ProjectData

describe('buildTranscriptsReport', () => {
  it('numbers the paragraphs by default', () => {
    const table = buildTranscriptsReport(data, 'en').blocks.find((b) => b.kind === 'table')
    expect(table).toMatchObject({ headers: ['§', 'Text'], rows: [['1', 'Hello.'], ['2', 'word '.repeat(20).trim()]] })
  })

  it('numbers the lines, across paragraphs, when the project does', () => {
    const report = buildTranscriptsReport({ ...data, numbering: 'line' }, 'fr')
    const table = report.blocks.find((b) => b.kind === 'table')
    if (table?.kind !== 'table') throw new Error('no table')
    expect(table.headers).toEqual(['Ligne', 'Texte'])
    expect(table.rows.map((r) => r[0])).toEqual(['1', '2', '3'])
    expect(table.rows.slice(1).map((r) => r[1]).join(' ')).toBe('word '.repeat(20).trim())
  })
})
