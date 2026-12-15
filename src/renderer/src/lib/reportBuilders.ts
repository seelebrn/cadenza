// Builds the format-agnostic Report (see @shared/reportModel) the export
// dialog offers — one flexible document assembled from whichever sections
// the user checked, rather than several fixed, separately-triggered
// report types. Lives in renderer/src/lib (not @shared) because it needs
// buildClusterTree from this same directory — everything else it touches
// (@shared/codeTree, @shared/retrieval, @shared/comparison) is already
// pure/shared, this file just adds the tree-walking assembly on top.

import type { Report, ReportBlock } from '@shared/reportModel'
import type { CategoryRecord, CodeNode, DocumentRecord, NoteRecord, ProjectData, Segment } from '@shared/types'
import { buildTree } from './codebookTree'
import type { TreeNode } from './codebookTree'
import { buildClusterTree } from './clusterTree'
import type { ClusterTreeNode } from './clusterTree'
import { retrieveByCode } from '@shared/retrieval'
import { getParagraphStartOffsets, joinParagraphs, quoteInContext } from '@shared/text'
import { getCases, getClusterPassages, getCodeCaseMatrix } from '@shared/comparison'
import { locateInProject } from '@shared/citation'
import { buildIpaWorkshop } from './ipaWorkshop'
import { getCodeCooccurrenceMatrix } from '@shared/cooccurrence'
import { flattenCodeTree } from '@shared/codeTree'
import { getAttributeNames } from '@shared/documentOps'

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
    return { kind: 'paragraph', text: quoteInContext(fullText, start, end, quote, contextWords), style: 'quote' }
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
      blocks.push({ kind: 'paragraph', lead: t.notePrefix, text: `${t.questionPrefix}${note.question}` })
      blocks.push({ kind: 'paragraph', text: note.answer })
    } else {
      blocks.push({ kind: 'paragraph', lead: t.notePrefix, text: note.answer })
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
// picks — by cluster, by case, or by question — into the skeleton of a
// qualitative results section, still to be interpreted and written.
// Its shape follows the usual one in published qualitative research
// (COREQ, SRQR): a table of participants, an overview of the clusters, then
// one section per cluster with its items and a few signed quotes.
// Deliberate choices:
//   - no generated prose, ever. It only rearranges what the user already
//     wrote (quotes, their own notes) — never summarizes or paraphrases it.
//     The highlighted prompts say what is left to write, not what to think.
//   - under a cluster, quotes come item by item, so each quote says what it
//     illustrates; each is signed with the interviewee's short name and the
//     case attributes picked at export ("Camille, 8 months"), as COREQ asks.
//   - the writer's notes sit right under the quote they comment on, opened
//     by a bold "Analytic note:", so data and interpretation stay told apart
//     without sending the reader back and forth.
//   - no figures to copy into the text: the interviewees an item appears in
//     are named beside it, which is what the writer needs to judge whether
//     it is shared or singular. Only hidden quotes are counted, discreetly.
//   - short enough to write into: a passage appears once per section, and
//     only the first few quotes per item are kept, spread across interviews.
//   - "cluster", not "theme", in the wording: the same structure serves
//     IPA, AQA and other methods that don't speak of themes.
// The axis is a required, explicit choice (not auto-detected from the
// project's method) — which axis fits the analysis is itself a
// methodological decision the app shouldn't make on the writer's behalf.

export type ResultsDraftAxis = 'theme' | 'case' | 'question' | 'ipa'

export interface ResultsDraftOptions {
  axis: ResultsDraftAxis
  /** Defaults to English. */
  language?: ReportLanguage
  /** The writer's own analytic notes, each under the quote it is on. */
  includeNotes: boolean
  contextWords: number
  /** Quotes kept per item (by cluster/question) or per cluster within an
   * interview (by case). 0 keeps them all. */
  quotesPerItem: number
  /** Items illustrated per cluster (by cluster/question), the first in
   * `itemOrder`; the others are only named. 0 keeps them all. */
  itemsPerCluster?: number
  /** 'shared': the items found in the most interviews first; 'cluster':
   * the order they're filed in. Defaults to 'cluster'. */
  itemOrder?: 'shared' | 'cluster'
  /** Case attributes added after the interviewee's name to sign a quote
   * ("Camille, ICU, 8 months"), in this order. */
  signatureAttributes?: string[]
}

const DRAFT_STRINGS = {
  en: {
    title: {
      theme: 'Results draft (by cluster)',
      case: 'Results draft (by case)',
      question: 'Results draft (by question)',
      ipa: 'Results draft (IPA, by group experiential theme)'
    },
    introPrompt: {
      theme: '[To write: introduce this cluster in two or three sentences.]',
      parent: '[To write: introduce this cluster and its sub-clusters in two or three sentences.]',
      case: '[To write: introduce this interview (context, interviewee) in two or three sentences.]',
      question: '[To write: introduce this question in a sentence or two.]',
      ipa: '[To write: what this group theme is about, and what the participants share in it.]'
    },
    prompt: {
      theme: '[To write: what does this cluster contribute to the research question?]',
      case: '[To write: what characterizes this case?]',
      question: '[To write: what does this evidence suggest as an answer?]',
      ipa: '[To write: where the participants converge, and how each one lives it in their own way.]'
    },
    participants: 'Participants',
    participantsMeta: 'Who the interviews are with. Quotes below are signed with these names.',
    interview: 'Interview',
    document: 'Document',
    noAttributes:
      'No case attributes yet: add them (age, role, seniority…) at the top of each document to fill in this table.',
    overview: 'Overview of clusters',
    overviewQuestions: 'Overview of questions',
    cluster: 'Cluster',
    question: 'Question',
    definition: 'Definition',
    noClusters: 'No clusters yet — group codes and notes into clusters first.',
    noQuestions: 'No question-clusters yet — an analytic question is a cluster whose kind is set to question.',
    noDocuments: 'No documents yet.',
    nothingFiled: '(nothing filed here yet)',
    synthesis: 'Synthetic answer: ',
    statement: 'Experiential statement: ',
    overviewGets: 'Overview of the group experiential themes',
    groupTheme: 'Group experiential theme',
    contributors: 'Participants',
    presence: (n: number, total: number, names: string) =>
      `Present for ${n} participant${n === 1 ? '' : 's'} of ${total}${n > 0 ? `: ${names}` : ''}.`,
    noGets: 'No group themes yet: gather the personal themes in Analysis › IPA: PETs → GETs first.',
    loosePets: 'Personal themes not gathered into a group theme',
    formerNames: 'Earlier wordings of this question: ',
    mergedNote: 'merged in',
    splitNote: 'split from it',
    dateLocale: 'en-GB',
    noPassagesInCase: '(no coded passages in this case yet)',
    notApplied: '(not yet applied to any passage)',
    sameAsAbove: '(its passages are quoted above)',
    filedHere: 'Passages filed directly here',
    otherItems: 'Other items: ',
    listSeparator: '; ',
    otherPassages: 'Other coded passages',
    hidden: (total: number, shown: number) => `${shown} of ${total} quotes shown`,
    openQuote: '“',
    closeQuote: '”'
  },
  fr: {
    title: {
      theme: 'Brouillon de résultats (par cluster)',
      case: 'Brouillon de résultats (par cas)',
      question: 'Brouillon de résultats (par question)',
      ipa: 'Brouillon de résultats (IPA, par thème expérientiel de groupe)'
    },
    introPrompt: {
      theme: '[À rédiger : présenter ce cluster en deux ou trois phrases.]',
      parent: '[À rédiger : présenter ce cluster et ses sous-clusters en deux ou trois phrases.]',
      case: "[À rédiger : présenter cet entretien (contexte, personne interviewée) en deux ou trois phrases.]",
      question: '[À rédiger : présenter cette question en une ou deux phrases.]',
      ipa: '[À rédiger : ce dont parle ce thème de groupe, et ce que les participants y partagent.]'
    },
    prompt: {
      theme: '[À rédiger : ce que ce cluster apporte à la question de recherche.]',
      case: '[À rédiger : ce qui caractérise ce cas.]',
      question: '[À rédiger : ce que ces éléments suggèrent comme réponse.]',
      ipa: '[À rédiger : où les participants convergent, et comment chacun le vit à sa manière.]'
    },
    participants: 'Caractéristiques de la population enquêtée',
    participantsMeta: 'Les personnes interviewées. Les citations ci-dessous sont signées de ces noms.',
    interview: 'Entretien',
    document: 'Document',
    noAttributes:
      "Aucun attribut de cas pour l'instant : ajoutez-en (âge, poste, ancienneté…) en haut de chaque document pour compléter ce tableau.",
    overview: "Vue d'ensemble des clusters",
    overviewQuestions: "Vue d'ensemble des questions",
    cluster: 'Cluster',
    question: 'Question',
    definition: 'Définition',
    noClusters: "Aucun cluster pour l'instant : regroupez d'abord des codes et des notes en clusters.",
    noQuestions:
      "Aucun cluster-question pour l'instant : une question analytique est un cluster dont le type est « question ».",
    noDocuments: "Aucun document pour l'instant.",
    nothingFiled: "(rien n'est classé ici pour l'instant)",
    synthesis: 'Réponse synthétique : ',
    statement: 'Énoncé expérientiel : ',
    overviewGets: "Vue d'ensemble des thèmes expérientiels de groupe",
    groupTheme: 'Thème expérientiel de groupe',
    contributors: 'Participants',
    presence: (n: number, total: number, names: string) =>
      `Présent chez ${n} participant${n > 1 ? 's' : ''} sur ${total}${n > 0 ? ` : ${names}` : ''}.`,
    noGets: "Pas encore de thèmes de groupe : rassemblez d'abord les thèmes personnels dans Analysis › IPA: PETs → GETs.",
    loosePets: 'Thèmes personnels rassemblés dans aucun thème de groupe',
    formerNames: 'Formulations antérieures de cette question : ',
    mergedNote: 'fusionnée',
    splitNote: 'dont elle est issue',
    dateLocale: 'fr-FR',
    noPassagesInCase: "(aucun passage codé dans ce cas pour l'instant)",
    notApplied: "(appliqué à aucun passage pour l'instant)",
    sameAsAbove: '(ses passages sont cités plus haut)',
    filedHere: 'Passages classés directement ici',
    otherItems: 'Autres items : ',
    listSeparator: ' ; ',
    otherPassages: 'Autres passages codés',
    hidden: (total: number, shown: number) => `${shown} citation${shown === 1 ? '' : 's'} sur ${total}`,
    openQuote: '« ',
    closeQuote: ' »'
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
  segmentById: Map<string, Segment>
  /** Cases in the project's order (oldest imported first). */
  caseOrder: string[]
  /** "Camille" for "Interview — Camille (ICU, 8 months)". */
  shortNameById: Map<string, string>
}

/** A short name per document, to sign quotes: the title without a trailing
 * parenthesis and without what comes before its last dash ("Interview —
 * Camille (ICU)" → "Camille"). Where that leaves two documents with the
 * same name, or nothing, they keep their full title. */
export function shortCaseNames(documents: DocumentRecord[]): Map<string, string> {
  const guess = new Map<string, string>()
  for (const doc of documents) {
    const base = doc.title.replace(/\s*\([^()]*\)\s*$/, '').trim()
    const last = base.split(/\s+[—–-]\s+/).pop()?.trim() ?? ''
    guess.set(doc.id, last || doc.title)
  }
  const uses = new Map<string, number>()
  for (const name of guess.values()) uses.set(name, (uses.get(name) ?? 0) + 1)
  return new Map(documents.map((doc) => [doc.id, uses.get(guess.get(doc.id)!)! > 1 ? doc.title : guess.get(doc.id)!]))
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
    segmentById: new Map(data.segments.map((s) => [s.id, s])),
    caseOrder: getCases(data).map((c) => c.documentId),
    shortNameById: shortCaseNames(data.documents)
  }
}

function caseName(ctx: DraftContext, documentId: string): string {
  return ctx.shortNameById.get(documentId) ?? ctx.t.deletedDocument
}

/** "Camille, ICU, 8 months": the short name and the picked attributes the
 * case has. */
function signature(ctx: DraftContext, documentId: string): string {
  const attributes = ctx.documentById.get(documentId)?.attributes ?? {}
  const values = (ctx.options.signatureAttributes ?? []).map((name) => attributes[name]?.trim()).filter(Boolean)
  return [caseName(ctx, documentId), ...values].join(', ')
}

/** Each passage once, in reading order (case order, then position). */
function uniqueQuotes(ctx: DraftContext, quotes: DraftQuote[]): DraftQuote[] {
  const seen = new Set<string>()
  const caseRank = new Map(ctx.caseOrder.map((id, i) => [id, i]))
  return quotes
    .filter((q) => {
      const key = quoteKey(q)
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

function quoteKey(q: DraftQuote): string {
  return `${q.documentId}:${q.start}:${q.end}`
}

/** The first `cap` quotes, taken in turn from each interview so that one
 * talkative interviewee doesn't fill the whole item; then back in reading
 * order. 0 keeps them all. */
function spreadQuotes(ctx: DraftContext, quotes: DraftQuote[], cap: number): DraftQuote[] {
  if (cap <= 0 || quotes.length <= cap) return quotes
  const byCase = new Map<string, DraftQuote[]>()
  for (const q of quotes) byCase.set(q.documentId, [...(byCase.get(q.documentId) ?? []), q])
  const queues = [...byCase.values()]
  const picked: DraftQuote[] = []
  for (let round = 0; picked.length < cap; round++) {
    for (const queue of queues) if (queue[round] && picked.length < cap) picked.push(queue[round])
  }
  return uniqueQuotes(ctx, picked)
}

/** "« quote » (Camille, ICU)" — or just "« quote »" in the by-case draft,
 * where the interview is the heading. With context words, the coded part
 * is the bracketed one. */
function draftQuoteBlock(ctx: DraftContext, q: DraftQuote, signed: boolean): ReportBlock {
  const { d } = ctx
  const fullText = ctx.documentTextById.get(q.documentId)
  const body =
    ctx.options.contextWords > 0 && fullText !== undefined
      ? quoteInContext(fullText, q.start, q.end, q.text, ctx.options.contextWords)
      : q.text
  const sign = signed ? ` (${signature(ctx, q.documentId)})` : ''
  return { kind: 'paragraph', text: `${d.openQuote}${body}${d.closeQuote}${sign}`, style: 'quote' }
}

/** A note as the draft shows it: "Analytic note:" in bold, then the note.
 * An answer to the section's own question shows just its answer — the
 * question is the heading right above. */
function draftNoteBlocks(ctx: DraftContext, note: NoteRecord, sectionQuestion?: string): ReportBlock[] {
  const lead = ctx.t.notePrefix
  const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()
  if (note.question && !(sectionQuestion && same(note.question, sectionQuestion))) {
    return [
      { kind: 'paragraph', lead, text: `${ctx.t.questionPrefix}${note.question}` },
      { kind: 'paragraph', text: note.answer }
    ]
  }
  return [{ kind: 'paragraph', lead, text: note.answer }]
}

/** Places a section's notes: each right under the first quote its passage
 * lies within, the rest at the end of the section with their own passage. */
class NotePlacer {
  private pending: NoteRecord[]
  constructor(
    private ctx: DraftContext,
    notes: NoteRecord[],
    private signed: boolean,
    private sectionQuestion?: string
  ) {
    this.pending = ctx.options.includeNotes ? notes : []
  }
  private passageOf(note: NoteRecord): Segment | undefined {
    const at = note.attachedTo
    return at.kind === 'segment' ? this.ctx.segmentById.get(at.segmentId) : undefined
  }
  /** The notes whose passage lies within this quote. */
  after(q: DraftQuote): ReportBlock[] {
    const placed = this.pending.filter((n) => {
      const own = this.passageOf(n)
      return own !== undefined && own.documentId === q.documentId && q.start <= own.start && own.end <= q.end
    })
    if (placed.length === 0) return []
    this.pending = this.pending.filter((n) => !placed.includes(n))
    return placed.flatMap((n) => draftNoteBlocks(this.ctx, n, this.sectionQuestion))
  }
  /** Leaves out the notes on passages the draft doesn't show because of a
   * limit (an item only named, a quote past the cap): the writer chose to
   * show less there. They stay in the codes-and-notes export. */
  drop(quotes: DraftQuote[]): void {
    this.pending = this.pending.filter((n) => {
      const own = this.passageOf(n)
      return !(own && quotes.some((q) => own.documentId === q.documentId && q.start <= own.start && own.end <= q.end))
    })
  }
  /** The notes not placed under a quote: their passage, then the note. */
  rest(): ReportBlock[] {
    const blocks = this.pending.flatMap((n) => {
      const own = this.passageOf(n)
      const passage = own
        ? [draftQuoteBlock(this.ctx, { documentId: own.documentId, start: own.start, end: own.end, text: own.text }, this.signed)]
        : []
      return [...passage, ...draftNoteBlocks(this.ctx, n, this.sectionQuestion)]
    })
    this.pending = []
    return blocks
  }
}

/** Quotes under a label, each followed by the notes on it; a discreet line
 * says how many were left out. */
function quoteRun(ctx: DraftContext, label: string, quotes: DraftQuote[], placer: NotePlacer, signed: boolean): ReportBlock[] {
  const shown = spreadQuotes(ctx, quotes, ctx.options.quotesPerItem)
  const blocks: ReportBlock[] = [{ kind: 'paragraph', text: label, style: 'label' }]
  for (const q of shown) blocks.push(draftQuoteBlock(ctx, q, signed), ...placer.after(q))
  placer.drop(quotes.filter((q) => !shown.includes(q)))
  if (shown.length < quotes.length) {
    blocks.push({ kind: 'paragraph', text: ctx.d.hidden(quotes.length, shown.length), style: 'meta' })
  }
  return blocks
}

function quoteOf(segment: Segment): DraftQuote {
  return { documentId: segment.documentId, start: segment.start, end: segment.end, text: segment.text }
}

/** A cluster's notes, oldest first (the order a questioning pass or memo
 * trail was actually written in). */
function clusterNotes(ctx: DraftContext, node: CategoryRecord): NoteRecord[] {
  const noteById = new Map(ctx.data.notes.map((n) => [n.id, n]))
  return node.noteIds
    .map((id) => noteById.get(id))
    .filter((n): n is NoteRecord => Boolean(n))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/** Every passage filed directly under a category — via a member code
 * (rolled up with its own sub-codes: a member code stands in for its whole
 * branch, same reasoning as the cross-case matrix), as a raw segment, or as
 * the passage of a note filed there (a hypothesis made of commented
 * passages, in Kaufmann) — each once. Not its sub-clusters': they get their
 * own sections. */
function categoryQuotes(ctx: DraftContext, node: CategoryRecord): DraftQuote[] {
  const quotes: DraftQuote[] = []
  for (const codeId of node.codeIds) {
    for (const r of retrieveByCode(ctx.data, codeId, { includeDescendants: true })) quotes.push(quoteOf(r.segment))
  }
  for (const segmentId of node.segmentIds) {
    const segment = ctx.segmentById.get(segmentId)
    if (segment) quotes.push(quoteOf(segment))
  }
  for (const note of clusterNotes(ctx, node)) {
    const at = note.attachedTo
    const segment = at.kind === 'segment' ? ctx.segmentById.get(at.segmentId) : undefined
    if (segment) quotes.push(quoteOf(segment))
  }
  return uniqueQuotes(ctx, quotes)
}

/** A cluster's member codes, without those already below another member
 * (they're rolled up in it). */
function topMemberCodes(ctx: DraftContext, node: CategoryRecord): CodeNode[] {
  const codeById = new Map(ctx.data.codes.map((c) => [c.id, c]))
  const members = new Set(node.codeIds.filter((id) => codeById.has(id)))
  const hasAncestorIn = (id: string): boolean => {
    for (let p = codeById.get(id)?.parentId; p; p = codeById.get(p)?.parentId) if (members.has(p)) return true
    return false
  }
  return [...members].filter((id) => !hasAncestorIn(id)).map((id) => codeById.get(id)!)
}

/** Opening part, whatever the axis: who was interviewed, with the case
 * attributes — the "Table 1" of a qualitative article. */
function participantsBlocks(ctx: DraftContext): ReportBlock[] {
  const { d, data } = ctx
  if (ctx.caseOrder.length === 0) return []
  const attributes = getAttributeNames(data)
  const showTitle = ctx.caseOrder.some((id) => caseName(ctx, id) !== ctx.documentById.get(id)?.title)
  const headers = [d.interview, ...(showTitle ? [d.document] : []), ...attributes]
  const rows = ctx.caseOrder.map((id) => {
    const doc = ctx.documentById.get(id)!
    return [caseName(ctx, id), ...(showTitle ? [doc.title] : []), ...attributes.map((a) => doc.attributes[a] ?? '')]
  })
  return [
    { kind: 'heading', level: 2, text: d.participants },
    { kind: 'paragraph', text: d.participantsMeta, style: 'meta' },
    { kind: 'table', headers, rows },
    ...(attributes.length === 0 ? [{ kind: 'paragraph', text: d.noAttributes, style: 'meta' } as ReportBlock] : [])
  ]
}

function headingLevel(depth: number): 2 | 3 | 4 {
  return Math.min(depth + 2, 4) as 2 | 3 | 4
}

// A cluster name that already starts with its own marker: "[1] …", "(2) …",
// "1. …", "1.2 …", "3) …", "IV. …", "b) …".
const OWN_NUMBERING = /^\s*(\[\d+\]|\(\d+\)|\d+(\.\d+)+|\d+[.)]|[IVXLC]+[.)]|[a-z]\))(\s|$)/

/** Whether the draft numbers its sections: not when the writer's own
 * cluster names already carry numbers, which would read "1 [1] …". Decided
 * once per draft so the sections stay consistent. */
function useSectionNumbers(names: string[]): boolean {
  return !names.some((name) => OWN_NUMBERING.test(name))
}

/** The clusters a by-cluster or by-question draft has sections for, each
 * with its section number, in order. */
interface DraftSection {
  node: ClusterTreeNode
  number: number[]
  hasSubsections: boolean
}

function draftSections(ctx: DraftContext, axis: 'theme' | 'question'): DraftSection[] {
  const sections: DraftSection[] = []
  const tree = buildClusterTree(ctx.data.categories)
  if (axis === 'theme') {
    const walk = (node: ClusterTreeNode, number: number[]): void => {
      sections.push({ node, number, hasSubsections: node.children.length > 0 })
      node.children.forEach((child, i) => walk(child, [...number, i + 1]))
    }
    tree.forEach((root, i) => walk(root, [i + 1]))
    return sections
  }
  // Every category can carry notes/codes/quotes regardless of its `kind`, so
  // this walks the *whole* tree (a question nested under a theme still
  // surfaces) but keeps only questions, numbered among themselves.
  const containsQuestion = (node: ClusterTreeNode): boolean =>
    node.children.some((c) => c.kind === 'question' || containsQuestion(c))
  const walk = (node: ClusterTreeNode, prefix: number[], counter: { n: number }): void => {
    if (node.kind === 'question') {
      counter.n++
      const number = [...prefix, counter.n]
      sections.push({ node, number, hasSubsections: containsQuestion(node) })
      const inner = { n: 0 }
      for (const child of node.children) walk(child, number, inner)
    } else {
      for (const child of node.children) walk(child, prefix, counter)
    }
  }
  const top = { n: 0 }
  for (const root of tree) walk(root, [], top)
  return sections
}

function sectionLabel(ctx: DraftContext, node: ClusterTreeNode): string {
  return node.kind === 'question' ? `${ctx.d.openQuote}${node.name}${ctx.d.closeQuote}` : node.name
}

/** The "Table 2": one row per section, numbered, with its definition. */
function overviewBlocks(ctx: DraftContext, sections: DraftSection[], numbered: boolean, axis: 'theme' | 'question'): ReportBlock[] {
  const { d } = ctx
  const rows = sections.map(({ node, number }) => {
    const indent = '    '.repeat(number.length - 1)
    return [`${indent}${numbered ? `${number.join('.')} ` : ''}${sectionLabel(ctx, node)}`, node.definition.trim()]
  })
  return [
    { kind: 'heading', level: 2, text: axis === 'question' ? d.overviewQuestions : d.overview },
    { kind: 'table', headers: [axis === 'question' ? d.question : d.cluster, d.definition], rows }
  ]
}

/** One cluster's section: heading, definition, a prompt to introduce it,
 * then item by item a few signed quotes with the notes on them, the
 * passages filed directly in the cluster, its other notes, and a prompt to
 * interpret it. A parent with nothing of its own is just a part title. */
function sectionBlocks(ctx: DraftContext, section: DraftSection, axis: 'theme' | 'question', numbered: boolean): ReportBlock[] {
  const { d } = ctx
  const { node, number } = section
  const blocks: ReportBlock[] = [
    {
      kind: 'heading',
      level: headingLevel(number.length - 1),
      text: numbered ? `${number.join('.')} ${sectionLabel(ctx, node)}` : sectionLabel(ctx, node),
      color: node.color
    }
  ]
  if (node.definition.trim()) blocks.push({ kind: 'paragraph', text: node.definition, style: 'intro' })
  // How the question was worded before (the AQA canevas evolves), and the
  // synthetic answer written for it in the AQA workspace — which then
  // stands where the prompt to announce the section would.
  if (node.formerNames && node.formerNames.length > 0) {
    const list = node.formerNames.map(
      (f) =>
        `${d.openQuote}${f.name}${d.closeQuote} (${f.kind === 'merged' ? `${d.mergedNote}, ` : f.kind === 'split' ? `${d.splitNote}, ` : ''}${new Date(f.until).toLocaleDateString(d.dateLocale)})`
    )
    blocks.push({ kind: 'paragraph', text: d.formerNames + list.join(d.listSeparator), style: 'meta' })
  }
  const synthesis = node.synthesis?.trim() ?? ''
  if (synthesis) blocks.push({ kind: 'paragraph', lead: d.synthesis, text: synthesis })
  // A question reads as one wherever it sits, even among themes.
  const asQuestion = axis === 'question' || node.kind === 'question'
  const introPrompt = asQuestion ? d.introPrompt.question : section.hasSubsections ? d.introPrompt.parent : d.introPrompt.theme
  const pushIntroPrompt = (): void => {
    if (!synthesis) blocks.push({ kind: 'paragraph', text: introPrompt, style: 'prompt' })
  }

  const items = topMemberCodes(ctx, node)
  const notes = clusterNotes(ctx, node)
  const rawSegments = node.segmentIds.map((id) => ctx.segmentById.get(id)).filter((s): s is Segment => Boolean(s))
  if (items.length === 0 && rawSegments.length === 0 && (!ctx.options.includeNotes || notes.length === 0)) {
    if (section.hasSubsections) pushIntroPrompt()
    else blocks.push({ kind: 'paragraph', text: d.nothingFiled, style: 'meta' })
    return blocks
  }
  pushIntroPrompt()

  const placer = new NotePlacer(ctx, notes, true, node.kind === 'question' ? node.name : undefined)
  const handled = new Set<string>()
  const evidence = items.map((code, rank) => {
    const all = uniqueQuotes(
      ctx,
      retrieveByCode(ctx.data, code.id, { includeDescendants: true }).map((r) => quoteOf(r.segment))
    )
    const cases = [...new Set(all.map((q) => q.documentId))].map((id) => caseName(ctx, id))
    return { code, rank, all, cases }
  })
  // Most shared first: found in more interviews, then more passages, then
  // the cluster's own order.
  if (ctx.options.itemOrder === 'shared') {
    evidence.sort((a, b) => b.cases.length - a.cases.length || b.all.length - a.all.length || a.rank - b.rank)
  }
  const cap = ctx.options.itemsPerCluster ?? 0
  const illustrated = cap > 0 ? evidence.slice(0, cap) : evidence
  const named = cap > 0 ? evidence.slice(cap) : []
  for (const { code, all, cases } of illustrated) {
    const label = cases.length > 0 ? `${code.name} — ${cases.join(', ')}` : code.name
    const fresh = all.filter((q) => !handled.has(quoteKey(q)))
    fresh.forEach((q) => handled.add(quoteKey(q)))
    if (fresh.length === 0) {
      blocks.push({ kind: 'paragraph', text: label, style: 'label' })
      blocks.push({ kind: 'paragraph', text: all.length === 0 ? d.notApplied : d.sameAsAbove, style: 'meta' })
      continue
    }
    blocks.push(...quoteRun(ctx, label, fresh, placer, true))
  }
  if (named.length > 0) {
    const list = named.map(({ code, cases }) => (cases.length > 0 ? `${code.name} (${cases.join(', ')})` : code.name))
    blocks.push({ kind: 'paragraph', lead: d.otherItems, text: list.join(d.listSeparator) })
    named.forEach(({ all }) => all.forEach((q) => handled.add(quoteKey(q))))
    placer.drop(named.flatMap(({ all }) => all))
  }
  const filed = uniqueQuotes(ctx, rawSegments.map(quoteOf)).filter((q) => !handled.has(quoteKey(q)))
  if (filed.length > 0) blocks.push(...quoteRun(ctx, d.filedHere, filed, placer, true))
  blocks.push(...placer.rest())
  blocks.push({ kind: 'paragraph', text: asQuestion ? d.prompt.question : d.prompt.theme, style: 'prompt' })
  return blocks
}

function buildResultsDraftByCluster(ctx: DraftContext, axis: 'theme' | 'question'): ReportBlock[] {
  const sections = draftSections(ctx, axis)
  if (sections.length === 0) {
    return [{ kind: 'paragraph', text: axis === 'question' ? ctx.d.noQuestions : ctx.d.noClusters, style: 'meta' }]
  }
  const numbered = useSectionNumbers(sections.map((s) => s.node.name))
  return [
    ...overviewBlocks(ctx, sections, numbered, axis),
    ...sections.flatMap((section) => sectionBlocks(ctx, section, axis, numbered))
  ]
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

// Case-first, rather than cluster-first: preserves each interview's own
// internal logic (Kaufmann-style close reading) before any cross-case
// comparison — which is already covered separately by the cross-case
// comparison report/view, not duplicated here. Within a case, passages are
// grouped by cluster, so which clusters carry this case shows at a glance.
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
      clusters.push({ label: path.length > 0 ? path.join(' › ') : node.name, quotes: categoryQuotes(ctx, node) })
      for (const child of node.children) walk(child, [...path, child.name])
    }
    walk(root, [])
    rootSections.push({ name: root.name, color: root.color, clusters })
  }

  const inClusters = clusteredCodeIds(data)
  const flatCodes = flattenCodeTree(data.codes)

  const blocks: ReportBlock[] = []
  for (const documentId of ctx.caseOrder) {
    const caseNotes = data.notes
      .filter((n) => {
        const at = n.attachedTo
        if (at.kind === 'document') return at.documentId === documentId
        if (at.kind === 'segment') return ctx.segmentById.get(at.segmentId)?.documentId === documentId
        return false
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const placer = new NotePlacer(ctx, caseNotes, false)
    const caseBlocks: ReportBlock[] = []
    const shownPassages = new Set<string>()

    for (const section of rootSections) {
      const sectionBlocks: ReportBlock[] = []
      for (const cluster of section.clusters) {
        const quotes = cluster.quotes.filter((q) => q.documentId === documentId && !shownPassages.has(quoteKey(q)))
        if (quotes.length === 0) continue
        quotes.forEach((q) => shownPassages.add(quoteKey(q)))
        sectionBlocks.push(...quoteRun(ctx, cluster.label, quotes, placer, false))
      }
      if (sectionBlocks.length === 0) continue
      caseBlocks.push({ kind: 'heading', level: 3, text: section.name, color: section.color }, ...sectionBlocks)
    }

    // Passages coded only with codes outside every cluster, grouped by code.
    const otherByCode = new Map<string, DraftQuote[]>()
    for (const coding of data.codings) {
      if (inClusters.has(coding.codeId)) continue
      const segment = ctx.segmentById.get(coding.segmentId)
      if (!segment || segment.documentId !== documentId) continue
      if (shownPassages.has(quoteKey(quoteOf(segment)))) continue
      const list = otherByCode.get(coding.codeId) ?? []
      list.push(quoteOf(segment))
      otherByCode.set(coding.codeId, list)
    }
    if (otherByCode.size > 0) {
      caseBlocks.push({ kind: 'heading', level: 3, text: d.otherPassages })
      for (const { code } of flatCodes) {
        const quotes = otherByCode.get(code.id)
        if (quotes) caseBlocks.push(...quoteRun(ctx, code.name, uniqueQuotes(ctx, quotes), placer, false))
      }
    }

    blocks.push({ kind: 'heading', level: 2, text: ctx.documentById.get(documentId)?.title ?? ctx.t.deletedDocument })
    blocks.push({ kind: 'paragraph', text: d.introPrompt.case, style: 'prompt' })
    if (caseBlocks.length > 0) blocks.push(...caseBlocks)
    else blocks.push({ kind: 'paragraph', text: d.noPassagesInCase, style: 'meta' })
    blocks.push(...placer.rest())
    blocks.push({ kind: 'paragraph', text: d.prompt.case, style: 'prompt' })
  }
  return blocks
}

/** The results-draft export's entry point — see the block comment above
 * for why this is a separate report builder from buildProjectReport rather
 * than another checkbox in it. */
/** IPA (Smith, Flowers & Larkin, 2022): one section per group experiential
 * theme, as the IPA workshop sees them; under it, each contributing
 * participant with the personal theme(s) it gathers, their passages cited
 * with where they are, each followed by its experiential statements (the
 * codes and notes filed in the theme). Convergence and divergence are the
 * writer's to say: that is what the prompts ask. */
function buildResultsDraftIpa(ctx: DraftContext): ReportBlock[] {
  const { data, d } = ctx
  if (ctx.caseOrder.length === 0) return [{ kind: 'paragraph', text: d.noDocuments, style: 'meta' }]
  const workshop = buildIpaWorkshop(data)
  if (workshop.gets.length === 0) return [{ kind: 'paragraph', text: d.noGets, style: 'meta' }]
  const codeName = new Map(data.codes.map((c) => [c.id, c.name]))
  const noteText = new Map(
    data.notes.map((n) => [n.id, [n.question?.trim(), n.answer.trim()].filter(Boolean).join(' — ').replace(/\s+/g, ' ')])
  )
  const names = (ids: string[]): string => ids.map((id) => caseName(ctx, id)).join(', ')
  const numbered = useSectionNumbers(workshop.gets.map((g) => g.cluster.name))

  const blocks: ReportBlock[] = [
    { kind: 'heading', level: 2, text: d.overviewGets },
    {
      kind: 'table',
      headers: [d.groupTheme, d.contributors],
      rows: workshop.gets.map((g, i) => [
        numbered ? `${i + 1} ${g.cluster.name}` : g.cluster.name,
        `${names(g.documentIds)} (${g.documentIds.length}/${ctx.caseOrder.length})`
      ])
    }
  ]
  workshop.gets.forEach((get, index) => {
    blocks.push({
      kind: 'heading',
      level: 2,
      text: numbered ? `${index + 1} ${get.cluster.name}` : get.cluster.name,
      color: get.cluster.color
    })
    if (get.cluster.definition.trim()) blocks.push({ kind: 'paragraph', text: get.cluster.definition, style: 'intro' })
    blocks.push({
      kind: 'paragraph',
      text: d.presence(get.documentIds.length, ctx.caseOrder.length, names(get.documentIds)),
      style: 'meta'
    })
    blocks.push({ kind: 'paragraph', text: d.introPrompt.ipa, style: 'prompt' })
    const passages = getClusterPassages(data, get.cluster.id, true)
    for (const documentId of get.documentIds) {
      const own = passages.filter((p) => p.documentId === documentId).sort((a, b) => a.segment.start - b.segment.start)
      const pets = get.pets.filter((p) => p.documentId === documentId).map((p) => p.cluster.name)
      blocks.push({ kind: 'paragraph', text: pets.length > 0 ? `${caseName(ctx, documentId)} — ${pets.join(' ; ')}` : caseName(ctx, documentId), style: 'label' })
      const cap = ctx.options.quotesPerItem
      const shown = cap > 0 ? own.slice(0, cap) : own
      for (const p of shown) {
        const q = quoteOf(p.segment)
        const fullText = ctx.documentTextById.get(documentId)
        const body =
          ctx.options.contextWords > 0 && fullText !== undefined
            ? quoteInContext(fullText, q.start, q.end, q.text, ctx.options.contextWords)
            : q.text
        const where = locateInProject(data, documentId, q.start, q.end)
        blocks.push({ kind: 'paragraph', text: `${d.openQuote}${body}${d.closeQuote} (${signature(ctx, documentId)}, ${where})`, style: 'quote' })
        const statements = [...p.codeIds.map((id) => codeName.get(id) ?? ''), ...p.noteIds.map((id) => noteText.get(id) ?? '')].filter(Boolean)
        for (const statement of statements) blocks.push({ kind: 'paragraph', lead: d.statement, text: statement })
      }
      if (shown.length < own.length) blocks.push({ kind: 'paragraph', text: d.hidden(own.length, shown.length), style: 'meta' })
    }
    blocks.push({ kind: 'paragraph', text: d.prompt.ipa, style: 'prompt' })
  })
  const loose = workshop.cases.flatMap((c) => c.pets.filter((p) => !p.getId).map((p) => `${c.shortName} — ${p.cluster.name}`))
  if (loose.length > 0) {
    blocks.push({ kind: 'heading', level: 3, text: d.loosePets })
    blocks.push({ kind: 'paragraph', text: loose.join(d.listSeparator) })
  }
  return blocks
}

export function buildResultsDraftReport(data: ProjectData, options: ResultsDraftOptions): Report {
  const ctx = makeDraftContext(data, options)
  const body =
    options.axis === 'case'
      ? buildResultsDraftByCase(ctx)
      : options.axis === 'ipa'
        ? buildResultsDraftIpa(ctx)
        : buildResultsDraftByCluster(ctx, options.axis)
  return { title: `${data.name} — ${ctx.d.title[options.axis]}`, blocks: [...participantsBlocks(ctx), ...body] }
}
