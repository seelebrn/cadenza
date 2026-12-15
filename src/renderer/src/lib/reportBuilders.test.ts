import { describe, expect, it } from 'vitest'
import { buildProjectReport, buildResultsDraftReport, hasComparisonData, shortCaseNames } from './reportBuilders'
import type { ProjectReportOptions, ResultsDraftOptions } from './reportBuilders'
import type { CategoryRecord, CodeNode, DocumentRecord, NoteRecord, ProjectData, Segment } from '@shared/types'
import type { Report, ReportBlockStyle } from '@shared/reportModel'

function makeCode(id: string, overrides: Partial<CodeNode> = {}): CodeNode {
  return { id, kind: 'code', name: id, color: '#111', definition: '', parentId: null, createdAt: '0', ...overrides }
}
function makeCategory(id: string, overrides: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    id,
    kind: 'theme',
    name: id,
    color: '#222',
    definition: '',
    codeIds: [],
    noteIds: [],
    segmentIds: [],
    parentCategoryId: null,
    createdAt: '0',
    ...overrides
  }
}
function makeDoc(id: string, overrides: Partial<DocumentRecord> = {}): DocumentRecord {
  return { id, title: id, paragraphs: ['x'], sourceFormat: 'txt', assetRelPath: null, importedAt: '0', attributes: {}, ...overrides }
}
function makeNote(id: string, overrides: Partial<NoteRecord> = {}): NoteRecord {
  return {
    id,
    question: null,
    answer: 'an answer',
    tags: [],
    noteCategoryId: null,
    attachedTo: { kind: 'project' },
    createdAt: '0',
    updatedAt: '0',
    ...overrides
  }
}
function makeData(overrides: Partial<ProjectData> = {}): ProjectData {
  return {
    schemaVersion: 2,
    id: 'p1',
    name: 'Project',
    createdAt: '0',
    updatedAt: '0',
    documents: [],
    segments: [],
    codes: [],
    codings: [],
    notes: [],
    noteCategories: [],
    categories: [],
    boards: [],
    boardItems: [],
    boardClusters: [],
    boardLinks: [],
    clusterLinks: [],
    ...overrides
  } as ProjectData
}

const NONE: ProjectReportOptions = {
  includeCodes: false,
  includeNotes: false,
  includeComparison: false,
  includeVerbatim: false,
  contextWords: 0,
  includeFrequency: false,
  includeCooccurrence: false
}

describe('buildProjectReport', () => {
  it('with nothing selected, says so rather than producing an empty document', () => {
    const report = buildProjectReport(makeData(), NONE)
    expect(report.blocks).toEqual([{ kind: 'paragraph', text: 'Nothing selected to export.', style: 'meta' }])
  })

  it('includeCodes walks the code hierarchy as headings, indented by depth', () => {
    const data = makeData({ codes: [makeCode('parent', { name: 'Parent' }), makeCode('child', { name: 'Child', parentId: 'parent' })] })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true })
    const headings = report.blocks.filter((b) => b.kind === 'heading').map((b) => (b as { text: string }).text)
    expect(headings).toContain('Codebook')
    expect(headings).toContain('Parent')
    expect(headings).toContain('— Child')
  })

  it('includeCodes with clusters: follows the cluster tree, codes with their sub-codes, then the rest', () => {
    const codes = [
      makeCode('a', { name: 'Fatigue' }),
      makeCode('a1', { name: 'Evenings', parentId: 'a', definition: 'After work.' }),
      makeCode('b', { name: 'Overtime' }),
      makeCode('z', { name: 'Loose' }),
      makeCode('z1', { name: 'Looser', parentId: 'z' })
    ]
    const categories = [
      makeCategory('t1', { name: 'Work', definition: 'What work imposes.', codeIds: ['a', 'a1'] }),
      makeCategory('t2', { name: 'Load', parentCategoryId: 't1', codeIds: ['b', 'a'] }),
      makeCategory('t3', { name: 'Empty' })
    ]
    const report = buildProjectReport(makeData({ codes, categories }), { ...NONE, includeCodes: true })
    expect(report.blocks).toEqual([
      { kind: 'heading', level: 2, text: 'Codebook' },
      { kind: 'heading', level: 3, text: '1 Work', color: '#222' },
      { kind: 'paragraph', text: 'What work imposes.', style: 'intro' },
      { kind: 'paragraph', text: 'Fatigue', style: 'label' },
      { kind: 'paragraph', text: '— Evenings', style: 'label' },
      { kind: 'paragraph', text: 'After work.' },
      { kind: 'heading', level: 4, text: '1.1 Load', color: '#222' },
      { kind: 'paragraph', text: 'Overtime', style: 'label' },
      { kind: 'paragraph', text: 'Fatigue', style: 'label' },
      { kind: 'paragraph', text: '— Evenings', style: 'label' },
      { kind: 'paragraph', text: 'After work.' },
      { kind: 'heading', level: 3, text: '2 Empty', color: '#222' },
      { kind: 'paragraph', text: '(no codes or items here)', style: 'meta' },
      { kind: 'heading', level: 3, text: 'Codes outside clusters' },
      { kind: 'paragraph', text: 'Loose', style: 'label' },
      { kind: 'paragraph', text: '— Looser', style: 'label' }
    ])
  })

  it('includeCodes shows a code definition when present', () => {
    const data = makeData({ codes: [makeCode('a', { name: 'A', definition: 'A precise meaning.' })] })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true })
    expect(report.blocks).toContainEqual({ kind: 'paragraph', text: 'A precise meaning.' })
  })

  it('includeFrequency adds a code-frequency table sorted by count, independent of includeVerbatim', () => {
    const data = makeData({
      codes: [makeCode('a', { name: 'A' }), makeCode('b', { name: 'B' })],
      codings: [
        { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
        { id: 'c2', segmentId: 's2', codeId: 'a', createdAt: '0' },
        { id: 'c3', segmentId: 's3', codeId: 'b', createdAt: '0' }
      ]
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeFrequency: true })
    const table = report.blocks.find((b) => b.kind === 'table') as { headers: string[]; rows: string[][] }
    expect(table.rows).toEqual([
      ['A', '2'],
      ['B', '1']
    ])
  })

  it('includeCooccurrence adds a codes × codes table over the codes actually applied', () => {
    const data = makeData({
      documents: [makeDoc('d1', { paragraphs: ['0123456789'] })],
      codes: [makeCode('a', { name: 'A' }), makeCode('b', { name: 'B' }), makeCode('unused', { name: 'Unused' })],
      segments: [
        { id: 's1', documentId: 'd1', start: 0, end: 5, text: '01234' },
        { id: 's2', documentId: 'd1', start: 3, end: 8, text: '34567' }
      ],
      codings: [
        { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
        { id: 'c2', segmentId: 's2', codeId: 'b', createdAt: '0' }
      ]
    })
    const report = buildProjectReport(data, { ...NONE, includeCooccurrence: true })
    const table = report.blocks.find((b) => b.kind === 'table') as { headers: string[]; rows: string[][] }
    expect(table.headers).toEqual(['Code / item', 'A', 'B'])
    expect(table.rows).toEqual([
      ['A', '1', '1'],
      ['B', '1', '1']
    ])
  })

  it('includeVerbatim with contextWords 0 shows the bare quote', () => {
    const doc = makeDoc('d1', { paragraphs: ['some quoted text here'] })
    const segment: Segment = { id: 's1', documentId: 'd1', start: 5, end: 11, text: 'quoted' }
    const data = makeData({
      codes: [makeCode('a')],
      documents: [doc],
      segments: [segment],
      codings: [{ id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' }]
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeVerbatim: true, contextWords: 0 })
    expect(report.blocks).toContainEqual({ kind: 'paragraph', text: 'quoted', style: 'quote' })
  })

  it('includeVerbatim with contextWords > 0 wraps the quote in surrounding words', () => {
    const doc = makeDoc('d1', { paragraphs: ['some quoted text here'] })
    const segment: Segment = { id: 's1', documentId: 'd1', start: 5, end: 11, text: 'quoted' }
    const data = makeData({
      codes: [makeCode('a')],
      documents: [doc],
      segments: [segment],
      codings: [{ id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' }]
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeVerbatim: true, contextWords: 5 })
    expect(report.blocks).toContainEqual({ kind: 'paragraph', text: 'some [quoted] text here', style: 'quote' })
  })

  it('includeCodes without includeVerbatim never includes any quote text', () => {
    const doc = makeDoc('d1', { paragraphs: ['some quoted text here'] })
    const segment: Segment = { id: 's1', documentId: 'd1', start: 5, end: 11, text: 'quoted' }
    const data = makeData({
      codes: [makeCode('a')],
      documents: [doc],
      segments: [segment],
      codings: [{ id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' }]
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true })
    const hasQuote = report.blocks.some((b) => b.kind === 'paragraph' && b.style === 'quote')
    expect(hasQuote).toBe(false)
  })

  it('includeNotes walks the cluster hierarchy, labels a question-cluster with curly quotes', () => {
    const question = makeCategory('q1', { kind: 'question', name: 'Why?', noteIds: ['n1'] })
    const note = makeNote('n1', { answer: 'Because.' })
    const data = makeData({ categories: [question], notes: [note] })
    const report = buildProjectReport(data, { ...NONE, includeNotes: true })
    const headings = report.blocks.filter((b) => b.kind === 'heading').map((b) => (b as { text: string }).text)
    expect(headings).toContain('“Why?”')
    expect(report.blocks).toContainEqual({ kind: 'paragraph', text: 'Because.' })
  })

  it('includeNotes shows a cluster\'s own definition when it has one, omits the paragraph when it does not', () => {
    const withDefinition = makeCategory('c1', { name: 'Isolation', definition: 'A sense of working alone.', noteIds: ['n1'] })
    const withoutDefinition = makeCategory('c2', { name: 'Support', noteIds: ['n2'] })
    const data = makeData({
      categories: [withDefinition, withoutDefinition],
      notes: [makeNote('n1', { answer: 'a' }), makeNote('n2', { answer: 'b' })]
    })
    const report = buildProjectReport(data, { ...NONE, includeNotes: true })
    expect(report.blocks).toContainEqual({ kind: 'paragraph', text: 'A sense of working alone.' })
    // "Support" has no definition -- its own paragraph block is just its note's answer, not an empty definition line.
    const supportIdx = report.blocks.findIndex((b) => b.kind === 'heading' && b.text === 'Support')
    expect(report.blocks[supportIdx + 1]).toEqual({ kind: 'paragraph', text: 'b' })
  })

  it('includeNotes lists a note not filed under any cluster in an "Unfiled notes" section', () => {
    const note = makeNote('n1', { answer: 'Standalone note.' })
    const data = makeData({ notes: [note] })
    const report = buildProjectReport(data, { ...NONE, includeNotes: true })
    const headings = report.blocks.filter((b) => b.kind === 'heading').map((b) => (b as { text: string }).text)
    expect(headings).toContain('Unfiled notes')
    expect(report.blocks).toContainEqual({ kind: 'paragraph', text: 'Standalone note.' })
  })

  it('includeNotes + includeVerbatim attaches the quote for a note on a segment', () => {
    const doc = makeDoc('d1', { paragraphs: ['some quoted text here'] })
    const segment: Segment = { id: 's1', documentId: 'd1', start: 5, end: 11, text: 'quoted' }
    const note = makeNote('n1', { answer: 'Noted.', attachedTo: { kind: 'segment', segmentId: 's1' } })
    const data = makeData({ documents: [doc], segments: [segment], notes: [note] })
    const report = buildProjectReport(data, { ...NONE, includeNotes: true, includeVerbatim: true, contextWords: 0 })
    // The passage and its source first, then the note.
    const i = report.blocks.findIndex((b) => b.kind === 'paragraph' && b.style === 'quote')
    expect(report.blocks.slice(i, i + 3)).toEqual([
      { kind: 'paragraph', text: 'quoted', style: 'quote' },
      { kind: 'paragraph', text: 'd1', style: 'meta' },
      { kind: 'paragraph', text: 'Noted.' }
    ])
  })

  it('codes + notes with clusters: each note inside its cluster, under the quote it is on', () => {
    const doc = makeDoc('d1', { title: 'Camille', paragraphs: ['first one here second'] })
    const segments: Segment[] = [
      { id: 's1', documentId: 'd1', start: 0, end: 5, text: 'first' },
      { id: 's2', documentId: 'd1', start: 15, end: 21, text: 'second' }
    ]
    const notes = [
      makeNote('n1', { answer: 'On first.', attachedTo: { kind: 'segment', segmentId: 's1' } }),
      makeNote('n2', { question: 'Why?', answer: 'Loose.', attachedTo: { kind: 'segment', segmentId: 's2' } }),
      makeNote('n3', { answer: 'Unfiled.' })
    ]
    const data = makeData({
      documents: [doc],
      segments,
      codes: [makeCode('a', { name: 'Fatigue' })],
      codings: [{ id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' }],
      categories: [makeCategory('t1', { name: 'Work', codeIds: ['a'], noteIds: ['n1', 'n2'] })],
      notes
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeNotes: true, includeVerbatim: true })
    expect(report.blocks).toEqual([
      { kind: 'heading', level: 2, text: 'Codes & notes' },
      { kind: 'heading', level: 3, text: '1 Work', color: '#222' },
      { kind: 'paragraph', text: 'Fatigue', style: 'label' },
      { kind: 'paragraph', text: 'first', style: 'quote' },
      { kind: 'paragraph', text: 'Camille', style: 'meta' },
      { kind: 'paragraph', lead: 'Analytic note: ', text: 'On first.' },
      { kind: 'paragraph', text: 'second', style: 'quote' },
      { kind: 'paragraph', text: 'Camille', style: 'meta' },
      { kind: 'paragraph', lead: 'Analytic note: ', text: 'Q: Why?' },
      { kind: 'paragraph', text: 'Loose.' },
      { kind: 'heading', level: 3, text: 'Unfiled notes' },
      { kind: 'paragraph', lead: 'Analytic note: ', text: 'Unfiled.' }
    ])
    // Without quotes, the note still follows the code applied to its passage.
    const bare = buildProjectReport(data, { ...NONE, includeCodes: true, includeNotes: true })
    const texts = bare.blocks.map((b) => (b.kind === 'table' ? '' : b.kind === 'paragraph' ? `${b.lead ?? ''}${b.text}` : b.text))
    expect(texts.indexOf('Analytic note: On first.')).toBe(texts.indexOf('Fatigue') + 1)
  })

  it('codes + notes: a note spanning more than a coded passage comes after the codes, with its own passage', () => {
    const doc = makeDoc('d1', { title: 'Camille', paragraphs: ['first one here second'] })
    const segments: Segment[] = [
      { id: 's1', documentId: 'd1', start: 0, end: 5, text: 'first' },
      { id: 'wide', documentId: 'd1', start: 0, end: 21, text: 'first one here second' }
    ]
    const data = makeData({
      documents: [doc],
      segments,
      codes: [makeCode('a', { name: 'Fatigue' })],
      codings: [{ id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' }],
      categories: [makeCategory('t1', { name: 'Work', codeIds: ['a'], noteIds: ['n1'] })],
      notes: [makeNote('n1', { answer: 'Across.', attachedTo: { kind: 'segment', segmentId: 'wide' } })]
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeNotes: true, includeVerbatim: true })
    expect(report.blocks.slice(2)).toEqual([
      { kind: 'paragraph', text: 'Fatigue', style: 'label' },
      { kind: 'paragraph', text: 'first', style: 'quote' },
      { kind: 'paragraph', text: 'Camille', style: 'meta' },
      { kind: 'paragraph', text: 'first one here second', style: 'quote' },
      { kind: 'paragraph', text: 'Camille', style: 'meta' },
      { kind: 'paragraph', lead: 'Analytic note: ', text: 'Across.' }
    ])
  })

  it('codes + notes in a project without codes: the section is just "Notes"', () => {
    const data = makeData({
      categories: [makeCategory('q1', { kind: 'question', name: 'Why?', noteIds: ['n1'] })],
      notes: [makeNote('n1', { question: 'Why?', answer: 'Because.' })]
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeNotes: true })
    expect(report.blocks[0]).toEqual({ kind: 'heading', level: 2, text: 'Notes' })
  })

  it('codes + notes: in a question-cluster, an answer to its own question does not repeat it', () => {
    const data = makeData({
      categories: [makeCategory('q1', { kind: 'question', name: 'Why?', noteIds: ['n1', 'n2'] })],
      notes: [makeNote('n1', { question: 'Why?', answer: 'Because.' }), makeNote('n2', { question: 'How?', answer: 'So.' })]
    })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeNotes: true })
    const texts = report.blocks.map((b) => (b.kind === 'table' ? '' : b.kind === 'paragraph' ? `${b.lead ?? ''}${b.text}` : b.text))
    expect(texts).toContain('Analytic note: Because.')
    expect(texts).toContain('Analytic note: Q: How?')
  })

  it('includeComparison adds a code x case table', () => {
    const doc = makeDoc('d1', { title: 'Interview A' })
    const segment: Segment = { id: 's1', documentId: 'd1', start: 0, end: 1, text: 'x' }
    const data = makeData({
      codes: [makeCode('a', { name: 'A' })],
      documents: [doc],
      segments: [segment],
      codings: [{ id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' }]
    })
    const report = buildProjectReport(data, { ...NONE, includeComparison: true })
    const table = report.blocks.find((b) => b.kind === 'table') as { headers: string[]; rows: string[][] }
    expect(table.headers).toEqual(['Code / item', 'Interview A'])
    expect(table.rows).toEqual([['A', '1']])
  })

  it('multiple sections can be included together in one report', () => {
    const data = makeData({ codes: [makeCode('a')], notes: [makeNote('n1')] })
    const report = buildProjectReport(data, { ...NONE, includeCodes: true, includeNotes: true })
    const headings = report.blocks.filter((b) => b.kind === 'heading').map((b) => (b as { text: string }).text)
    expect(headings).toContain('Codebook')
    expect(headings).toContain('Notes & clusters')
  })
})

const DRAFT_NONE: ResultsDraftOptions = {
  axis: 'theme',
  includeNotes: false,
  contextWords: 0,
  quotesPerItem: 0
}

/** The texts of a report's headings (style 'heading') or of its paragraphs
 * of one style. */
function textsOf(report: Report, style: 'heading' | ReportBlockStyle): string[] {
  return report.blocks.flatMap((b) => {
    if (b.kind === 'heading') return style === 'heading' ? [b.text] : []
    if (b.kind === 'paragraph') return (b.style ?? 'normal') === style ? [`${b.lead ?? ''}${b.text}`] : []
    return []
  })
}

/** The section headings only — the clusters' or cases', which carry a
 * color — not the opening tables'. */
function sectionHeadings(report: Report): string[] {
  return report.blocks.flatMap((b) => (b.kind === 'heading' && b.color ? [b.text] : []))
}

/** The blocks after the opening tables (participants, overview). */
function body(report: Report): Report['blocks'] {
  const lastTable = report.blocks.map((b) => b.kind).lastIndexOf('table')
  const afterTable = report.blocks[lastTable + 1]
  const skip = afterTable?.kind === 'paragraph' && afterTable.style === 'meta' ? 2 : 1
  return report.blocks.slice(lastTable + skip)
}

/** Two interviews; "Isolation" holds code a (and its child a1), both applied
 * to the same passage of Camille's, plus two more passages. */
function twoCaseData(overrides: Partial<ProjectData> = {}): ProjectData {
  const camille = makeDoc('d1', { title: 'Camille', importedAt: '0', paragraphs: ['first one here', 'second one', 'third'] })
  const thomas = makeDoc('d2', { title: 'Thomas', importedAt: '1', paragraphs: ['tired every evening'] })
  const segments: Segment[] = [
    { id: 's1', documentId: 'd1', start: 0, end: 5, text: 'first' },
    { id: 's2', documentId: 'd1', start: 16, end: 22, text: 'second' },
    { id: 's3', documentId: 'd1', start: 28, end: 33, text: 'third' },
    { id: 's4', documentId: 'd2', start: 0, end: 5, text: 'tired' }
  ]
  return makeData({
    documents: [thomas, camille],
    segments,
    codes: [makeCode('a', { name: 'Fatigue' }), makeCode('a1', { name: 'Evenings', parentId: 'a' }), makeCode('z', { name: 'Loose' })],
    codings: [
      { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
      { id: 'c2', segmentId: 's1', codeId: 'a1', createdAt: '0' },
      { id: 'c3', segmentId: 's2', codeId: 'a', createdAt: '0' },
      { id: 'c4', segmentId: 's3', codeId: 'a', createdAt: '0' },
      { id: 'c5', segmentId: 's4', codeId: 'a1', createdAt: '0' }
    ],
    categories: [makeCategory('t1', { name: 'Isolation', codeIds: ['a', 'a1'] })],
    ...overrides
  })
}

describe('shortCaseNames', () => {
  it('drops a trailing parenthesis and what comes before the last dash; duplicates keep their title', () => {
    const names = shortCaseNames([
      makeDoc('a', { title: 'Interview — Camille (ICU, 8 months)' }),
      makeDoc('b', { title: 'Thomas' }),
      makeDoc('c', { title: 'Group 1 - Parents' }),
      makeDoc('d', { title: 'Group 2 - Parents' })
    ])
    expect([...names.values()]).toEqual(['Camille', 'Thomas', 'Group 1 - Parents', 'Group 2 - Parents'])
  })
})

describe('buildResultsDraftReport', () => {
  it('by cluster: says so when there are no clusters yet', () => {
    const report = buildResultsDraftReport(makeData(), DRAFT_NONE)
    expect(textsOf(report, 'meta')).toEqual(['No clusters yet — group codes and notes into clusters first.'])
  })

  it('opens with a table of participants (short names, attributes) and an overview of the clusters', () => {
    const data = twoCaseData({
      documents: [
        makeDoc('d1', { title: 'Interview — Camille (ICU)', importedAt: '0', attributes: { Age: '24', Unit: 'ICU' } }),
        makeDoc('d2', { title: 'Thomas', importedAt: '1', attributes: { Unit: 'ER' } })
      ],
      categories: [
        makeCategory('t1', { name: 'Isolation', definition: 'Working alone.' }),
        makeCategory('t2', { name: 'Nights', parentCategoryId: 't1' })
      ]
    })
    const report = buildResultsDraftReport(data, DRAFT_NONE)
    expect(report.blocks.slice(0, 5)).toEqual([
      { kind: 'heading', level: 2, text: 'Participants' },
      { kind: 'paragraph', text: 'Who the interviews are with. Quotes below are signed with these names.', style: 'meta' },
      {
        kind: 'table',
        headers: ['Interview', 'Document', 'Age', 'Unit'],
        rows: [
          ['Camille', 'Interview — Camille (ICU)', '24', 'ICU'],
          ['Thomas', 'Thomas', '', 'ER']
        ]
      },
      { kind: 'heading', level: 2, text: 'Overview of clusters' },
      {
        kind: 'table',
        headers: ['Cluster', 'Definition'],
        rows: [
          ['1 Isolation', 'Working alone.'],
          ['    1.1 Nights', '']
        ]
      }
    ])
  })

  it('without case attributes, the participants table says how to add them', () => {
    const report = buildResultsDraftReport(twoCaseData(), DRAFT_NONE)
    expect(report.blocks[2]).toEqual({ kind: 'table', headers: ['Interview'], rows: [['Camille'], ['Thomas']] })
    expect(textsOf(report, 'meta')[1]).toMatch(/^No case attributes yet/)
  })

  it('by cluster: quotes item by item, the item naming its interviews, each quote signed, between two prompts', () => {
    const report = buildResultsDraftReport(twoCaseData(), DRAFT_NONE)
    expect(body(report)).toEqual([
      { kind: 'heading', level: 2, text: '1 Isolation', color: '#222' },
      { kind: 'paragraph', text: '[To write: introduce this cluster in two or three sentences.]', style: 'prompt' },
      { kind: 'paragraph', text: 'Fatigue — Camille, Thomas', style: 'label' },
      { kind: 'paragraph', text: '“first” (Camille)', style: 'quote' },
      { kind: 'paragraph', text: '“second” (Camille)', style: 'quote' },
      { kind: 'paragraph', text: '“third” (Camille)', style: 'quote' },
      { kind: 'paragraph', text: '“tired” (Thomas)', style: 'quote' },
      { kind: 'paragraph', text: '[To write: what does this cluster contribute to the research question?]', style: 'prompt' }
    ])
  })

  it('by cluster: keeps the first quotes per item, taken in turn from each interview, and says how many there are', () => {
    const report = buildResultsDraftReport(twoCaseData(), { ...DRAFT_NONE, quotesPerItem: 2 })
    expect(textsOf(report, 'quote')).toEqual(['“first” (Camille)', '“tired” (Thomas)'])
    expect(textsOf(report, 'meta')).toContain('2 of 4 quotes shown')
  })

  it('signs quotes with the picked case attributes, in order, skipping those a case lacks', () => {
    const data = twoCaseData({
      documents: [
        makeDoc('d1', { title: 'Camille', importedAt: '0', paragraphs: ['first'], attributes: { Unit: 'ICU', Age: '24' } }),
        makeDoc('d2', { title: 'Thomas', importedAt: '1', paragraphs: ['tired'], attributes: { Age: '30' } })
      ],
      segments: [
        { id: 's1', documentId: 'd1', start: 0, end: 5, text: 'first' },
        { id: 's4', documentId: 'd2', start: 0, end: 5, text: 'tired' }
      ]
    })
    const report = buildResultsDraftReport(data, { ...DRAFT_NONE, signatureAttributes: ['Unit', 'Age'] })
    expect(textsOf(report, 'quote')).toEqual(['“first” (Camille, ICU, 24)', '“tired” (Thomas, 30)'])
  })

  it('by cluster: a passage shown under one item is not repeated under the next; an unused item says so', () => {
    const data = twoCaseData({
      codes: [makeCode('a', { name: 'Fatigue' }), makeCode('b', { name: 'Evenings' }), makeCode('c', { name: 'Unused' })],
      codings: [
        { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
        { id: 'c2', segmentId: 's1', codeId: 'b', createdAt: '0' }
      ],
      categories: [makeCategory('t1', { name: 'Isolation', codeIds: ['a', 'b', 'c'] })]
    })
    const texts = body(buildResultsDraftReport(data, DRAFT_NONE)).map((b) => (b.kind === 'paragraph' ? b.text : ''))
    expect(texts.slice(2, 8)).toEqual([
      'Fatigue — Camille',
      '“first” (Camille)',
      'Evenings — Camille',
      '(its passages are quoted above)',
      'Unused',
      '(not yet applied to any passage)'
    ])
  })

  it('items per cluster: keeps the most shared items, or the first filed, and names the others', () => {
    const data = twoCaseData({
      codes: [makeCode('a', { name: 'Alone' }), makeCode('b', { name: 'Both' }), makeCode('c', { name: 'Never' })],
      codings: [
        { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
        { id: 'c2', segmentId: 's2', codeId: 'b', createdAt: '0' },
        { id: 'c3', segmentId: 's4', codeId: 'b', createdAt: '0' }
      ],
      categories: [makeCategory('t1', { name: 'Isolation', codeIds: ['a', 'b', 'c'] })]
    })
    const shared = buildResultsDraftReport(data, { ...DRAFT_NONE, itemsPerCluster: 1, itemOrder: 'shared' })
    expect(textsOf(shared, 'label')).toEqual(['Both — Camille, Thomas'])
    expect(textsOf(shared, 'quote')).toEqual(['“second” (Camille)', '“tired” (Thomas)'])
    expect(textsOf(shared, 'normal')).toEqual(['Other items: Alone (Camille); Never'])
    const filed = buildResultsDraftReport(data, { ...DRAFT_NONE, itemsPerCluster: 2 })
    expect(textsOf(filed, 'label')).toEqual(['Alone — Camille', 'Both — Camille, Thomas'])
    expect(textsOf(filed, 'normal')).toEqual(['Other items: Never'])
  })

  it("leaves out the notes on passages not shown because of a limit, keeps the others", () => {
    const data = twoCaseData({
      codes: [makeCode('a', { name: 'Alone' }), makeCode('b', { name: 'Both' })],
      codings: [
        { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
        { id: 'c2', segmentId: 's2', codeId: 'b', createdAt: '0' },
        { id: 'c3', segmentId: 's3', codeId: 'b', createdAt: '0' }
      ],
      categories: [makeCategory('t1', { name: 'Isolation', codeIds: ['a', 'b'], noteIds: ['n1', 'n2', 'n3'] })],
      notes: [
        makeNote('n1', { attachedTo: { kind: 'segment', segmentId: 's1' }, answer: 'On a named item.', createdAt: '1' }),
        makeNote('n2', { attachedTo: { kind: 'segment', segmentId: 's3' }, answer: 'On a hidden quote.', createdAt: '2' }),
        makeNote('n3', { answer: 'On the project.', createdAt: '3' })
      ]
    })
    const report = buildResultsDraftReport(data, {
      ...DRAFT_NONE,
      includeNotes: true,
      itemsPerCluster: 1,
      itemOrder: 'shared',
      quotesPerItem: 1
    })
    expect(textsOf(report, 'quote')).toEqual(['“second” (Camille)'])
    expect(textsOf(report, 'normal')).toEqual(['Other items: Alone (Camille)', 'Analytic note: On the project.'])
  })

  it('by cluster: a raw segment filed under the cluster comes under its own label', () => {
    const doc = makeDoc('d1', { title: 'Interview A', paragraphs: ['first segment second segment'] })
    const raw: Segment = { id: 's2', documentId: 'd1', start: 14, end: 20, text: 'second' }
    const data = makeData({ documents: [doc], segments: [raw], categories: [makeCategory('t1', { segmentIds: ['s2'] })] })
    const report = buildResultsDraftReport(data, DRAFT_NONE)
    expect(textsOf(report, 'label')).toEqual(['Passages filed directly here'])
    expect(textsOf(report, 'quote')).toEqual(['“second” (Interview A)'])
  })

  it('by cluster: context words wrap the quote, the coded part in brackets', () => {
    const report = buildResultsDraftReport(twoCaseData(), { ...DRAFT_NONE, contextWords: 2, quotesPerItem: 1 })
    expect(textsOf(report, 'quote')[0]).toBe('“[first] one here” (Camille)')
  })

  it('by cluster: a parent with nothing of its own is a part title with its prompt; an empty leaf says so', () => {
    const parent = makeCategory('p', { name: 'Work' })
    const child = makeCategory('c', { name: 'Load', parentCategoryId: 'p' })
    const report = buildResultsDraftReport(makeData({ categories: [parent, child] }), DRAFT_NONE)
    expect(body(report)).toEqual([
      { kind: 'heading', level: 2, text: '1 Work', color: '#222' },
      {
        kind: 'paragraph',
        text: '[To write: introduce this cluster and its sub-clusters in two or three sentences.]',
        style: 'prompt'
      },
      { kind: 'heading', level: 3, text: '1.1 Load', color: '#222' },
      { kind: 'paragraph', text: '(nothing filed here yet)', style: 'meta' }
    ])
  })

  it('by cluster: a note sits under the quote it is on; the others follow the items, with their passage', () => {
    const theme = makeCategory('t1', { name: 'Isolation', codeIds: ['a', 'a1'], noteIds: ['n1', 'n2', 'n3', 'n4'] })
    const wide: Segment = { id: 'w', documentId: 'd1', start: 0, end: 22, text: 'first one here\n\nsecond' }
    const notes = [
      makeNote('n1', { attachedTo: { kind: 'segment', segmentId: 's2' }, answer: 'On the passage.', createdAt: '1' }),
      makeNote('n2', { attachedTo: { kind: 'document', documentId: 'd2' }, answer: 'On Thomas.', createdAt: '2' }),
      makeNote('n3', { attachedTo: { kind: 'category', categoryId: 't1' }, answer: 'On the cluster.', createdAt: '3' }),
      makeNote('n4', { attachedTo: { kind: 'segment', segmentId: 'w' }, answer: 'Across two.', createdAt: '4' })
    ]
    const data = twoCaseData({ categories: [theme], notes })
    data.segments.push(wide)
    const report = buildResultsDraftReport(data, { ...DRAFT_NONE, includeNotes: true })
    const texts = body(report).map((b) => (b.kind === 'paragraph' ? `${b.lead ?? ''}${b.text}` : ''))
    expect(texts.slice(3)).toEqual([
      '“first” (Camille)',
      '“second” (Camille)',
      'Analytic note: On the passage.',
      '“third” (Camille)',
      '“tired” (Thomas)',
      'Analytic note: On Thomas.',
      'Analytic note: On the cluster.',
      '“first one here\n\nsecond” (Camille)',
      'Analytic note: Across two.',
      '[To write: what does this cluster contribute to the research question?]'
    ])
    const withoutNotes = buildResultsDraftReport(data, { ...DRAFT_NONE, includeNotes: false })
    expect(textsOf(withoutNotes, 'normal')).toEqual([])
  })

  it('by case: a note sits under its quote, which is not signed (the interview is the heading)', () => {
    const notes = [makeNote('n1', { attachedTo: { kind: 'segment', segmentId: 's4' }, answer: 'Tired.' })]
    const report = buildResultsDraftReport(twoCaseData({ notes }), { ...DRAFT_NONE, axis: 'case', includeNotes: true })
    const texts = report.blocks.map((b) => (b.kind === 'paragraph' ? `${b.lead ?? ''}${b.text}` : ''))
    const from = texts.indexOf('“tired”')
    expect(texts.slice(from, from + 2)).toEqual(['“tired”', 'Analytic note: Tired.'])
  })

  it('a cluster definition is an intro paragraph, right under its heading', () => {
    const theme = makeCategory('t1', { name: 'Isolation', codeIds: ['a'], definition: 'Working alone.' })
    const report = buildResultsDraftReport(twoCaseData({ categories: [theme] }), DRAFT_NONE)
    expect(body(report)[1]).toEqual({ kind: 'paragraph', text: 'Working alone.', style: 'intro' })
  })

  it('does not number sections when cluster names already carry their own numbers', () => {
    const categories = [
      makeCategory('q1', { kind: 'question', name: '[1] Why?' }),
      makeCategory('q2', { kind: 'question', name: 'How?' })
    ]
    const report = buildResultsDraftReport(makeData({ categories }), { ...DRAFT_NONE, axis: 'question' })
    expect(sectionHeadings(report)).toEqual(['“[1] Why?”', '“How?”'])
    for (const name of ['1. Work', '2) Work', '1.2 Work', 'IV. Work', '(3) Work', 'b) Work']) {
      const themed = buildResultsDraftReport(makeData({ categories: [makeCategory('t', { name })] }), DRAFT_NONE)
      expect(sectionHeadings(themed)).toEqual([name])
    }
    for (const name of ['3 axes', 'Idées', '2024 reform']) {
      const themed = buildResultsDraftReport(makeData({ categories: [makeCategory('t', { name })] }), DRAFT_NONE)
      expect(sectionHeadings(themed)).toEqual([`1 ${name}`])
    }
  })

  it('in French: title, tables, labels, quote marks and prompts', () => {
    const report = buildResultsDraftReport(twoCaseData(), { ...DRAFT_NONE, language: 'fr', quotesPerItem: 2 })
    expect(report.title).toBe('Project — Brouillon de résultats (par cluster)')
    expect(textsOf(report, 'heading')).toEqual([
      'Caractéristiques de la population enquêtée',
      "Vue d'ensemble des clusters",
      '1 Isolation'
    ])
    expect(textsOf(report, 'label')).toEqual(['Fatigue — Camille, Thomas'])
    expect(textsOf(report, 'quote')[0]).toBe('« first » (Camille)')
    expect(textsOf(report, 'meta')).toContain('2 citations sur 4')
    expect(textsOf(report, 'prompt')).toEqual([
      '[À rédiger : présenter ce cluster en deux ou trois phrases.]',
      '[À rédiger : ce que ce cluster apporte à la question de recherche.]'
    ])
  })

  it('by question: only kind "question" clusters, numbered among themselves, in the overview too', () => {
    const theme = makeCategory('t1', { name: 'A theme' })
    const question = makeCategory('q1', { kind: 'question', name: 'Why?', parentCategoryId: 't1' })
    const sub = makeCategory('q2', { kind: 'question', name: 'How?', parentCategoryId: 'q1' })
    const other = makeCategory('q3', { kind: 'question', name: 'When?' })
    const data = makeData({ categories: [theme, question, sub, other] })
    const report = buildResultsDraftReport(data, { ...DRAFT_NONE, axis: 'question' })
    expect(report.blocks[0]).toEqual({ kind: 'heading', level: 2, text: 'Overview of questions' })
    expect(sectionHeadings(report)).toEqual(['1 “Why?”', '1.1 “How?”', '2 “When?”'])
  })

  it('opens a question with its earlier wordings and its synthetic answer, instead of the prompt to announce it', () => {
    const question = makeCategory('q1', {
      kind: 'question',
      name: 'How do they cope?',
      formerNames: [{ name: 'What helps?', until: '2026-12-01T10:00:00.000Z' }],
      synthesis: 'Mostly through colleagues.',
      codeIds: ['a']
    })
    const report = buildResultsDraftReport(twoCaseData({ categories: [question] }), {
      ...DRAFT_NONE,
      axis: 'question',
      language: 'fr'
    })
    expect(textsOf(report, 'meta')).toContain('Formulations antérieures de cette question : « What helps? » (01/12/2026)')
    expect(textsOf(report, 'normal')).toContain('Réponse synthétique : Mostly through colleagues.')
    const announce = '[À rédiger : présenter cette question en une ou deux phrases.]'
    expect(textsOf(report, 'prompt')).not.toContain(announce)
    const without = buildResultsDraftReport(twoCaseData({ categories: [{ ...question, synthesis: '' }] }), {
      ...DRAFT_NONE,
      axis: 'question',
      language: 'fr'
    })
    expect(textsOf(without, 'prompt')).toContain(announce)
  })

  it('IPA: one section per group theme, each participant with their personal theme, located quotes and statements', () => {
    // Camille's PET "Alone" holds code a (passages s1–s3), Thomas's "Tired" a
    // note-statement on s4; the group theme "Worn out" gathers both.
    const data = twoCaseData({
      numbering: 'line',
      codes: [makeCode('a', { name: 'Feeling alone' })],
      codings: [
        { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
        { id: 'c3', segmentId: 's2', codeId: 'a', createdAt: '0' }
      ],
      notes: [makeNote('n1', { answer: 'Drained at night', attachedTo: { kind: 'segment', segmentId: 's4' } })],
      categories: [
        makeCategory('get', { name: 'Worn out', groupTheme: true }),
        makeCategory('pet1', { name: 'Alone', parentCategoryId: 'get', codeIds: ['a'] }),
        makeCategory('pet2', { name: 'Tired', parentCategoryId: 'get', noteIds: ['n1'] })
      ]
    })
    const report = buildResultsDraftReport(data, { ...DRAFT_NONE, axis: 'ipa', language: 'fr', quotesPerItem: 1 })
    expect(report.title).toBe('Project — Brouillon de résultats (IPA, par thème expérientiel de groupe)')
    expect(sectionHeadings(report)).toEqual(['1 Worn out'])
    expect(textsOf(report, 'label')).toEqual(['Camille — Alone', 'Thomas — Tired'])
    expect(textsOf(report, 'quote')).toEqual(['« first » (Camille, l. 1)', '« tired » (Thomas, l. 1)'])
    expect(textsOf(report, 'normal')).toEqual(['Énoncé expérientiel : Feeling alone', 'Énoncé expérientiel : Drained at night'])
    expect(textsOf(report, 'meta')).toContain('Présent chez 2 participants sur 2 : Camille, Thomas.')
    expect(textsOf(report, 'meta')).toContain('1 citation sur 2')
  })

  it('a question among themes gets the question prompts', () => {
    const data = twoCaseData({ categories: [makeCategory('q1', { kind: 'question', name: 'Why?', codeIds: ['a'] })] })
    expect(textsOf(buildResultsDraftReport(data, DRAFT_NONE), 'prompt')).toEqual([
      '[To write: introduce this question in a sentence or two.]',
      '[To write: what does this evidence suggest as an answer?]'
    ])
  })

  it("by question: an answer-note to the section's own question shows just its answer", () => {
    const question = makeCategory('q1', { kind: 'question', name: 'Why?', noteIds: ['n1', 'n2'] })
    const notes = [
      makeNote('n1', { question: 'why? ', answer: 'Because.', createdAt: '1' }),
      makeNote('n2', { question: 'Something else?', answer: 'Other.', createdAt: '2' })
    ]
    const report = buildResultsDraftReport(makeData({ categories: [question], notes }), {
      ...DRAFT_NONE,
      axis: 'question',
      includeNotes: true
    })
    expect(textsOf(report, 'normal')).toEqual(['Analytic note: Because.', 'Analytic note: Q: Something else?', 'Other.'])
  })

  it('by question: says so when there are no question-clusters yet', () => {
    const data = makeData({ categories: [makeCategory('t1', { name: 'A theme' })] })
    const report = buildResultsDraftReport(data, { ...DRAFT_NONE, axis: 'question' })
    expect(textsOf(report, 'meta')).toEqual([
      'No question-clusters yet — an analytic question is a cluster whose kind is set to question.'
    ])
  })

  it('by case: one section per document, its passages grouped by top-level cluster, others by code', () => {
    const data = twoCaseData({
      codings: [
        { id: 'c1', segmentId: 's1', codeId: 'a', createdAt: '0' },
        { id: 'c3', segmentId: 's2', codeId: 'z', createdAt: '0' },
        { id: 'c5', segmentId: 's4', codeId: 'a1', createdAt: '0' }
      ],
      categories: [
        makeCategory('w', { name: 'Work' }),
        makeCategory('t1', { name: 'Isolation', codeIds: ['a'], parentCategoryId: 'w' })
      ]
    })
    const report = buildResultsDraftReport(data, { ...DRAFT_NONE, axis: 'case' })
    expect(textsOf(report, 'heading')).toEqual(['Participants', 'Camille', 'Work', 'Other coded passages', 'Thomas', 'Work'])
    expect(textsOf(report, 'label')).toEqual(['Isolation', 'Loose', 'Isolation'])
    expect(textsOf(report, 'quote')).toEqual(['“first”', '“second”', '“tired”'])
    expect(textsOf(report, 'prompt').filter((p) => p.includes('characterizes'))).toHaveLength(2)
  })

  it('by case: a cluster made of notes on passages (a hypothesis) shows those passages, each with its note', () => {
    const data = twoCaseData({
      codings: [],
      notes: [
        makeNote('n1', { answer: 'why first', attachedTo: { kind: 'segment', segmentId: 's1' } }),
        makeNote('n2', { answer: 'why tired', attachedTo: { kind: 'segment', segmentId: 's4' } })
      ],
      categories: [makeCategory('h', { name: 'Hypothesis', noteIds: ['n1', 'n2'] })]
    })
    const report = buildResultsDraftReport(data, { ...DRAFT_NONE, axis: 'case', includeNotes: true })
    expect(textsOf(report, 'heading')).toEqual(['Participants', 'Camille', 'Hypothesis', 'Thomas', 'Hypothesis'])
    expect(textsOf(report, 'quote')).toEqual(['“first”', '“tired”'])
    const texts = body(report).map((b) => (b.kind === 'paragraph' ? `${b.lead ?? ''}${b.text}` : ''))
    expect(texts.findIndex((t) => t.includes('why first'))).toBe(texts.indexOf('“first”') + 1)
  })

  it('by case: says when a case has no coded passages, or when there are no documents', () => {
    const data = makeData({ documents: [makeDoc('d1', { title: 'Case A' })] })
    expect(textsOf(buildResultsDraftReport(data, { ...DRAFT_NONE, axis: 'case' }), 'meta')).toContain(
      '(no coded passages in this case yet)'
    )
    expect(textsOf(buildResultsDraftReport(makeData(), { ...DRAFT_NONE, axis: 'case' }), 'meta')).toEqual(['No documents yet.'])
  })
})

describe('hasComparisonData', () => {
  it('false with no documents or no codes, true once both exist', () => {
    expect(hasComparisonData(makeData())).toBe(false)
    expect(hasComparisonData(makeData({ documents: [makeDoc('d1')] }))).toBe(false)
    expect(hasComparisonData(makeData({ codes: [makeCode('a')] }))).toBe(false)
    expect(hasComparisonData(makeData({ documents: [makeDoc('d1')], codes: [makeCode('a')] }))).toBe(true)
  })
})
