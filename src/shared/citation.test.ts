import { describe, expect, it } from 'vitest'
import { documentLineStarts, lineAt, locatePassage, wrapParagraph } from './citation'

describe('wrapParagraph', () => {
  it('breaks after the last space that fits, keeping every character', () => {
    const text = 'one two three four five'
    const starts = wrapParagraph(text, 10)
    expect(starts).toEqual([0, 8, 19])
    expect(starts.map((s, i) => text.slice(s, starts[i + 1]))).toEqual(['one two ', 'three four ', 'five'])
  })

  it('cuts a word longer than a line, and gives an empty paragraph one line', () => {
    expect(wrapParagraph('abcdefghijkl', 5)).toEqual([0, 5, 10])
    expect(wrapParagraph('', 5)).toEqual([0])
  })
})

describe('locating a passage', () => {
  // Paragraphs "aaaa bbbb cccc" (3 lines at width 5) and "dd": joined with
  // "\n\n", the second starts at 16.
  const paragraphs = ['aaaa bbbb cccc', 'dd']

  it('numbers lines across the whole document', () => {
    expect(documentLineStarts(paragraphs, 5)).toEqual([0, 5, 10, 16])
    expect(lineAt([0, 5, 10, 16], 7)).toBe(2)
    expect(lineAt([0, 5, 10, 16], 16)).toBe(4)
  })

  it('cites by paragraph or by line, a range when the passage spans lines', () => {
    expect(locatePassage(paragraphs, 16, 18, 'paragraph')).toBe('§2')
    expect(locatePassage(['a'.repeat(200)], 0, 10, 'line')).toBe('l. 1')
    expect(locatePassage(['word '.repeat(40)], 0, 150, 'line')).toBe('l. 1–3')
  })
})
