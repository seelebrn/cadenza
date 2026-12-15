import { describe, expect, it } from 'vitest'
import { applyMethod, projectMethod } from './methods'
import type { ProjectData } from './types'

const empty = { noteCategories: [], categories: [], notes: [] } as unknown as ProjectData

describe('applyMethod', () => {
  it('gives each method its note types, and IPA line numbers', () => {
    const ipa = applyMethod(empty, 'ipa')
    expect(ipa.method).toBe('ipa')
    expect(ipa.noteCategories.map((c) => c.name)).toEqual([
      'Note Descriptive',
      'Note Linguistique',
      'Note Conceptuelle',
      'Énoncé expérientiel'
    ])
    expect(ipa.numbering).toBe('line')
    expect(applyMethod(empty, 'thematic').noteCategories.map((c) => c.name)).toEqual(['Note réflexive'])
    expect(applyMethod(empty, 'aqa').noteCategories).toEqual([])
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
