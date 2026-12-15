// Pure helpers behind the reader's passage menu (PassageMenu.tsx): the
// word filter of its code list, and the quote it copies.
import type { CodeNode, ProjectData, Segment } from '@shared/types'
import { locateInProject } from '@shared/citation'
import { shortCaseNames } from './reportBuilders'

export interface PickableCode {
  code: CodeNode
  depth: number
  /** "Parent › Child", what the filter searches besides the name. */
  path: string
}

/** Lowercase, accents off: "Épuisé" matches "epuise". */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/** The codes in tree order (parents before their children, siblings by
 * name), keeping those whose name or parents' names contain every word of
 * the query, in any order. An empty query keeps them all. */
export function filterCodes(codes: CodeNode[], query: string): PickableCode[] {
  const childrenOf = new Map<string | null, CodeNode[]>()
  const ids = new Set(codes.map((c) => c.id))
  for (const code of codes) {
    const parent = code.parentId && ids.has(code.parentId) ? code.parentId : null
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), code])
  }
  const flat: PickableCode[] = []
  const walk = (parent: string | null, depth: number, path: string[]): void => {
    const children = [...(childrenOf.get(parent) ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    for (const code of children) {
      const own = [...path, code.name]
      flat.push({ code, depth, path: own.join(' › ') })
      walk(code.id, depth + 1, own)
    }
  }
  walk(null, 0, [])
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return flat
  return flat.filter((p) => {
    const haystack = fold(p.path)
    return words.every((w) => haystack.includes(w))
  })
}

/** Whether the query names an existing code exactly (so "Create" isn't
 * offered for it). */
export function hasExactName(codes: CodeNode[], query: string): boolean {
  const q = fold(query.trim())
  return codes.some((c) => fold(c.name) === q)
}

/** The passage as one would paste it into a text: "« quote » (Camille, §3)"
 * in French, "“quote” (Camille, §3)" otherwise — the interviewee's short
 * name, as in the results draft, and where to find it again: the paragraph,
 * or the lines when the project numbers lines ("l. 12–14"). */
export function quoteForClipboard(
  data: ProjectData,
  segment: Pick<Segment, 'documentId' | 'start' | 'end' | 'text'>,
  french: boolean
): string {
  const doc = data.documents.find((d) => d.id === segment.documentId)
  const name = doc ? shortCaseNames(data.documents).get(doc.id) ?? doc.title : ''
  const text = segment.text.replace(/\s*\n+\s*/g, ' ').trim()
  const quoted = french ? `« ${text} »` : `“${text}”`
  return doc ? `${quoted} (${name}, ${locateInProject(data, doc.id, segment.start, segment.end)})` : quoted
}
