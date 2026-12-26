import { describe, expect, it } from 'vitest'
import { importLlmCodes, parseLlmCodes, type LlmCodesPayload } from './llmCodesImport'
import { normalizeProjectData } from './normalizeProject'
import { joinParagraphs } from './text'
import type { ProjectData } from './types'

function makeData(overrides: Partial<ProjectData> = {}): ProjectData {
  return normalizeProjectData({
    schemaVersion: 2,
    id: 'p',
    name: 'Test',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    documents: [],
    segments: [],
    codes: [],
    codings: [],
    notes: [],
    noteCategories: [],
    categories: [],
    boards: [{ id: 'b', name: 'Main board', isDefault: true }],
    boardItems: [],
    boardClusters: [],
    boardLinks: [],
    clusterLinks: [],
    ...overrides
  })
}

function makePayload(overrides: Partial<LlmCodesPayload> = {}): LlmCodesPayload {
  return {
    format: 'llm-codes',
    version: 1,
    model: 'mistral-small',
    codes: [
      { id: 'C1', name: 'Fatigue' },
      { id: 'C2', name: 'Honte', parent_id: 'C1' }
    ],
    documents: [{ id: 'D1', title: 'Thread A', author: 'anon', score: 3 }],
    segments: [
      { id: 'S2', doc_id: 'D1', order: 2, text: 'Puis plus rien.', code_ids: ['C2'] },
      { id: 'S1', doc_id: 'D1', order: 1, text: ' Je tenais. ', code_ids: ['C1', 'C2'], justification: 'Endurance' }
    ],
    ...overrides
  }
}

const withText = (text: string): LlmCodesPayload['documents'] => [{ id: 'D1', title: 'Thread A', text }]
const passage = (text: string) => ({ doc_id: 'D1', text, code_ids: ['C1'] })

function expectVerbatim(data: ProjectData): void {
  for (const s of data.segments) {
    const doc = data.documents.find((d) => d.id === s.documentId)!
    expect(s.text).toBe(joinParagraphs(doc.paragraphs).slice(s.start, s.end))
  }
}

describe('parseLlmCodes', () => {
  it('rejects what is not an llm-codes file', () => {
    const bad: unknown[] = [
      null,
      [],
      { ...makePayload(), format: 'other' },
      { ...makePayload(), codes: undefined },
      { ...makePayload(), segments: [{ text: 'x', code_ids: [] }] }
    ]
    for (const raw of bad) expect(parseLlmCodes(raw)).toHaveProperty('error')
    expect(parseLlmCodes(makePayload())).toHaveProperty('payload')
  })
})

describe('importLlmCodes', () => {
  it('rebuilds documents from their segments, in order, with exact offsets', () => {
    const { data, report } = importLlmCodes(makeData(), makePayload())
    expect(data.documents[0].paragraphs).toEqual(['Je tenais.', 'Puis plus rien.'])
    expect(data.documents[0].attributes).toEqual({ author: 'anon', score: '3' })
    expect(report).toMatchObject({ codes: 2, documentsCreated: 1, segments: 2, codings: 3, notes: 1, skipped: [] })
    expectVerbatim(data)
  })

  it('places a sentence said twice at two places', () => {
    const payload = makePayload({ documents: withText('Stop.\n\nStop.'), segments: [passage('Stop.'), passage('Stop.')] })
    const { data } = importLlmCodes(makeData(), payload)
    expect(data.segments.map((s) => s.start)).toEqual([0, 7])
  })

  it('tolerates whitespace differences but stores the words of the document', () => {
    const payload = makePayload({
      documents: withText('Je  tenais\r\nencore.\r\n\r\nFin.'),
      segments: [passage('Je tenais encore.')]
    })
    const { data } = importLlmCodes(makeData(), payload)
    expect(data.segments[0].text).toBe('Je  tenais\nencore.')
    expectVerbatim(data)
  })

  it('skips and reports what it cannot place', () => {
    const payload = makePayload({
      documents: withText('Bonjour.'),
      segments: [
        passage('Absent.'),
        { doc_id: 'D9', text: 'Bonjour.', code_ids: ['C1'] },
        { doc_id: 'D1', text: 'Bonjour.', code_ids: ['C9', 'C1'] }
      ]
    })
    const { data, report } = importLlmCodes(makeData(), payload)
    expect(report.skipped).toHaveLength(3)
    expect(data.codings).toHaveLength(1)
  })

  it('leaves a document matched by title untouched', () => {
    const first = importLlmCodes(makeData(), makePayload({ documents: withText('Avant. Je tenais.'), segments: [] }))
    const second = importLlmCodes(
      first.data,
      makePayload({ documents: [{ id: 'D1', title: ' thread a ' }], segments: [passage('Je tenais.')] })
    )
    expect(second.report).toMatchObject({ documentsMatched: 1, documentsCreated: 0, codings: 1 })
    expect(second.data.documents).toEqual(first.data.documents)
  })

  it('marks what the model made, and only that', () => {
    const human = makeData({
      codes: [
        { id: 'h', kind: 'code', name: 'FATIGUE', color: '#000000', definition: '', parentId: null, createdAt: '' }
      ]
    })
    const { data, report } = importLlmCodes(human, makePayload())
    expect(report).toMatchObject({ codes: 1, codesReused: 1 })
    expect(data.codes.find((c) => c.id === 'h')?.origin).toBeUndefined()
    expect(data.codes.find((c) => c.name === 'Honte')).toMatchObject({ origin: 'llm', parentId: 'h' })
    expect(data.codings.every((c) => c.origin === 'llm' && c.model === 'mistral-small')).toBe(true)
  })

  it('ignores a parent that loops back', () => {
    const payload = makePayload({
      codes: [
        { id: 'C1', name: 'A', parent_id: 'C2' },
        { id: 'C2', name: 'B', parent_id: 'C1' }
      ]
    })
    const { data } = importLlmCodes(makeData(), payload)
    expect(data.codes).toHaveLength(2)
    expect(data.codes.filter((c) => c.parentId === null)).toHaveLength(1)
  })

  it('files justifications under one note type', () => {
    const { data } = importLlmCodes(makeData(), makePayload())
    const types = data.noteCategories.filter((c) => c.name === 'LLM justification')
    expect(types).toHaveLength(1)
    expect(data.notes[0]).toMatchObject({ noteCategoryId: types[0].id, tags: ['llm', 'mistral-small'] })
  })

  it('adds nothing when the same file is imported twice', () => {
    const once = importLlmCodes(makeData(), makePayload())
    const twice = importLlmCodes(once.data, makePayload())
    expect(twice.report).toMatchObject({ codes: 0, documentsCreated: 0, segments: 0, codings: 0, notes: 0 })
    expect(twice.data).toEqual(once.data)
  })

  it('survives a save and reopen', () => {
    const { data } = importLlmCodes(makeData(), makePayload())
    expect(normalizeProjectData(JSON.parse(JSON.stringify(data)))).toEqual(data)
  })
})

describe('the bundled example file', () => {
  it('imports whole', async () => {
    const { default: raw } = await import('../../resources/sample-projects/llm-codes-example.json')
    const parsed = parseLlmCodes(raw)
    if ('error' in parsed) throw new Error(parsed.error)
    expect(importLlmCodes(makeData(), parsed.payload).report).toMatchObject({ codes: 2, codings: 2, notes: 1, skipped: [] })
  })
})
