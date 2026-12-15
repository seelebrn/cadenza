import { describe, expect, it } from 'vitest'
import type { ProjectData } from '@shared/types'
import { journalEntries, reflexiveTypeId } from './journal'

const note = (id: string, createdAt: string, extra: object) => ({
  id, question: null, answer: id, tags: [], createdAt, updatedAt: createdAt, ...extra
})

describe('journalEntries', () => {
  const data = {
    noteCategories: [
      { id: 'r', name: 'Note réflexive', color: '#000' },
      { id: 'd', name: 'Note Descriptive', color: '#000' }
    ],
    notes: [
      note('late-reflexive', '2026-03-01', { noteCategoryId: 'r', attachedTo: { kind: 'document', documentId: 'x' } }),
      note('descriptive', '2026-01-01', { noteCategoryId: 'd', attachedTo: { kind: 'document', documentId: 'x' } }),
      note('project-memo', '2026-02-01', { attachedTo: { kind: 'project' } }),
      note('early-reflexive', '2026-01-15', { noteCategoryId: 'r', attachedTo: { kind: 'segment', segmentId: 's' } })
    ]
  } as unknown as ProjectData

  it('keeps reflexive notes and project-level notes, oldest first', () => {
    expect(journalEntries(data).map((n) => n.id)).toEqual(['early-reflexive', 'project-memo', 'late-reflexive'])
  })

  it('finds the reflexive type whatever its accents', () => {
    expect(reflexiveTypeId(data)).toBe('r')
    expect(reflexiveTypeId({ ...data, noteCategories: [{ id: 'e', name: 'Reflexive memo', color: '' }] } as ProjectData)).toBe('e')
  })
})
