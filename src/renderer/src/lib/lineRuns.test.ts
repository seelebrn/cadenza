import { describe, expect, it } from 'vitest'
import { splitRunsIntoLines } from './lineRuns'

describe('splitRunsIntoLines', () => {
  it('cuts runs at line starts, keeping their codings and every character', () => {
    // "one two three four" in lines starting at 0, 8, 14; "two three" coded.
    const runs = [
      { text: 'one ', codingIds: [] },
      { text: 'two three', codingIds: ['c'] },
      { text: ' four', codingIds: [] }
    ]
    const lines = splitRunsIntoLines(runs, [0, 8, 14])
    expect(lines).toEqual([
      [
        { text: 'one ', codingIds: [] },
        { text: 'two ', codingIds: ['c'] }
      ],
      [
        { text: 'three', codingIds: ['c'] },
        { text: ' ', codingIds: [] }
      ],
      [{ text: 'four', codingIds: [] }]
    ])
    expect(lines.flat().map((r) => r.text).join('')).toBe('one two three four')
  })
})
