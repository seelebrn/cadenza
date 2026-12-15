import { describe, expect, it } from 'vitest'
import { applyMethod, ensureInterviewFolders, fileStatementInFolder, interviewFolder, projectMethod } from './methods'
import type { ProjectData } from './types'

const empty = { documents: [], noteCategories: [], categories: [], notes: [] } as unknown as ProjectData

describe('applyMethod', () => {
  it('gives each method its note types, and IPA line numbers', () => {
    const ipa = applyMethod(empty, 'ipa')
    expect(ipa.method).toBe('ipa')
    expect(ipa.noteCategories.map((c) => c.name)).toEqual([
      'Note Descriptive',
      'Note Linguistique',
      'Note Conceptuelle',
      'Énoncé expérientiel',
      'Note réflexive'
    ])
    expect(ipa.numbering).toBe('line')
    expect(applyMethod(empty, 'thematic').noteCategories.map((c) => c.name)).toEqual(['Note réflexive'])
    expect(applyMethod(empty, 'aqa').noteCategories.map((c) => c.name)).toEqual(['Note réflexive'])
    expect(applyMethod(empty, 'kaufmann').noteCategories.map((c) => c.name)).toEqual(['Fiche interprétative', 'Note réflexive'])
    expect(applyMethod(empty, 'aqa').numbering).toBe('paragraph')
  })

  it('adds what is missing when the method changes, and removes nothing', () => {
    const thematic = applyMethod(empty, 'thematic')
    const ipa = applyMethod(thematic, 'ipa')
    expect(ipa.noteCategories.map((c) => c.name)).toContain('Note réflexive')
    expect(ipa.noteCategories).toHaveLength(5)
    expect(applyMethod(ipa, 'ipa').noteCategories).toHaveLength(5)
    // A numbering already chosen stays.
    expect(applyMethod({ ...empty, numbering: 'none' }, 'ipa').numbering).toBe('none')
  })

  it('reads a project without a method as free', () => {
    expect(projectMethod(empty)).toBe('free')
  })
})

describe('IPA interview folders', () => {
  const docs = [
    { id: 'c', title: 'Entretien — Camille (ICU)', paragraphs: ['x'] },
    { id: 't', title: 'Entretien — Thomas (ER)', paragraphs: ['y'] }
  ]
  const base = {
    documents: docs,
    segments: [{ id: 's1', documentId: 't', start: 0, end: 1, text: 'y' }],
    noteCategories: [],
    categories: [],
    notes: []
  } as unknown as ProjectData

  it('gives each interview a folder named after its participant, keeping one already there', () => {
    const withCamille = {
      ...base,
      categories: [{ id: 'f', kind: 'theme', name: 'Dossier Camille', color: '#000', definition: '', codeIds: [], noteIds: [], segmentIds: [], parentCategoryId: null, createdAt: '0' }]
    } as ProjectData
    const done = ensureInterviewFolders(withCamille)
    expect(done.categories.map((c) => [c.name, c.folderFor])).toEqual([
      ['Dossier Camille', undefined],
      ['Thomas', 't']
    ])
    expect(interviewFolder(done, 'c')?.id).toBe('f')
    expect(ensureInterviewFolders(done)).toBe(done)
    expect(applyMethod(base, 'ipa').categories).toHaveLength(2)
    expect(applyMethod(base, 'thematic').categories).toHaveLength(0)
  })

  it('files a new statement in its interview\'s folder, and nothing else', () => {
    const ipa = applyMethod(base, 'ipa')
    const statementType = ipa.noteCategories.find((c) => c.name === 'Énoncé expérientiel')!.id
    const descriptive = ipa.noteCategories.find((c) => c.name === 'Note Descriptive')!.id
    const note = (id: string, type: string) => ({ id, question: null, answer: 'x', tags: [], noteCategoryId: type, attachedTo: { kind: 'segment', segmentId: 's1' }, createdAt: '0', updatedAt: '0' })
    const data = { ...ipa, notes: [note('st', statementType), note('ex', descriptive)] } as ProjectData
    const filed = fileStatementInFolder(fileStatementInFolder(data, 'st'), 'ex')
    expect(interviewFolder(filed, 't')?.noteIds).toEqual(['st'])
    expect(fileStatementInFolder({ ...data, method: 'free' }, 'st')).toEqual({ ...data, method: 'free' })
  })
})
