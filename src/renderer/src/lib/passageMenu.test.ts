import { describe, expect, it } from 'vitest'
import { filterCodes, hasExactName, quoteForClipboard } from './passageMenu'
import type { CodeNode, ProjectData } from '@shared/types'

function code(id: string, name: string, parentId: string | null = null): CodeNode {
  return { id, kind: 'code', name, color: '#000', definition: '', parentId, createdAt: '0' }
}
const codes = [code('b', 'Épuisement'), code('a', 'Fatigue'), code('a1', 'Soirées', 'a'), code('c', 'Peur de mal faire')]

describe('filterCodes', () => {
  it('lists the tree in order, with depths', () => {
    expect(filterCodes(codes, '').map((p) => [p.code.name, p.depth])).toEqual([
      ['Épuisement', 0],
      ['Fatigue', 0],
      ['Soirées', 1],
      ['Peur de mal faire', 0]
    ])
  })
  it('keeps codes containing every word, in any order, accents and case aside, parents included', () => {
    expect(filterCodes(codes, 'faire PEUR').map((p) => p.code.name)).toEqual(['Peur de mal faire'])
    expect(filterCodes(codes, 'epuis').map((p) => p.code.name)).toEqual(['Épuisement'])
    expect(filterCodes(codes, 'fatigue soir').map((p) => p.code.name)).toEqual(['Soirées'])
  })
})

describe('hasExactName', () => {
  it('matches a whole name, accents and case aside', () => {
    expect(hasExactName(codes, ' epuisement ')).toBe(true)
    expect(hasExactName(codes, 'epuis')).toBe(false)
  })
})

describe('quoteForClipboard', () => {
  const data = {
    documents: [
      { id: 'd1', title: 'Entretien — Camille (ICU)', paragraphs: ['first one', 'second\nline'], sourceFormat: 'txt', assetRelPath: null, importedAt: '0', attributes: {} }
    ]
  } as unknown as ProjectData
  it('quotes with the short name and paragraph, in French or English', () => {
    expect(quoteForClipboard(data, { documentId: 'd1', start: 11, end: 22, text: 'second\nline' }, true)).toBe('« second line » (Camille, §2)')
    expect(quoteForClipboard(data, { documentId: 'd1', start: 0, end: 5, text: 'first' }, false)).toBe('“first” (Camille, §1)')
  })
})
