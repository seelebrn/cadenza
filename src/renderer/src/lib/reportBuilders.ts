// Builds the format-agnostic Report (see @shared/reportModel) the export
// dialog offers — one flexible document assembled from whichever sections
// the user checked, rather than several fixed, separately-triggered
// report types. Lives in renderer/src/lib (not @shared) because it needs
// buildClusterTree from this same directory — everything else it touches
// (@shared/codeTree, @shared/retrieval, @shared/comparison) is already
// pure/shared, this file just adds the tree-walking assembly on top.

import type { Report, ReportBlock } from '@shared/reportModel'
import type { CategoryRecord, DocumentRecord, NoteRecord, ProjectData, Segment } from '@shared/types'
import { buildTree } from './codebookTree'
import type { TreeNode } from './codebookTree'
import { buildClusterTree } from './clusterTree'
import type { ClusterTreeNode } from './clusterTree'
import { retrieveByCode } from '@shared/retrieval'
import { getParagraphStartOffsets, getSurroundingWords, joinParagraphs } from '@shared/text'
import { getCases, getCodeCaseMatrix } from '@shared/comparison'
import { getCodeCooccurrenceMatrix } from '@shared/cooccurrence'
import { flattenCodeTree } from '@shared/codeTree'

/** The language of the exported document's own wording (headings, notes
 * like "no codes yet", table headers) — not of the user's data. */
export type ReportLanguage = 'fr' | 'en'

const STRINGS = {
  en: {
    reportTitle: 'Report',
    frequency: 'Code frequency',
    frequencyMeta: 'How many times each code/item was applied across the whole project.',
    codeOrItem: 'Code / item',
    instances: 'Instances',
    codebook: 'Codebook',
    codebookAndNotes: 'Codes & notes',
    notesHeading: 'Notes',
    notePrefix: 'Analytic note: ',
    outsideClusters: 'Codes outside clusters',
    noCodesInCluster: '(no codes or items here)',
    notApplied: '(not yet applied to any passage)',
    noCodes: 'No codes yet.',
    questionPrefix: 'Q: ',
    notesAndClusters: 'Notes & clusters',
    noNotesHere: '(no notes filed here)',
    noClusters: 'No clusters yet.',
    unfiledNotes: 'Unfiled notes',
    comparison: 'Cross-case comparison',
    comparisonNeeds: 'Needs at least one document and one code.',
    comparisonMeta: 'Count of coded passages per code/item (rolled up with its sub-codes), per case (document).',
    cooccurrence: 'Code co-occurrence',
    noCodedPassages: 'No coded passages yet.',
    cooccurrenceMeta:
      'How often two codes/items are applied to the same passage (overlapping selections in the same document), each rolled up with its sub-codes. The diagonal is the number of passages carrying each code.',
    nothingSelected: 'Nothing selected to export.',
    deletedDocument: '(deleted document)'
  },
  fr: {
    reportTitle: 'Rapport',
    frequency: 'Fréquence des codes',
    frequencyMeta: "Nombre d'applications de chaque code ou item dans l'ensemble du projet.",
    codeOrItem: 'Code / item',
    instances: 'Occurrences',
    codebook: 'Liste de codes',
    codebookAndNotes: 'Codes et notes',
    notesHeading: 'Notes',
    notePrefix: "Note d'analyse\u00a0: ",
    outsideClusters: 'Codes hors clusters',
    noCodesInCluster: '(aucun code ni item ici)',
    notApplied: "(appliqué à aucun passage pour l'instant)",
    noCodes: "Aucun code pour l'instant.",
    questionPrefix: 'Q\u00a0: ',
    notesAndClusters: 'Notes et clusters',
    noNotesHere: '(aucune note classée ici)',
    noClusters: "Aucun cluster pour l'instant.",
    unfiledNotes: 'Notes non classées',
    comparison: 'Comparaison entre cas',
    comparisonNeeds: 'Il faut au moins un document et un code.',
    comparisonMeta: 'Nombre de passages codés par code ou item (avec ses sous-codes), par cas (document).',
    cooccurrence: 'Cooccurrence des codes',
    noCodedPassages: "Aucun passage codé pour l'instant.",
    cooccurrenceMeta:
      'Nombre de fois où deux codes ou items sont appliqués au même passage (sélections qui se chevauchent dans un même document), chacun avec ses sous-codes. La diagonale donne le nombre de passages portant chaque code.',
    nothingSelected: "Rien n'est sélectionné.",
    deletedDocument: '(document supprimé)'
  }
} satisfies Record<ReportLanguage, Record<string, string>>

type Strings = (typeof STRINGS)['en']

export interface ProjectReportOptions {
  /** Defaults to English. */
  language?: ReportLanguage
  includeCodes: boolean
  includeNotes: boolean
  includeComparison: boolean
  /** Applies to both the codebook and notes sections — the comparison
   * matrix has no quotes to attach it to. */
  includeVerbatim: boolean
  /** Words of surrounding context shown either side of a quote when
   * includeVerbatim is set; 0 = just the bare quote. */
  contextWords: number
  /** A project-wide instances-per-code table, shown before the codebook
   * section. Independent of includeVerbatim (a frequency count, not a
   * quote). */
  includeFrequency: boolean
  /** A codes × codes table of how often two codes land on the same
   * passage — see cooccurrence.ts. */
  includeCooccurrence: boolean
}

// Matches the indentation convention already used for a flattened code
// list elsewhere (RetrievalView's <select>, the comparison matrix rows).
function indentedName(name: string, depth: number): string {
  return depth > 0 ? `${'—'.repeat(depth)} ${name}` : name
}

function quoteBlock(fullText: string | null, start: number, end: number, quote: string, contextWords: number): ReportBlock {
  if (contextWords > 0 && fullText !== null) {
    const ctx = getSurroundingWords(fullText, start, end, contextWords)
    const text = [ctx.before, `[${quote}]`, ctx.after].filter(Boolean).join(' ')
    return { kind: 'paragraph', text, style: 'quote' }
  }
  return { kind: 'paragraph', text: quote, style: 'quote' }
}

function buildFrequencySection(data: ProjectData, t: Strings): ReportBlock[] {
  const counts = new Map<string, number>()
  for (const coding of data.codings) counts.set(coding.codeId, (counts.get(coding.codeId) ?? 0) + 1)
  const rows = data.codes
    .map((c) => ({ name: c.name, count: counts.get(c.id) ?? 0 }))
    .sort((a, b) => b.count - a.count)
    .map((r) => [r.name, String(r.count)])
  return [
    { kind: 'heading', level: 2, text: t.frequency },
    { kind: 'paragraph', text: t.frequencyMeta, style: 'meta' },
    { kind: 'table', headers: [t.codeOrItem, t.instances], rows }
  ]
}

// With clusters, the codebook follows them, as the board does: each
// cluster (numbered, in its hierarchy) lists the codes/items filed in it,
// each with its sub-codes, then "Codes outside clusters" gathers the rest.
// A code filed in two clusters is listed under both. Without any cluster,
// it is the plain code tree, one heading per code.
//
// With withNotes (notes exported too, and there are clusters), each
// cluster's notes come inside it rather than in a second copy of the
// cluster tree: a note on a passage right under that passage's quote (or
// under the code applied to it, without quotes), the others after the
// cluster's codes. Notes filed in no cluster close the section.
function buildCodebookSection(
  data: ProjectData,
  includeVerbatim: boolean,
  contextWords: number,
  t: Strings,
  withNotes = false
): ReportBlock[] {
  const tree = buildTree(data.codes)
  const clusterTree = buildClusterTree(data.categories)
  const mergeNotes = withNotes && clusterTree.length > 0
  // A project with no codes at all (pure question-based analysis) holds
  // only notes here.
  const heading = !mergeNotes ? t.codebook : data.codes.length > 0 ? t.codebookAndNotes : t.notesHeading
  const blocks: ReportBlock[] = [{ kind: 'heading', level: 2, text: heading }]
  const documentById = new Map(data.documents.map((d) => [d.id, d]))
  const documentTextById = new Map(data.documents.map((d) => [d.id, joinParagraphs(d.paragraphs)]))
  const segmentById = new Map(data.segments.map((sg) => [sg.id, sg]))

  // The current cluster's notes not yet placed, by the passage they're on.
  let pendingNotes: NoteRecord[] = []
  // In a question-cluster, an answer to that same question needn't repeat it.
  let clusterQuestion: string | null = null
  const noteSegmentId = (note: NoteRecord): string | null =>
    note.attachedTo.kind === 'segment' ? note.attachedTo.segmentId : null
  function inlineNote(note: NoteRecord): void {
    if (note.question && note.question.trim() !== clusterQuestion) {
      blocks.push({ kind: 'paragraph', text: `${t.notePrefix}${t.questionPrefix}${note.question}` })
      blocks.push({ kind: 'paragraph', text: note.answer })
    } else {
      blocks.push({ kind: 'paragraph', text: `${t.notePrefix}${note.answer}` })
    }
  }
  /** Places, and removes from the pending ones, the notes on these
   * passages: a note's own passage is often a separate segment over the
   * same words, so it's matched by where it is, not by id. Only a note
   * whose passage lies within one of them: a note spanning more (several
   * coded passages, say) would read as about this one quote, so it comes
   * after the cluster's codes, with its whole passage. */
  function placeNotesOn(passages: Segment[]): void {
    const within = (n: NoteRecord): boolean => {
      const own = segmentById.get(noteSegmentId(n) ?? '')
      return Boolean(own && passages.some((p) => p.documentId === own.documentId && p.start <= own.start && own.end <= p.end))
    }
    const placed = pendingNotes.filter(within)
    if (placed.length === 0) return
    pendingNotes = pendingNotes.filter((n) => !placed.includes(n))
    placed.forEach(inlineNote)
  }
  /** A note not placed beside a code: its own passage first, if asked,
   * then the note, the same order as under a code's quote. */
  function standaloneNote(note: NoteRecord): void {
    const segment = segmentById.get(noteSegmentId(note) ?? '')
    if (includeVerbatim && segment) {
      blocks.push(quoteBlock(documentTextById.get(segment.documentId) ?? null, segment.start, segment.end, segment.text, contextWords))
      const doc = documentById.get(segment.documentId)
      blocks.push({ kind: 'paragraph', text: doc ? doc.title : t.deletedDocument, style: 'meta' })
    }
    inlineNote(note)
  }

  /** A code's own definition and quotes — exactly this code, not its
   * descendants (each descendant comes right below with its own). */
  function codeBody(node: TreeNode): void {
    if (node.definition.trim()) blocks.push({ kind: 'paragraph', text: node.definition })
    if (!includeVerbatim) {
      if (pendingNotes.length > 0) {
        const ids = new Set(data.codings.filter((c) => c.codeId === node.id).map((c) => c.segmentId))
        placeNotesOn(data.segments.filter((sg) => ids.has(sg.id)))
      }
      return
    }
    const instances = retrieveByCode(data, node.id, { includeDescendants: false })
    if (instances.length === 0 && node.children.length === 0) {
      blocks.push({ kind: 'paragraph', text: t.notApplied, style: 'meta' })
    }
    for (const instance of instances) {
      const doc = documentById.get(instance.documentId)
      blocks.push(
        quoteBlock(
          doc ? documentTextById.get(doc.id) ?? null : null,
          instance.segment.start,
          instance.segment.end,
          instance.segment.text,
          contextWords
        )
      )
      blocks.push({ kind: 'paragraph', text: instance.documentTitle, style: 'meta' })
      if (pendingNotes.length > 0) placeNotesOn([instance.segment])
    }
  }

  if (clusterTree.length === 0) {
    const walk = (node: TreeNode, depth: number): void => {
      blocks.push({ kind: 'heading', level: 3, text: indentedName(node.name, depth), color: node.color })
      codeBody(node)
      for (const child of node.children) walk(child, depth + 1)
    }
    if (tree.length === 0) blocks.push({ kind: 'paragraph', text: t.noCodes, style: 'meta' })
    for (const root of tree) walk(root, 0)
    return blocks
  }

  // Under a cluster, a code is a bold line; its sub-codes follow, indented.
  const nodeById = new Map<string, TreeNode>()
  const index = (node: TreeNode): void => {
    nodeById.set(node.id, node)
    node.children.forEach(index)
  }
  tree.forEach(index)
  const codeLines = (node: TreeNode, depth: number, skip: (id: string) => boolean): void => {
    if (skip(node.id)) return
    blocks.push({ kind: 'paragraph', text: indentedName(node.name, depth), style: 'label' })
    codeBody(node)
    for (const child of node.children) codeLines(child, depth + 1, skip)
  }
  const parentById = new Map(data.codes.map((c) => [c.id, c.parentId]))
  const hasAncestorIn = (id: string, ids: Set<string>): boolean => {
    for (let p = parentById.get(id); p; p = parentById.get(p)) if (ids.has(p)) return true
    return false
  }

  const noteById = new Map(data.notes.map((n) => [n.id, n]))
  const numbered = useSectionNumbers(data.categories.map((c) => c.name))
  const walkCluster = (node: ClusterTreeNode, number: number[]): void => {
    const label = node.kind === 'question' ? `“${node.name}”` : node.name
    blocks.push({
      kind: 'heading',
      level: Math.min(number.length + 2, 4) as 3 | 4,
      text: numbered ? `${number.join('.')} ${label}` : label,
      color: node.color
    })
    if (node.definition.trim()) blocks.push({ kind: 'paragraph', text: node.definition, style: 'intro' })
    // A member code already shown as the sub-code of another member is
    // not repeated.
    const members = new Set(node.codeIds.filter((id) => nodeById.has(id)))
    const tops = [...members].filter((id) => !hasAncestorIn(id, members))
    clusterQuestion = node.kind === 'question' ? node.name.trim() : null
    pendingNotes = mergeNotes
      ? node.noteIds.map((id) => noteById.get(id)).filter((n): n is NoteRecord => Boolean(n))
      : []
    if (tops.length === 0 && pendingNotes.length === 0 && node.children.length === 0) {
      blocks.push({ kind: 'paragraph', text: t.noCodesInCluster, style: 'meta' })
    }
    for (const id of tops) codeLines(nodeById.get(id)!, 0, () => false)
    const rest = pendingNotes
    pendingNotes = []
    rest.forEach(standaloneNote)
    clusterQuestion = null
    node.children.forEach((child, i) => walkCluster(child, [...number, i + 1]))
  }
  clusterTree.forEach((root, i) => walkCluster(root, [i + 1]))

  const inClusters = clusteredCodeIds(data)
  if (data.codes.some((c) => !inClusters.has(c.id))) {
    blocks.push({ kind: 'heading', level: 3, text: t.outsideClusters })
    for (const root of tree) codeLines(root, 0, (id) => inClusters.has(id))
  }
  if (mergeNotes) {
    const clusteredNoteIds = new Set(data.categories.flatMap((c) => c.noteIds))
    const unfiled = data.notes.filter((n) => !clusteredNoteIds.has(n.id))
    if (unfiled.length > 0) {
      blocks.push({ kind: 'heading', level: 3, text: t.unfiledNotes })
      unfiled.forEach(standaloneNote)
    }
  }
  return blocks
}

function noteBodyBlocks(note: NoteRecord, t: Strings): ReportBlock[] {
  const blocks: ReportBlock[] = []
  if (note.question) blocks.push({ kind: 'paragraph', text: `${t.questionPrefix}${note.question}` })
  blocks.push({ kind: 'paragraph', text: note.answer })
  return blocks
}

function noteVerbatimBlock(
  data: ProjectData,
  note: NoteRecord,
  contextWords: number,
  documentTextById: Map<string, string>
): ReportBlock | null {
  const attachedTo = note.attachedTo // stable local const — see the narrowing-pitfall notes elsewhere in this codebase
  if (attachedTo.kind !== 'segment') return null
  const segment = data.segments.find((s) => s.id === attachedTo.segmentId)
  if (!segment) return null
  return quoteBlock(documentTextById.get(segment.documentId) ?? null, segment.start, segment.end, segment.text, contextWords)
}

function buildNotesSection(data: ProjectData, includeVerbatim: boolean, contextWords: number, t: Strings): ReportBlock[] {
  const blocks: ReportBlock[] = [{ kind: 'heading', level: 2, text: t.notesAndClusters }]
  const noteById = new Map(data.notes.map((n) => [n.id, n]))
  const documentTextById = new Map(data.documents.map((d) => [d.id, joinParagraphs(d.paragraphs)]))
  const clusteredNoteIds = new Set(data.categories.flatMap((c) => c.noteIds))

  // The passage (and where it's from) first, then the note on it.
  function renderNote(note: NoteRecord): void {
    const quote = includeVerbatim ? noteVerbatimBlock(data, note, contextWords, documentTextById) : null
    if (quote) {
      blocks.push(quote)
      const attachedTo = note.attachedTo
      const segment = attachedTo.kind === 'segment' ? data.segments.find((sg) => sg.id === attachedTo.segmentId) : undefined
      const doc = segment ? data.documents.find((d) => d.id === segment.documentId) : undefined
      blocks.push({ kind: 'paragraph', text: doc ? doc.title : t.deletedDocument, style: 'meta' })
    }
    blocks.push(...noteBodyBlocks(note, t))
  }

  function walk(node: ClusterTreeNode, depth: number): void {
    const label = node.kind === 'question' ? `“${node.name}”` : node.name
    blocks.push({ kind: 'heading', level: 3, text: indentedName(label, depth), color: node.color })
    if (node.definition.trim()) blocks.push({ kind: 'paragraph', text: node.definition })
    const notes = node.noteIds.map((id) => noteById.get(id)).filter((n): n is NoteRecord => Boolean(n))
    if (notes.length === 0 && node.children.length === 0) {
      blocks.push({ kind: 'paragraph', text: t.noNotesHere, style: 'meta' })
    }
    for (const note of notes) renderNote(note)
    for (const child of node.children) walk(child, depth + 1)
  }

  const clusterTree = buildClusterTree(data.categories)
  if (clusterTree.length === 0) blocks.push({ kind: 'paragraph', text: t.noClusters, style: 'meta' })
  for (const root of clusterTree) walk(root, 0)

  const unfiled = data.notes.filter((n) => !clusteredNoteIds.has(n.id))
  if (unfiled.length > 0) {
    blocks.push({ kind: 'heading', level: 3, text: t.unfiledNotes })
    for (const note of unfiled) renderNote(note)
  }

  return blocks
}

function buildComparisonSection(data: ProjectData, t: Strings): ReportBlock[] {
  const cases = getCases(data)
  const flatCodes = flattenCodeTree(data.codes)
  if (cases.length === 0 || flatCodes.length === 0) {
    return [
      { kind: 'heading', level: 2, text: t.comparison },
      { kind: 'paragraph', text: t.comparisonNeeds, style: 'meta' }
    ]
  }
  const cells = getCodeCaseMatrix(
    data,
    flatCodes.map((f) => f.code.id),
    true
  )
  const cellByKey = new Map(cells.map((c) => [`${c.codeId}:${c.documentId}`, c.count]))
  const headers = [t.codeOrItem, ...cases.map((c) => c.documentTitle)]
  const rows = flatCodes.map(({ code, depth }) => [
    indentedName(code.name, depth),
    ...cases.map((c) => String(cellByKey.get(`${code.id}:${c.documentId}`) ?? 0))
  ])
  return [
    { kind: 'heading', level: 2, text: t.comparison },
    { kind: 'paragraph', text: t.comparisonMeta, style: 'meta' },
    { kind: 'table', headers, rows }
  ]
}

function buildCooccurrenceSection(data: ProjectData, t: Strings): ReportBlock[] {
  const flatCodes = flattenCodeTree(data.codes)
  const cells = getCodeCooccurrenceMatrix(
    data,
    flatCodes.map((f) => f.code.id),
    true
  )
  const cellByKey = new Map(cells.map((c) => [`${c.codeA}|${c.codeB}`, c.count]))
  const lookup = (a: string, b: string): number => cellByKey.get(a < b ? `${a}|${b}` : `${b}|${a}`) ?? 0
  // Only codes actually applied somewhere — an all-zero row and column for
  // every unused code would drown the table.
  const used = flatCodes.filter(({ code }) => lookup(code.id, code.id) > 0)
  if (used.length === 0) {
    return [
      { kind: 'heading', level: 2, text: t.cooccurrence },
      { kind: 'paragraph', text: t.noCodedPassages, style: 'meta' }
    ]
  }
  const headers = [t.codeOrItem, ...used.map(({ code }) => code.name)]
  const rows = used.map(({ code, depth }) => [
    indentedName(code.name, depth),
    ...used.map((other) => String(lookup(code.id, other.code.id)))
  ])
  return [
    { kind: 'heading', level: 2, text: t.cooccurrence },
    { kind: 'paragraph', text: t.cooccurrenceMeta, style: 'meta' },
    { kind: 'table', headers, rows }
  ]
}

/** Assembles one Report from whichever sections are checked — the
 * flexible export dialog's whole "codebook / codebook+verbatim /
 * notes+clusters / notes+clusters+verbatim / cross-case comparison"
 * variant space all fall out of this one function and its options,
 * rather than being separate hardcoded report builders. */
export function buildProjectReport(data: ProjectData, options: ProjectReportOptions): Report {
  const t = STRINGS[options.language ?? 'en']
  const blocks: ReportBlock[] = []
  if (options.includeCodes && options.includeFrequency) blocks.push(...buildFrequencySection(data, t))
  // Codes and notes together, with clusters: the notes go inside the
  // codebook's clusters, not in a second copy of the same tree.
  const notesInCodebook = options.includeCodes && options.includeNotes && data.categories.length > 0
  if (options.includeCodes) {
    blocks.push(...buildCodebookSection(data, options.includeVerbatim, options.contextWords, t, notesInCodebook))
  }
  if (options.includeNotes && !notesInCodebook) blocks.push(...buildNotesSection(data, options.includeVerbatim, options.contextWords, t))
  if (options.includeComparison) blocks.push(...buildComparisonSection(data, t))
  if (options.includeCooccurrence) blocks.push(...buildCooccurrenceSection(data, t))
  if (blocks.length === 0) {
    blocks.push({ kind: 'paragraph', text: t.nothingSelected, style: 'meta' })
  }
  return { title: `${data.name} — ${t.reportTitle}`, blocks }
}

// Also exported standalone — used by ExportView.tsx to gray out the
// "Include cross-case comparison" checkbox itself the same way
// ComparisonView.tsx does, so both explain "why is this disabled" the
// same way rather than drifting apart.
export function hasComparisonData(data: ProjectData): boolean {
  return data.documents.length > 0 && data.codes.length > 0
}


// ---------------------------------------------------------------------------
// Results draft — a deliberately different kind of export from
// buildProjectReport above. That one is an *inventory* (everything filed
// under every code/cluster, for reference). This one is a *drafting aid*:
// it reorganizes the same coded material around whichever axis the writer
// picks — by theme, by case, or by question — as a skeleton they still have
// to interpret and write into, not a finished analysis. Deliberate choices:
//   - no generated prose, ever. It only rearranges what the user already
//     wrote (quotes, their own notes) — never summarizes or paraphrases it.
//   - raw evidence (quotes) and the writer's own analytic notes are always
//     separate blocks, never merged, so the boundary between "what the data
//     says" and "what I think it means" stays visible on the page.
//   - short enough to write into: a passage appears once per section even
//     when it carries several of the section's codes, and only the first few
//     quotes per case are kept (the count says how many there are).
//   - headings follow the cluster tree (or the cases) only, numbered like a
//     results chapter (1, 1.2, 1.2.1) so the nesting reads even past the
//     deepest heading level; a case's quotes and the writer's notes are
//     introduced by bold labels, not more heading levels, and a parent
//     cluster with nothing filed directly in it is just a part title.
// The axis is a required, explicit choice (not auto-detected from the
// project's method) — which axis fits the analysis is itself a
// methodological decision the app shouldn't make on the writer's behalf.

export type ResultsDraftAxis = 'theme' | 'case' | 'question'

export interface ResultsDraftOptions {
  axis: ResultsDraftAxis
  /** Defaults to English. */
  language?: ReportLanguage
  /** The writer's own analytic notes/memos, under their own label,
   * separate from the quotes. */
  includeNotes: boolean
  /** A plain "N cases · M excerpts" line per section — a volume marker for
   * spotting a thin theme, not a claim about validity or agreement. */
  includeCounts: boolean
  contextWords: number
  /** Quotes kept per case within a section (by theme/question: per
   * interview under a cluster; by case: per cluster within the interview).
   * 0 keeps them all. */
  quotesPerCase: number
}

const DRAFT_STRINGS = {
  en: {
    title: { theme: 'Results draft (by theme)', case: 'Results draft (by case)', question: 'Results draft (by question)' },
    prompt: {
      theme: '[To write: what does this theme contribute to the research question?]',
      case: '[To write: what characterizes this case?]',
      question: '[To write: what does this evidence suggest as an answer?]'
    },
    noClusters: 'No clusters yet — group codes and notes into clusters first.',
    noQuestions: 'No question-clusters yet — an analytic question is a cluster whose kind is set to question.',
    noDocuments: 'No documents yet.',
    nothingFiled: '(nothing filed here yet)',
    noPassagesInCase: '(no coded passages in this case yet)',
    note: 'Analytic note',
    otherPassages: 'Other coded passages',
    cases: (n: number) => `${n} case${n === 1 ? '' : 's'}`,
    excerpts: (n: number) => `${n} excerpt${n === 1 ? '' : 's'}`,
    themes: (n: number) => `${n} theme${n === 1 ? '' : 's'}`,
    shownOf: (total: number, shown: number) => (shown < total ? `${total}, ${shown} shown` : String(total)),
    openQuote: '“',
    closeQuote: '”'
  },
  fr: {
    title: {
      theme: 'Brouillon de résultats (par thème)',
      case: 'Brouillon de résultats (par cas)',
      question: 'Brouillon de résultats (par question)'
    },
    prompt: {
      theme: '[À rédiger : ce que ce thème apporte à la question de recherche.]',
      case: '[À rédiger : ce qui caractérise ce cas.]',
      question: '[À rédiger : ce que ces éléments suggèrent comme réponse.]'
    },
    noClusters: "Aucun cluster pour l'instant : regroupez d'abord des codes et des notes en clusters.",
    noQuestions:
      "Aucun cluster-question pour l'instant : une question analytique est un cluster dont le type est « question ».",
    noDocuments: "Aucun document pour l'instant.",
    nothingFiled: "(rien n'est classé ici pour l'instant)",
    noPassagesInCase: "(aucun passage codé dans ce cas pour l'instant)",
    note: "Note d'analyse",
    otherPassages: 'Autres passages codés',
    cases: (n: number) => `${n} entretien${n === 1 ? '' : 's'}`,
    excerpts: (n: number) => `${n} extrait${n === 1 ? '' : 's'}`,
    themes: (n: number) => `${n} thème${n === 1 ? '' : 's'}`,
    shownOf: (total: number, shown: number) =>
      shown < total ? `${total}, dont ${shown} montré${shown === 1 ? '' : 's'}` : String(total),
    openQuote: '« ',
    closeQuote: ' »'
  }
}

type DraftStrings = (typeof DRAFT_STRINGS)['en']

interface DraftQuote {
  documentId: string
  start: number
  end: number
  text: string
}

/** What the draft needs about the project, worked out once per export. */
interface DraftContext {
  data: ProjectData
  options: ResultsDraftOptions
  t: Strings
  d: DraftStrings
  documentById: Map<string, DocumentRecord>
  documentTextById: Map<string, string>
  paragraphStartsById: Map<string, number[]>
  /** Cases in the project's order (oldest imported first). */
  caseOrder: string[]
}

function makeDraftContext(data: ProjectData, options: ResultsDraftOptions): DraftContext {
  const language = options.language ?? 'en'
  return {
    data,
    options,
    t: STRINGS[language],
    d: DRAFT_STRINGS[language],
    documentById: new Map(data.documents.map((doc) => [doc.id, doc])),
    documentTextById: new Map(data.documents.map((doc) => [doc.id, joinParagraphs(doc.paragraphs)])),
    paragraphStartsById: new Map(data.documents.map((doc) => [doc.id, getParagraphStartOffsets(doc.paragraphs)])),
    caseOrder: getCases(data).map((c) => c.documentId)
  }
}

function documentTitle(ctx: DraftContext, documentId: string): string {
  return ctx.documentById.get(documentId)?.title ?? ctx.t.deletedDocument
}

/** Each passage once, in reading order (case order, then position). */
function uniqueQuotes(ctx: DraftContext, quotes: DraftQuote[]): DraftQuote[] {
  const seen = new Set<string>()
  const caseRank = new Map(ctx.caseOrder.map((id, i) => [id, i]))
  return quotes
    .filter((q) => {
      const key = `${q.documentId}:${q.start}:${q.end}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort(
      (a, b) =>
        (caseRank.get(a.documentId) ?? Infinity) - (caseRank.get(b.documentId) ?? Infinity) ||
        a.documentId.localeCompare(b.documentId) ||
        a.start - b.start
    )
}

/** "« quote » (§12)" — the paragraph number lets the writer find the
 * passage again in the transcript. With context words, the coded part is
 * the bracketed one. */
function draftQuoteBlock(ctx: DraftContext, q: DraftQuote): ReportBlock {
  const { d } = ctx
  const fullText = ctx.documentTextById.get(q.documentId)
  let body = q.text
  if (ctx.options.contextWords > 0 && fullText !== undefined) {
    const around = getSurroundingWords(fullText, q.start, q.end, ctx.options.contextWords)
    body = [around.before && `…${around.before}`, `[${q.text}]`, around.after && `${around.after}…`].filter(Boolean).join(' ')
  }
  const starts = ctx.paragraphStartsById.get(q.documentId)
  let ref = ''
  if (starts && starts.length > 0) {
    let index = 0
    while (index + 1 < starts.length && starts[index + 1] <= q.start) index++
    ref = ` (§${index + 1})`
  }
  return { kind: 'paragraph', text: `${d.openQuote}${body}${d.closeQuote}${ref}`, style: 'quote' }
}

/** A run of quotes under a label: "Camille (7, 3 shown)". */
function labeledQuoteRun(ctx: DraftContext, label: string, quotes: DraftQuote[]): ReportBlock[] {
  const cap = ctx.options.quotesPerCase
  const shown = cap > 0 ? quotes.slice(0, cap) : quotes
  return [
    { kind: 'paragraph', text: `${label} (${ctx.d.shownOf(quotes.length, shown.length)})`, style: 'label' },
    ...shown.map((q) => draftQuoteBlock(ctx, q))
  ]
}

function groupByDocument(quotes: DraftQuote[]): Map<string, DraftQuote[]> {
  const byDocument = new Map<string, DraftQuote[]>()
  for (const q of quotes) {
    const list = byDocument.get(q.documentId)
    if (list) list.push(q)
    else byDocument.set(q.documentId, [q])
  }
  return byDocument
}

/** Each of the writer's notes under its own label, which says where it
 * comes from ("Analytic note — Camille", or the code it is attached to),
 * then, for a note written on a passage, that passage, then the note. One
 * label per note keeps two notes from running together, and a question
 * line from looking like a stray title. `inCase`: the by-case axis, where
 * the interview is already the heading. An answer-note whose question is
 * the section's own question shows just its answer — the question is
 * already the heading right above. */
function notesBlocks(
  ctx: DraftContext,
  notes: NoteRecord[],
  opts: { sectionQuestion?: string; inCase?: boolean } = {}
): ReportBlock[] {
  if (!ctx.options.includeNotes || notes.length === 0) return []
  const { data, d } = ctx
  const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()
  const blocks: ReportBlock[] = []
  for (const note of notes) {
    const at = note.attachedTo
    let source: string | undefined
    let passage: DraftQuote | undefined
    if (at.kind === 'segment') {
      const segment = data.segments.find((s) => s.id === at.segmentId)
      if (segment) {
        source = documentTitle(ctx, segment.documentId)
        passage = { documentId: segment.documentId, start: segment.start, end: segment.end, text: segment.text }
      }
    } else if (at.kind === 'document') {
      source = documentTitle(ctx, at.documentId)
    } else if (at.kind === 'code') {
      source = data.codes.find((c) => c.id === at.codeId)?.name
    }
    if (opts.inCase && at.kind !== 'code') source = undefined
    blocks.push({ kind: 'paragraph', text: source ? `${d.note} — ${source}` : d.note, style: 'label' })
    if (passage) blocks.push(draftQuoteBlock(ctx, passage))
    if (opts.sectionQuestion && note.question && same(note.question, opts.sectionQuestion)) {
      blocks.push({ kind: 'paragraph', text: note.answer })
    } else {
      blocks.push(...noteBodyBlocks(note, ctx.t))
    }
  }
  return blocks
}

/** Every passage filed directly under a category — via a member code
 * (rolled up with that code's own sub-codes: a member code stands in for
 * its whole branch, same reasoning as the cross-case matrix) or as a raw
 * segment — each once, plus the category's own notes, oldest first (the
 * order a questioning pass or memo trail was actually written in). Not its
 * sub-clusters': they get their own sections. */
function categoryEvidence(ctx: DraftContext, node: CategoryRecord): { quotes: DraftQuote[]; notes: NoteRecord[] } {
  const { data } = ctx
  const quotes: DraftQuote[] = []
  for (const codeId of node.codeIds) {
    for (const r of retrieveByCode(data, codeId, { includeDescendants: true })) {
      quotes.push({ documentId: r.documentId, start: r.segment.start, end: r.segment.end, text: r.segment.text })
    }
  }
  const segmentById = new Map(data.segments.map((s) => [s.id, s]))
  for (const segmentId of node.segmentIds) {
    const segment = segmentById.get(segmentId)
    if (segment) quotes.push({ documentId: segment.documentId, start: segment.start, end: segment.end, text: segment.text })
  }
  const noteById = new Map(data.notes.map((n) => [n.id, n]))
  const notes = node.noteIds
    .map((id) => noteById.get(id))
    .filter((n): n is NoteRecord => Boolean(n))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return { quotes: uniqueQuotes(ctx, quotes), notes }
}

function headingLevel(depth: number): 2 | 3 | 4 {
  return Math.min(depth + 2, 4) as 2 | 3 | 4
}

/** One cluster's section, for the "by theme" and "by question" axes, which
 * differ only in which nodes of the cluster tree they walk. */
// A cluster name that already starts with its own marker: "[1] …", "(2) …",
// "1. …", "1.2 …", "3) …", "IV. …", "b) …".
const OWN_NUMBERING = /^\s*(\[\d+\]|\(\d+\)|\d+(\.\d+)+|\d+[.)]|[IVXLC]+[.)]|[a-z]\))(\s|$)/

/** Whether the draft numbers its sections: not when the writer's own
 * cluster names already carry numbers, which would read "1 [1] …". Decided
 * once per draft so the sections stay consistent. */
function useSectionNumbers(names: string[]): boolean {
  return !names.some((name) => OWN_NUMBERING.test(name))
}

function categoryDraftBlocks(
  ctx: DraftContext,
  node: ClusterTreeNode,
  number: number[],
  axis: 'theme' | 'question',
  numbered: boolean
): ReportBlock[] {
  const { d } = ctx
  const label = node.kind === 'question' ? `${d.openQuote}${node.name}${d.closeQuote}` : node.name
  const blocks: ReportBlock[] = [
    {
      kind: 'heading',
      level: headingLevel(number.length - 1),
      text: numbered ? `${number.join('.')} ${label}` : label,
      color: node.color
    }
  ]
  if (node.definition.trim()) blocks.push({ kind: 'paragraph', text: node.definition, style: 'intro' })

  const { quotes, notes } = categoryEvidence(ctx, node)
  const hasOwnContent = quotes.length > 0 || (ctx.options.includeNotes && notes.length > 0)
  if (!hasOwnContent) {
    // A parent is just a part title; an empty leaf says so.
    if (node.children.length === 0) blocks.push({ kind: 'paragraph', text: d.nothingFiled, style: 'meta' })
    return blocks
  }

  const byDocument = groupByDocument(quotes)
  if (ctx.options.includeCounts && quotes.length > 0) {
    blocks.push({ kind: 'paragraph', text: `${d.cases(byDocument.size)} · ${d.excerpts(quotes.length)}`, style: 'meta' })
  }
  for (const [documentId, caseQuotes] of byDocument) {
    blocks.push(...labeledQuoteRun(ctx, documentTitle(ctx, documentId), caseQuotes))
  }
  blocks.push(...notesBlocks(ctx, notes, { sectionQuestion: node.kind === 'question' ? node.name : undefined }))
  blocks.push({ kind: 'paragraph', text: d.prompt[axis], style: 'prompt' })
  return blocks
}

function buildResultsDraftByTheme(ctx: DraftContext): ReportBlock[] {
  const tree = buildClusterTree(ctx.data.categories)
  if (tree.length === 0) return [{ kind: 'paragraph', text: ctx.d.noClusters, style: 'meta' }]
  const numbered = useSectionNumbers(ctx.data.categories.map((c) => c.name))
  const blocks: ReportBlock[] = []
  function walk(node: ClusterTreeNode, number: number[]): void {
    blocks.push(...categoryDraftBlocks(ctx, node, number, 'theme', numbered))
    node.children.forEach((child, i) => walk(child, [...number, i + 1]))
  }
  tree.forEach((root, i) => walk(root, [i + 1]))
  return blocks
}

// Every category can carry notes/codes/quotes regardless of its `kind`, so
// this walks the *whole* cluster tree (a question nested under a theme
// still surfaces) but only renders nodes actually marked kind: 'question'
// — a filtered view for an AQA-style question log, as opposed to the
// inclusive "by theme" axis above. Numbers and heading levels follow the
// questions' nesting among themselves, not the themes around them.
function buildResultsDraftByQuestion(ctx: DraftContext): ReportBlock[] {
  const tree = buildClusterTree(ctx.data.categories)
  const numbered = useSectionNumbers(ctx.data.categories.filter((c) => c.kind === 'question').map((c) => c.name))
  const blocks: ReportBlock[] = []
  /** `prefix`: the number of the enclosing question; `counter`: how many
   * questions have been numbered at this level so far. */
  function walk(node: ClusterTreeNode, prefix: number[], counter: { n: number }): void {
    if (node.kind === 'question') {
      counter.n++
      const number = [...prefix, counter.n]
      blocks.push(...categoryDraftBlocks(ctx, node, number, 'question', numbered))
      const inner = { n: 0 }
      for (const child of node.children) walk(child, number, inner)
    } else {
      for (const child of node.children) walk(child, prefix, counter)
    }
  }
  const top = { n: 0 }
  for (const root of tree) walk(root, [], top)
  if (blocks.length === 0) blocks.push({ kind: 'paragraph', text: ctx.d.noQuestions, style: 'meta' })
  return blocks
}

/** Every code id that sits in some cluster, directly or below a member
 * code — a passage coded only with codes outside every cluster goes under
 * "Other coded passages" in the by-case draft. */
function clusteredCodeIds(data: ProjectData): Set<string> {
  const childrenByParent = new Map<string, string[]>()
  for (const code of data.codes) {
    if (!code.parentId) continue
    const list = childrenByParent.get(code.parentId)
    if (list) list.push(code.id)
    else childrenByParent.set(code.parentId, [code.id])
  }
  const result = new Set<string>()
  const stack = data.categories.flatMap((c) => c.codeIds)
  while (stack.length > 0) {
    const id = stack.pop()!
    if (result.has(id)) continue
    result.add(id)
    stack.push(...(childrenByParent.get(id) ?? []))
  }
  return result
}

// Case-first, rather than theme-first: preserves each interview's own
// internal logic (Kaufmann-style close reading) before any cross-case
// comparison — which is already covered separately by the cross-case
// comparison report/view, not duplicated here. Within a case, passages are
// grouped by cluster, so which themes carry this case shows at a glance.
function buildResultsDraftByCase(ctx: DraftContext): ReportBlock[] {
  const { data, d } = ctx
  if (ctx.caseOrder.length === 0) return [{ kind: 'paragraph', text: d.noDocuments, style: 'meta' }]

  // Per top-level cluster, each cluster of its branch with its own passages
  // and its name below the top ("Load › Evenings"), in tree order.
  const rootSections: Array<{
    name: string
    color: string
    clusters: Array<{ label: string; quotes: DraftQuote[] }>
  }> = []
  for (const root of buildClusterTree(data.categories)) {
    const clusters: Array<{ label: string; quotes: DraftQuote[] }> = []
    const walk = (node: ClusterTreeNode, path: string[]): void => {
      clusters.push({ label: path.length > 0 ? path.join(' › ') : node.name, quotes: categoryEvidence(ctx, node).quotes })
      for (const child of node.children) walk(child, [...path, child.name])
    }
    walk(root, [])
    rootSections.push({ name: root.name, color: root.color, clusters })
  }

  const inClusters = clusteredCodeIds(data)
  const segmentById = new Map(data.segments.map((s) => [s.id, s]))
  const flatCodes = flattenCodeTree(data.codes)

  const blocks: ReportBlock[] = []
  for (const documentId of ctx.caseOrder) {
    const caseBlocks: ReportBlock[] = []
    const shownPassages = new Set<string>()
    let excerptCount = 0
    let themeCount = 0

    for (const section of rootSections) {
      const sectionBlocks: ReportBlock[] = []
      for (const cluster of section.clusters) {
        const quotes = cluster.quotes.filter((q) => q.documentId === documentId)
        if (quotes.length === 0) continue
        themeCount++
        for (const q of quotes) {
          const key = `${q.start}:${q.end}`
          if (!shownPassages.has(key)) excerptCount++
          shownPassages.add(key)
        }
        sectionBlocks.push(...labeledQuoteRun(ctx, cluster.label, quotes))
      }
      if (sectionBlocks.length === 0) continue
      caseBlocks.push({ kind: 'heading', level: 3, text: section.name, color: section.color }, ...sectionBlocks)
    }

    // Passages coded only with codes outside every cluster, grouped by code.
    const otherByCode = new Map<string, DraftQuote[]>()
    for (const coding of data.codings) {
      if (inClusters.has(coding.codeId)) continue
      const segment = segmentById.get(coding.segmentId)
      if (!segment || segment.documentId !== documentId) continue
      if (shownPassages.has(`${segment.start}:${segment.end}`)) continue
      const list = otherByCode.get(coding.codeId) ?? []
      list.push({ documentId, start: segment.start, end: segment.end, text: segment.text })
      otherByCode.set(coding.codeId, list)
    }
    if (otherByCode.size > 0) {
      caseBlocks.push({ kind: 'heading', level: 3, text: d.otherPassages })
      const otherPassages = new Set<string>()
      for (const { code } of flatCodes) {
        const quotes = otherByCode.get(code.id)
        if (!quotes) continue
        const unique = uniqueQuotes(ctx, quotes)
        for (const q of unique) otherPassages.add(`${q.start}:${q.end}`)
        caseBlocks.push(...labeledQuoteRun(ctx, code.name, unique))
      }
      excerptCount += otherPassages.size
    }

    blocks.push({ kind: 'heading', level: 2, text: documentTitle(ctx, documentId) })
    if (ctx.options.includeCounts && excerptCount > 0) {
      blocks.push({ kind: 'paragraph', text: `${d.excerpts(excerptCount)} · ${d.themes(themeCount)}`, style: 'meta' })
    }
    if (caseBlocks.length > 0) blocks.push(...caseBlocks)
    else blocks.push({ kind: 'paragraph', text: d.noPassagesInCase, style: 'meta' })

    const caseNotes = data.notes
      .filter((n) => {
        const at = n.attachedTo
        if (at.kind === 'document') return at.documentId === documentId
        if (at.kind === 'segment') return segmentById.get(at.segmentId)?.documentId === documentId
        return false
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    blocks.push(...notesBlocks(ctx, caseNotes, { inCase: true }))
    blocks.push({ kind: 'paragraph', text: d.prompt.case, style: 'prompt' })
  }
  return blocks
}

/** The results-draft export's entry point — see the block comment above
 * for why this is a separate report builder from buildProjectReport rather
 * than another checkbox in it. */
export function buildResultsDraftReport(data: ProjectData, options: ResultsDraftOptions): Report {
  const ctx = makeDraftContext(data, options)
  const blocks =
    options.axis === 'theme'
      ? buildResultsDraftByTheme(ctx)
      : options.axis === 'case'
        ? buildResultsDraftByCase(ctx)
        : buildResultsDraftByQuestion(ctx)
  return { title: `${data.name} — ${ctx.d.title[options.axis]}`, blocks }
}
