import { describe, expect, it } from 'vitest'
import { buildAqaCanevas, foldQuestion, matchingQuestion, noteDocumentId } from './aqaCanevas'
import type { CategoryRecord, NoteRecord, ProjectData } from '@shared/types'

function question(id: string, overrides: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    id,
    kind: 'question',
    name: id,
    color: '#000',
    definition: '',
    codeIds: [],
    noteIds: [],
    segmentIds: [],
    parentCategoryId: null,
    createdAt: id,
    ...overrides
  }
}
function note(id: string, attachedTo: NoteRecord['attachedTo'], q: string | null, createdAt = id): NoteRecord {
  return { id, question: q, answer: `answer ${id}`, tags: [], noteCategoryId: null, attachedTo, createdAt, updatedAt: createdAt }
}

const data = {
  documents: [
    { id: 'a', title: 'A', paragraphs: ['x'], sourceFormat: 'txt', assetRelPath: null, importedAt: '1', attributes: {} },
    { id: 'b', title: 'B', paragraphs: ['x'], sourceFormat: 'txt', assetRelPath: null, importedAt: '2', attributes: {} }
  ],
  segments: [
    { id: 's1', documentId: 'a', start: 0, end: 1, text: 'x' },
    { id: 's2', documentId: 'b', start: 0, end: 1, text: 'y' }
  ],
  codes: [],
  codings: [],
  notes: [
    note('n2', { kind: 'segment', segmentId: 's2' }, 'How do they cope?', '2'),
    note('n1', { kind: 'segment', segmentId: 's1' }, 'How do they cope?', '1'),
    note('n3', { kind: 'document', documentId: 'a' }, 'Who helps?'),
    note('n4', { kind: 'segment', segmentId: 's1' }, 'Not filed yet'),
    note('n5', { kind: 'segment', segmentId: 's1' }, null)
  ],
  categories: [
    question('q1', { noteIds: ['n2', 'n1'] }),
    question('q2', { parentCategoryId: 'q1', noteIds: ['n3'] }),
    { ...question('theme'), kind: 'theme' },
    question('q3', { parentCategoryId: 'theme', segmentIds: ['s2'] })
  ]
} as unknown as ProjectData

describe('buildAqaCanevas', () => {
  const canevas = buildAqaCanevas(data)

  it('lays out the questions as a tree, a question inside a theme starting a branch', () => {
    expect(canevas.questions.map((q) => [q.cluster.id, q.depth])).toEqual([
      ['q1', 0],
      ['q2', 1],
      ['q3', 0]
    ])
  })

  it('gives each question its answers in the order written, and the interviews they cover', () => {
    const [q1, q2, q3] = canevas.questions
    expect(q1.answers.map((n) => n.id)).toEqual(['n1', 'n2'])
    expect(q1.documentIds).toEqual(['a', 'b'])
    expect(q2.documentIds).toEqual(['a'])
    expect(q3.documentIds).toEqual(['b'])
    expect(canevas.caseCount).toBe(2)
  })

  it('lists the notes asking a question that no question holds', () => {
    expect(canevas.unfiled.map((n) => n.id)).toEqual(['n4'])
  })
})

describe('noteDocumentId', () => {
  it('finds the interview of a note on a passage or on a document, none otherwise', () => {
    expect(noteDocumentId(data, data.notes[0])).toBe('b')
    expect(noteDocumentId(data, data.notes[2])).toBe('a')
    expect(noteDocumentId(data, note('p', { kind: 'project' }, 'x'))).toBeNull()
  })
})

describe('matchingQuestion', () => {
  it('finds the question worded the same, whatever the accents, case, spacing or final mark', () => {
    expect(foldQuestion('  Qu’est-ce qui les ÉFFRAIE ?')).toBe(foldQuestion("qu'est-ce qui les effraie"))
    const withQuestion = { ...data, categories: [question('q', { name: 'How do they cope?' })] } as unknown as ProjectData
    expect(matchingQuestion(withQuestion, 'how do they  cope')?.id).toBe('q')
    expect(matchingQuestion(withQuestion, 'Who helps?')).toBeNull()
    expect(matchingQuestion(withQuestion, null)).toBeNull()
  })
})
