import { describe, expect, it } from 'vitest'
import { belowHalf, buildIpaWorkshop } from './ipaWorkshop'
import type { CategoryRecord, CodeNode, DocumentRecord, ProjectData, Segment } from '@shared/types'

function doc(id: string, title: string, importedAt: string): DocumentRecord {
  return { id, title, paragraphs: ['x'], sourceFormat: 'txt', assetRelPath: null, importedAt, attributes: {} }
}
function code(id: string): CodeNode {
  return { id, kind: 'code', name: id, color: '#000', definition: '', parentId: null, createdAt: '0' }
}
function cluster(id: string, name: string, overrides: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    id,
    kind: 'theme',
    name,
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
function project(categories: CategoryRecord[]): ProjectData {
  const segments: Segment[] = [
    { id: 'sc1', documentId: 'c', start: 0, end: 1, text: 'a' },
    { id: 'sc2', documentId: 'c', start: 2, end: 3, text: 'b' },
    { id: 'st1', documentId: 't', start: 0, end: 1, text: 'c' }
  ]
  return {
    documents: [doc('c', 'Interview — Camille (ICU)', '1'), doc('t', 'Interview — Thomas (ER)', '2')],
    segments,
    codes: [code('k1'), code('k2'), code('k3')],
    codings: [
      { id: 'g1', segmentId: 'sc1', codeId: 'k1', createdAt: '0' },
      { id: 'g2', segmentId: 'sc2', codeId: 'k2', createdAt: '0' },
      { id: 'g3', segmentId: 'st1', codeId: 'k3', createdAt: '0' }
    ],
    notes: [],
    noteCategories: [],
    categories
  } as unknown as ProjectData
}

describe('buildIpaWorkshop', () => {
  it('finds each participant\'s PETs, through their folder, with their sub-themes left inside', () => {
    const data = project([
      cluster('folderC', 'Camille'),
      cluster('pet1', 'Alone at night', { parentCategoryId: 'folderC', codeIds: ['k1'] }),
      cluster('sub', 'Calling for help', { parentCategoryId: 'pet1', codeIds: ['k2'] }),
      cluster('pet2', 'Thrown in', { codeIds: ['k3'] }),
      cluster('emptyGet', 'Being left alone')
    ])
    const workshop = buildIpaWorkshop(data)
    expect(workshop.cases.map((c) => [c.shortName, c.folderId, c.pets.map((p) => p.cluster.id)])).toEqual([
      ['Camille', 'folderC', ['pet1']],
      ['Thomas', null, ['pet2']]
    ])
    const pet1 = workshop.cases[0].pets[0]
    expect([pet1.statementCount, pet1.passageCount, pet1.getId]).toEqual([2, 2, null])
    expect(workshop.gets.map((g) => g.cluster.id)).toEqual(['emptyGet'])
  })

  it('sees a PET nested in a group theme as gathered there, and who the group theme gathers', () => {
    const data = project([
      cluster('get', 'Being left alone'),
      cluster('pet1', 'Alone at night', { parentCategoryId: 'get', codeIds: ['k1'] }),
      cluster('pet2', 'Thrown in', { parentCategoryId: 'get', codeIds: ['k3'] })
    ])
    const workshop = buildIpaWorkshop(data)
    expect(workshop.gets).toHaveLength(1)
    expect(workshop.gets[0].pets.map((p) => p.cluster.id)).toEqual(['pet1', 'pet2'])
    expect(workshop.gets[0].documentIds).toEqual(['c', 't'])
    expect(workshop.cases.flatMap((c) => c.pets.map((p) => p.getId))).toEqual(['get', 'get'])
  })

  it('keeps a group theme gathering one participant\'s PET so far a group theme', () => {
    const data = project([
      cluster('get', 'Being left alone', { groupTheme: true }),
      cluster('pet1', 'Alone at night', { parentCategoryId: 'get', codeIds: ['k1'] })
    ])
    const workshop = buildIpaWorkshop(data)
    expect(workshop.gets.map((g) => [g.cluster.id, g.pets.map((p) => p.cluster.id)])).toEqual([['get', ['pet1']]])
    expect(workshop.cases[0].pets.map((p) => p.cluster.id)).toEqual(['pet1'])
  })

  it('treats a top cluster spanning interviews as a group theme, not a PET', () => {
    const workshop = buildIpaWorkshop(project([cluster('mixed', 'Mixed', { codeIds: ['k1', 'k3'] })]))
    expect(workshop.cases.flatMap((c) => c.pets)).toEqual([])
    expect(workshop.gets.map((g) => g.documentIds)).toEqual([['c', 't']])
  })
})

describe('belowHalf', () => {
  it('flags a theme carried by fewer than half the participants', () => {
    expect(belowHalf(1, 3)).toBe(true)
    expect(belowHalf(2, 4)).toBe(false)
    expect(belowHalf(0, 0)).toBe(false)
  })
})
