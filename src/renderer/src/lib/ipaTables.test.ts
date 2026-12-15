import { describe, expect, it } from 'vitest'
import { buildIpaTablesReport } from './ipaTables'
import type { ReportBlock } from '@shared/reportModel'
import type { CategoryRecord, CodeNode, DocumentRecord, ProjectData, Segment } from '@shared/types'

function code(id: string, name: string): CodeNode {
  return { id, kind: 'code', name, color: '#000', definition: '', parentId: null, createdAt: '0' }
}
function doc(id: string, title: string, paragraphs: string[], importedAt: string): DocumentRecord {
  return { id, title, paragraphs, sourceFormat: 'txt', assetRelPath: null, importedAt, attributes: {} }
}
function cluster(id: string, name: string, overrides: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    id,
    kind: 'theme',
    name,
    color: '#123456',
    definition: '',
    codeIds: [],
    noteIds: [],
    segmentIds: [],
    parentCategoryId: null,
    createdAt: '0',
    ...overrides
  }
}

// Two participants. Camille's personal theme "Alone at night" (statements
// "Fear of night shifts" and "Nobody to call"), Léa's "Thrown in"; a group
// theme "Being left alone" gathers both. Camille also has a statement not
// themed yet.
const camille = doc('c', 'Interview — Camille (ICU)', ['Hello.', 'Nights scare me.', 'I had nobody to call.'], '1')
const lea = doc('l', 'Interview — Léa (ER)', ['Hi.', 'They threw me in on day one.'], '2')
const segments: Segment[] = [
  { id: 's1', documentId: 'c', start: 8, end: 24, text: 'Nights scare me.' },
  { id: 's2', documentId: 'c', start: 26, end: 47, text: 'I had nobody to call.' },
  { id: 's3', documentId: 'l', start: 5, end: 33, text: 'They threw me in on day one.' },
  { id: 's4', documentId: 'c', start: 0, end: 6, text: 'Hello.' }
]
const data = {
  schemaVersion: 2,
  id: 'p',
  name: 'Study',
  createdAt: '0',
  updatedAt: '0',
  documents: [camille, lea],
  segments,
  codes: [code('fear', 'Fear of night shifts'), code('nobody', 'Nobody to call'), code('thrown', 'Thrown in'), code('loose', 'Greeting')],
  codings: [
    { id: 'k1', segmentId: 's1', codeId: 'fear', createdAt: '0' },
    { id: 'k2', segmentId: 's2', codeId: 'nobody', createdAt: '0' },
    { id: 'k3', segmentId: 's3', codeId: 'thrown', createdAt: '0' },
    { id: 'k4', segmentId: 's4', codeId: 'loose', createdAt: '0' }
  ],
  notes: [],
  noteCategories: [],
  categories: [
    cluster('get', 'Being left alone', { definition: 'Newcomers left to cope.' }),
    cluster('petC', 'Alone at night', { parentCategoryId: 'get', codeIds: ['fear', 'nobody'] }),
    cluster('petL', 'Thrown in', { parentCategoryId: 'get', codeIds: ['thrown'] })
  ],
  boards: [],
  boardItems: [],
  boardClusters: [],
  boardLinks: [],
  clusterLinks: []
} as unknown as ProjectData

const tables = (blocks: ReportBlock[]): Extract<ReportBlock, { kind: 'table' }>[] =>
  blocks.filter((b): b is Extract<ReportBlock, { kind: 'table' }> => b.kind === 'table')
const headings = (blocks: ReportBlock[]): string[] =>
  blocks.filter((b): b is Extract<ReportBlock, { kind: 'heading' }> => b.kind === 'heading').map((b) => b.text)

describe('buildIpaTablesReport', () => {
  it('gives each participant a table of their themes, statements, quotes and paragraphs', () => {
    const report = buildIpaTablesReport(data, { language: 'en', personal: true, group: false, quotesPerStatement: 1 })
    expect(headings(report.blocks)).toEqual([
      'Personal experiential themes — Camille',
      'Personal experiential themes — Léa'
    ])
    const [camilleTable, leaTable] = tables(report.blocks)
    expect(camilleTable.rows).toEqual([
      ['Being left alone › Alone at night', 'Fear of night shifts', '“Nights scare me.”', '§2'],
      ['', 'Nobody to call', '“I had nobody to call.”', '§3'],
      ['Not in a theme yet', 'Greeting', '“Hello.”', '§1']
    ])
    expect(leaTable.rows).toEqual([['Being left alone › Thrown in', 'Thrown in', '“They threw me in on day one.”', '§2']])
  })

  it('caps the quotes per statement but lists every place', () => {
    const twice = {
      ...data,
      segments: [...segments, { id: 's5', documentId: 'c', start: 26, end: 29, text: 'I had' }],
      codings: [...data.codings, { id: 'k5', segmentId: 's5', codeId: 'fear', createdAt: '0' }]
    } as ProjectData
    const report = buildIpaTablesReport(twice, { language: 'fr', personal: true, group: false, quotesPerStatement: 1 })
    const row = tables(report.blocks)[0].rows[0]
    expect(row[2]).toBe('« Nights scare me. »\n(+1 autre)')
    expect(row[3]).toBe('§2, §3')
  })

  it('sets each theme against each participant, then details each group theme', () => {
    const report = buildIpaTablesReport(data, { language: 'en', personal: false, group: true, quotesPerStatement: 0 })
    const [overview, detail] = tables(report.blocks)
    expect(overview.headers).toEqual(['Group experiential theme', 'Camille', 'Léa', 'Total'])
    expect(overview.rows).toEqual([
      ['Being left alone', '2', '1', '2/2'],
      ['    Alone at night', '2', '—', '1/2'],
      ['    Thrown in', '—', '1', '1/2']
    ])
    expect(report.blocks).toContainEqual({
      kind: 'paragraph',
      text: 'Present for 2 participants of 2: Camille, Léa.',
      style: 'meta'
    })
    expect(detail.rows).toEqual([
      ['Alone at night', 'Camille', 'Fear of night shifts', '“Nights scare me.”\n(§2)'],
      ['', '', 'Nobody to call', '“I had nobody to call.”\n(§3)'],
      ['Thrown in', 'Léa', 'Thrown in', '“They threw me in on day one.”\n(§2)']
    ])
  })

  it('drops a top cluster named after the participant from their own table', () => {
    const byCase = {
      ...data,
      categories: [
        cluster('camille', 'Camille'),
        cluster('petC', 'Alone at night', { parentCategoryId: 'camille', codeIds: ['fear', 'nobody'] })
      ]
    } as ProjectData
    const report = buildIpaTablesReport(byCase, { language: 'en', personal: true, group: false, quotesPerStatement: 1 })
    expect(tables(report.blocks)[0].rows[0][0]).toBe('Alone at night')
  })

  it('reads experiential statements written as notes, filed in a theme', () => {
    const notes = {
      ...data,
      codes: [],
      codings: [],
      notes: [
        { id: 'n1', question: null, answer: 'Dreading the night', tags: [], noteCategoryId: null, attachedTo: { kind: 'segment', segmentId: 's1' }, createdAt: '1', updatedAt: '1' },
        { id: 'n2', question: null, answer: 'An exploratory remark, not filed', tags: [], noteCategoryId: null, attachedTo: { kind: 'segment', segmentId: 's2' }, createdAt: '1', updatedAt: '1' }
      ],
      categories: [cluster('petC', 'Alone at night', { noteIds: ['n1'] })]
    } as unknown as ProjectData
    const report = buildIpaTablesReport(notes, { language: 'en', personal: true, group: false, quotesPerStatement: 1 })
    expect(tables(report.blocks)[0].rows).toEqual([['Alone at night', 'Dreading the night', '“Nights scare me.”', '§2']])
  })

  it('leaves participant folders and ungathered PETs out of the group themes, naming the PETs left over', () => {
    const before = {
      ...data,
      categories: [
        cluster('camille', 'Camille'),
        cluster('petC', 'Alone at night', { parentCategoryId: 'camille', codeIds: ['fear', 'nobody'] }),
        cluster('get', 'Thrown in at the deep end', { groupTheme: true }),
        cluster('petL', 'Thrown in', { parentCategoryId: 'get', codeIds: ['thrown'] })
      ]
    } as unknown as ProjectData
    const report = buildIpaTablesReport(before, { language: 'en', personal: false, group: true, quotesPerStatement: 1 })
    expect(tables(report.blocks)[0].rows.map((r) => r[0].trim())).toEqual(['Thrown in at the deep end', 'Thrown in'])
    expect(report.blocks).toContainEqual({
      kind: 'paragraph',
      text: 'Camille — Alone at night',
      lead: 'Personal themes not gathered into a group theme: '
    })
  })
})

