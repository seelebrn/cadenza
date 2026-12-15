import { describe, expect, it } from 'vitest'
import { isStatementCategory } from './ipaStatements'

describe('isStatementCategory', () => {
  it('recognizes the experiential statement type in French or English, whatever the case or accents', () => {
    const named = (name: string): boolean => isStatementCategory({ id: 'x', name, color: '#000', createdAt: '0' })
    expect(named('Énoncé expérientiel')).toBe(true)
    expect(named('enonces experientiels')).toBe(true)
    expect(named('Experiential statement')).toBe(true)
    expect(named('Note Conceptuelle')).toBe(false)
  })
})
