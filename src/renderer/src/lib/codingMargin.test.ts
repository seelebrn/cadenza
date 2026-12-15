import { describe, expect, it } from 'vitest'
import { buildCodingMargin, MAX_LANES, NOTE_COLOR } from './codingMargin'
import type { CodeNode, Coding, NoteRecord, Segment } from '@shared/types'

// Two paragraphs: "hello world" (0-11), separator, "second one" (13-23).
const STARTS = [0, 13]
const LENGTHS = [11, 10]

function code(id: string, name: string): CodeNode {
  return { id, kind: 'code', name, color: `#${id}${id}${id}`, definition: '', parentId: null, createdAt: '0' }
}
function seg(id: string, start: number, end: number, documentId = 'd1'): Segment {
  return { id, documentId, start, end, text: '' }
}
function coding(id: string, segmentId: string, codeId: string): Coding {
  return { id, segmentId, codeId, createdAt: '0' }
}
function note(id: string, segmentId: string, overrides: Partial<NoteRecord> = {}): NoteRecord {
  return {
    id,
    question: null,
    answer: 'A note',
    tags: [],
    noteCategoryId: null,
    attachedTo: { kind: 'segment', segmentId },
    createdAt: '0',
    updatedAt: '0',
    ...overrides
  }
}

describe('buildCodingMargin', () => {
  it('labels every code on a passage in the paragraph where it starts, with a bar per covered paragraph', () => {
    const margin = buildCodingMargin('d1', STARTS, LENGTHS, {
      codes: [code('a', 'Alpha'), code('b', 'Beta')],
      segments: [seg('s1', 6, 11), seg('s2', 0, 18)],
      codings: [coding('c1', 's1', 'a'), coding('c2', 's2', 'b')],
      notes: []
    })
    expect(margin[0].labels.map((l) => l.label)).toEqual(['Beta', 'Alpha'])
    expect(margin[0].bars).toEqual([
      { key: 'c2', kind: 'code', color: '#bbb', start: 0, end: 11, lane: 0 },
      { key: 'c1', kind: 'code', color: '#aaa', start: 6, end: 11, lane: 1 }
    ])
    // The spanning passage is named once, but its bar continues.
    expect(margin[1].labels).toEqual([])
    expect(margin[1].bars).toEqual([{ key: 'c2', kind: 'code', color: '#bbb', start: 0, end: 5, lane: 0 }])
  })

  it('shows notes on passages, by their question or else their text, shortened', () => {
    const long = 'x'.repeat(100)
    const margin = buildCodingMargin('d1', STARTS, LENGTHS, {
      codes: [],
      segments: [seg('s1', 13, 19)],
      codings: [],
      notes: [
        note('n1', 's1', { question: 'Why  here?' }),
        note('n2', 's1', { answer: long }),
        { ...note('n3', 's1'), attachedTo: { kind: 'document', documentId: 'd1' } }
      ]
    })
    expect(margin[0].labels).toEqual([])
    expect(margin[1].labels.map((l) => [l.kind, l.label, l.color])).toEqual([
      ['note', 'Why here?', NOTE_COLOR],
      ['note', `${'x'.repeat(79)}…`, NOTE_COLOR]
    ])
  })

  it('ignores other documents and missing codes', () => {
    const margin = buildCodingMargin('d1', STARTS, LENGTHS, {
      codes: [code('a', 'Alpha')],
      segments: [seg('s1', 0, 5, 'd2'), seg('s2', 0, 5)],
      codings: [coding('c1', 's1', 'a'), coding('c2', 's2', 'gone')],
      notes: []
    })
    expect(margin[0]).toEqual({ labels: [], bars: [] })
  })

  it('caps the side-by-side bars', () => {
    const n = MAX_LANES + 2
    const codes = Array.from({ length: n }, (_, i) => code(String(i), `C${i}`))
    const margin = buildCodingMargin('d1', STARTS, LENGTHS, {
      codes,
      segments: [seg('s1', 0, 5)],
      codings: codes.map((c, i) => coding(`c${i}`, 's1', c.id)),
      notes: []
    })
    expect(margin[0].labels).toHaveLength(n)
    expect(Math.max(...margin[0].bars.map((b) => b.lane))).toBe(MAX_LANES - 1)
  })

  it('gives a note its type, its full text and its color, notes coming in the order of their types', () => {
    const margin = buildCodingMargin('d1', STARTS, LENGTHS, {
      codes: [],
      segments: [seg('s1', 0, 5)],
      codings: [],
      notes: [
        note('n1', 's1', { noteCategoryId: 'conc', answer: 'What it may mean' }),
        note('n2', 's1', { noteCategoryId: 'desc', answer: 'What is said, at length' }),
        note('n3', 's1', { answer: 'Untyped', question: 'Why?' })
      ],
      noteCategories: [
        { id: 'desc', name: 'Descriptive', color: '#22c55e', createdAt: '0' },
        { id: 'conc', name: 'Conceptual', color: '#ef4444', createdAt: '0' }
      ]
    })
    expect(margin[0].labels.map((l) => [l.key, l.color, l.note])).toEqual([
      ['n2', '#22c55e', { question: null, text: 'What is said, at length', categoryName: 'Descriptive' }],
      ['n1', '#ef4444', { question: null, text: 'What it may mean', categoryName: 'Conceptual' }],
      ['n3', NOTE_COLOR, { question: 'Why?', text: 'Untyped', categoryName: null }]
    ])
  })
})

