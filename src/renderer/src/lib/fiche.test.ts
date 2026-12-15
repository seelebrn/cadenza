import { describe, expect, it } from 'vitest'
import type { ProjectData } from '@shared/types'
import { buildFiche, buildFicheReport, isKeyPhrase, isRecurrent, withKeyPhrase, withRecurrent } from './fiche'

const note = (id: string, attachedTo: object, extra: object = {}) => ({
  id,
  question: null,
  answer: `text of ${id}`,
  tags: [],
  noteCategoryId: null,
  attachedTo,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  ...extra
})

function project(): ProjectData {
  return {
    name: 'P',
    numbering: 'paragraph',
    documents: [
      { id: 'd1', title: 'Camille', paragraphs: ['Premier paragraphe.', 'Deuxième, plus loin.'], attributes: { Service: 'Médecine' }, importedAt: '2026-01-01' },
      { id: 'd2', title: 'Thomas', paragraphs: ['Autre entretien.'], attributes: {}, importedAt: '2026-01-02' }
    ],
    segments: [
      { id: 'late', documentId: 'd1', start: 21, end: 29, text: 'Deuxième' },
      { id: 'early', documentId: 'd1', start: 0, end: 7, text: 'Premier' },
      { id: 'other', documentId: 'd2', start: 0, end: 5, text: 'Autre' }
    ],
    codes: [{ id: 'c1', name: 'Vérifier' }],
    codings: [{ id: 'k1', segmentId: 'early', codeId: 'c1', createdAt: '2026-01-01' }],
    noteCategories: [
      { id: 'fiche', name: 'Fiche', color: '#000' },
      { id: 'refl', name: 'Note réflexive', color: '#000' },
      { id: 'desc', name: 'Note descriptive', color: '#000' }
    ],
    notes: [
      note('n-late', { kind: 'segment', segmentId: 'late' }, { noteCategoryId: 'fiche' }),
      note('n-early', { kind: 'segment', segmentId: 'early' }, { noteCategoryId: 'fiche' }),
      note('n-desc', { kind: 'segment', segmentId: 'early' }, { noteCategoryId: 'desc' }),
      note('n-key', { kind: 'segment', segmentId: 'late' }, { noteCategoryId: 'desc', tags: ['Phrase clé'] }),
      note('n-rec', { kind: 'segment', segmentId: 'other' }, { noteCategoryId: 'desc', tags: ['Phrase récurrente'] }),
      note('n-refl', { kind: 'segment', segmentId: 'early' }, { noteCategoryId: 'refl' }),
      note('n-other', { kind: 'segment', segmentId: 'other' }, { noteCategoryId: 'fiche' }),
      note('n-plain-doc', { kind: 'document', documentId: 'd1' }, { createdAt: '2025-12-01' }),
      note('n-synth', { kind: 'document', documentId: 'd1' }, { noteCategoryId: 'fiche' })
    ],
    categories: [{ id: 'h1', kind: 'theme', name: 'Tenir par le contrôle', color: '#000', noteIds: ['n-early', 'n-synth'], codeIds: [] }]
  } as unknown as ProjectData
}

describe('key phrases', () => {
  it('reads the tag however it is written, and toggles it', () => {
    expect(isKeyPhrase(note('a', { kind: 'project' }, { tags: ['phrase-clé'] }) as never)).toBe(true)
    expect(isKeyPhrase(note('a', { kind: 'project' }, { tags: ['Key phrase'] }) as never)).toBe(true)
    expect(isKeyPhrase(note('a', { kind: 'project' }, { tags: ['phrase'] }) as never)).toBe(false)
    expect(withKeyPhrase(['x', 'Phrase clé'], false)).toEqual(['x'])
    expect(withKeyPhrase(['x'], true)).toEqual(['x', 'phrase-clé'])
  })

  it('reads and toggles the recurrent-phrase tag apart from the striking one', () => {
    expect(isRecurrent(note('a', { kind: 'project' }, { tags: ['phrases récurrentes'] }) as never)).toBe(true)
    expect(isRecurrent(note('a', { kind: 'project' }, { tags: ['Recurrent phrase'] }) as never)).toBe(true)
    expect(isRecurrent(note('a', { kind: 'project' }, { tags: ['phrase-clé'] }) as never)).toBe(false)
    expect(withRecurrent(['phrase-clé'], true)).toEqual(['phrase-clé', 'phrase récurrente'])
    expect(withRecurrent(['phrase-clé', 'Phrase récurrente'], false)).toEqual(['phrase-clé'])
  })
})

describe('buildFiche', () => {
  it('puts the case synthesis on top, the passages in the order of the text, and leaves reflexive notes to the journal', () => {
    const fiche = buildFiche(project(), 'd1', { onlyFicheType: false })!
    expect(fiche.synthesis.map((n) => n.id)).toEqual(['n-synth', 'n-plain-doc'])
    expect(fiche.entries.map((e) => e.note.id)).toEqual(['n-early', 'n-desc', 'n-late', 'n-key'])
    expect(fiche.entries[0]).toMatchObject({ location: '§1', codeNames: ['Vérifier'], keyPhrase: false })
    expect(fiche.entries[0].clusters.map((c) => c.id)).toEqual(['h1'])
    expect(fiche.entries[2].location).toBe('§2')
    expect(fiche.entries[3].keyPhrase).toBe(true)
    expect(fiche.hypotheses).toEqual([{ cluster: expect.objectContaining({ id: 'h1' }), count: 2 }])
  })

  it('keeps only fiches and marked phrases when asked', () => {
    const fiche = buildFiche(project(), 'd1', { onlyFicheType: true })!
    expect(fiche.synthesis.map((n) => n.id)).toEqual(['n-synth'])
    expect(fiche.entries.map((e) => e.note.id)).toEqual(['n-early', 'n-late', 'n-key'])
    const thomas = buildFiche(project(), 'd2', { onlyFicheType: true })!
    expect(thomas.entries.map((e) => [e.note.id, e.recurrent])).toEqual([['n-rec', true], ['n-other', false]])
  })

  it('returns nothing for a document that is gone', () => {
    expect(buildFiche(project(), 'gone', { onlyFicheType: false })).toBeNull()
  })
})

describe('buildFicheReport', () => {
  it('exports one sheet, or every case in import order', () => {
    const one = buildFicheReport(project(), ['d1'], { onlyFicheType: true, language: 'fr' })
    expect(one.title).toBe('Fiches de l’entretien — Camille')
    const texts = one.blocks.map((b) => (b.kind === 'table' ? '' : b.text))
    expect(texts).toContain('Service : Médecine')
    expect(texts).toContain('« Premier »')
    expect(texts).toContain('§2 — Phrase marquante')
    expect(texts).toContain('Codes : Vérifier · Clusters : Tenir par le contrôle')

    const all = buildFicheReport(project(), 'all', { onlyFicheType: true, language: 'en' })
    expect(all.title).toBe('P — Sheets')
    const headings = all.blocks.filter((b) => b.kind === 'heading' && b.level === 2).map((b) => (b.kind === 'heading' ? b.text : ''))
    expect(headings).toEqual(['Camille', 'Thomas'])
  })
})
