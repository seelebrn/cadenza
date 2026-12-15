// IPA tables (Smith, Flowers & Larkin, 2022): the table of personal
// experiential themes (PETs) for each participant, and the table of group
// experiential themes (GETs) across them — the two tables an IPA write-up
// is built from. Cadenza has no PET/GET objects of its own: themes are
// clusters, experiential statements are codes (see the getting-started
// guide), so both tables are read off the cluster tree rather than off a
// structure the user would have to declare.
//  - PET table, one per case: every cluster holding passages of that case,
//    with their nesting path, and under each its statements (the codes and
//    notes that put the passages there) with a quote or two and where they
//    are (§). Then the case's coded statements filed in no cluster yet (not
//    its loose notes: exploratory notes would swamp the table).
//  - GET table: first an overview — each cluster against each participant
//    (how many passages; nested clusters counted in theirs) and how many
//    participants it gathers; then each top-level cluster in turn, its
//    nested clusters, and for each participant who contributes to it their
//    statements and quotes.

import type { Report, ReportBlock } from '@shared/reportModel'
import type { CategoryRecord, ProjectData, Segment } from '@shared/types'
import { getCases, getClusterCaseMatrix, getClusterPassages, type ClusterPassage } from '@shared/comparison'
import { getParagraphStartOffsets } from '@shared/text'
import { buildClusterTree, type ClusterTreeNode } from './clusterTree'
import { shortCaseNames, type ReportLanguage } from './reportBuilders'
import { buildIpaWorkshop } from './ipaWorkshop'

export interface IpaTablesOptions {
  language: ReportLanguage
  personal: boolean
  group: boolean
  /** Quotes shown per statement (0 = all); every location is listed anyway. */
  quotesPerStatement: number
}

const IPA_STRINGS = {
  en: {
    title: 'IPA tables',
    personalHeading: (name: string) => `Personal experiential themes — ${name}`,
    personalMeta:
      'Each cluster holding passages of this interview, with its experiential statements (the codes and notes filed in it), a quote and where each passage is (§ = paragraph).',
    theme: 'Personal experiential theme',
    statement: 'Experiential statement',
    quote: 'Quote',
    location: 'Where',
    unclustered: 'Not in a theme yet',
    filedAsIs: '(quote filed as it is)',
    noPassages: 'No passages of this interview are in a cluster or coded yet.',
    groupHeading: 'Group experiential themes',
    groupMeta:
      'Each cluster against each participant: how many of their passages it holds (nested clusters counted in theirs). Then each group theme in turn, with what each participant contributes to it.',
    groupTheme: 'Group experiential theme',
    participants: 'Total',
    participant: 'Participant',
    subtheme: 'Theme',
    presence: (n: number, total: number, names: string) =>
      `Present for ${n} participant${n === 1 ? '' : 's'} of ${total}${n > 0 ? `: ${names}` : ''}.`,
    noClusters:
      'No group themes yet: gather the personal themes into group themes first (Analysis → IPA: PETs → GETs).',
    loosePets: 'Personal themes not gathered into a group theme: ',
    noDocuments: 'No interviews in the project yet.',
    more: (n: number) => `(+${n} more)`,
    listSeparator: '; ',
    open: '“',
    close: '”'
  },
  fr: {
    title: 'Tableaux IPA',
    personalHeading: (name: string) => `Thèmes expérientiels personnels — ${name}`,
    personalMeta:
      "Chaque cluster contenant des passages de cet entretien, avec ses énoncés expérientiels (les codes et les notes qui y sont classés), un extrait et l'emplacement de chaque passage (§ = paragraphe).",
    theme: 'Thème expérientiel personnel',
    statement: 'Énoncé expérientiel',
    quote: 'Extrait',
    location: 'Où',
    unclustered: 'Pas encore dans un thème',
    filedAsIs: '(extrait classé tel quel)',
    noPassages: "Aucun passage de cet entretien n'est encore codé ou classé dans un cluster.",
    groupHeading: 'Thèmes expérientiels de groupe',
    groupMeta:
      'Chaque cluster face à chaque participant : combien de ses passages il contient (les clusters imbriqués comptent dans le leur). Puis chaque thème de groupe, avec ce que chaque participant y apporte.',
    groupTheme: 'Thème expérientiel de groupe',
    participants: 'Total',
    participant: 'Participant',
    subtheme: 'Thème',
    presence: (n: number, total: number, names: string) =>
      `Présent chez ${n} participant${n > 1 ? 's' : ''} sur ${total}${n > 0 ? ` : ${names}` : ''}.`,
    noClusters:
      "Pas encore de thèmes de groupe : rassemblez d'abord les thèmes personnels (Analysis → IPA: PETs → GETs).",
    loosePets: 'Thèmes personnels rassemblés dans aucun thème de groupe : ',
    noDocuments: 'Aucun entretien dans le projet pour le moment.',
    more: (n: number) => `(+${n} autre${n > 1 ? 's' : ''})`,
    listSeparator: ' ; ',
    open: '« ',
    close: ' »'
  }
}

type IpaStrings = (typeof IPA_STRINGS)['en']

interface IpaContext {
  data: ProjectData
  options: IpaTablesOptions
  s: IpaStrings
  caseOrder: string[]
  shortName: Map<string, string>
  paragraphOffsets: Map<string, number[]>
  codeName: Map<string, string>
  /** A note as a statement: its question and answer, on one line. */
  noteText: Map<string, string>
  /** Passages filed directly in each cluster (not its nested ones'). */
  ownPassages: Map<string, ClusterPassage[]>
}

/** "§3": the paragraph a passage starts in, counted from 1. */
function location(ctx: IpaContext, segment: Segment): string {
  const offsets = ctx.paragraphOffsets.get(segment.documentId) ?? []
  let paragraph = 0
  offsets.forEach((offset, i) => {
    if (offset <= segment.start) paragraph = i
  })
  return `§${paragraph + 1}`
}

function quoted(ctx: IpaContext, text: string): string {
  return `${ctx.s.open}${text.replace(/\s*\n+\s*/g, ' ').trim()}${ctx.s.close}`
}

interface StatementRow {
  statement: string
  quotes: string
  where: string
}

/** One participant's passages in one cluster, gathered by statement (the
 * codes that put each passage there, in codebook order): quotes capped,
 * every location listed. */
function statementRows(ctx: IpaContext, passages: ClusterPassage[]): StatementRow[] {
  // A passage with two statements (two codes, or a code and a note) is
  // listed under each.
  const groups = new Map<string, ClusterPassage[]>()
  for (const p of passages) {
    const statements = [
      ...p.codeIds.map((id) => ctx.codeName.get(id) ?? ''),
      ...p.noteIds.map((id) => ctx.noteText.get(id) ?? '')
    ].filter(Boolean)
    for (const statement of statements.length > 0 ? statements : [ctx.s.filedAsIs]) {
      groups.set(statement, [...(groups.get(statement) ?? []), p])
    }
  }
  const cap = ctx.options.quotesPerStatement
  return [...groups.entries()].map(([statement, list]) => {
    const shown = cap > 0 ? list.slice(0, cap) : list
    const quotes = shown.map((p) => quoted(ctx, p.segment.text))
    if (shown.length < list.length) quotes.push(ctx.s.more(list.length - shown.length))
    return { statement, quotes: quotes.join('\n'), where: list.map((p) => location(ctx, p.segment)).join(', ') }
  })
}

function walkClusters(
  roots: ClusterTreeNode[],
  visit: (node: ClusterTreeNode, path: string[], depth: number) => void
): void {
  const walk = (node: ClusterTreeNode, path: string[], depth: number): void => {
    visit(node, [...path, node.name], depth)
    for (const child of node.children) walk(child, [...path, node.name], depth + 1)
  }
  for (const root of roots) walk(root, [], 0)
}

function personalTable(ctx: IpaContext, documentId: string, roots: ClusterTreeNode[]): ReportBlock[] {
  const { s, data } = ctx
  const name = ctx.shortName.get(documentId) ?? ''
  const title = data.documents.find((d) => d.id === documentId)?.title ?? name
  const rows: string[][] = []
  walkClusters(roots, (node, path) => {
    const passages = (ctx.ownPassages.get(node.id) ?? []).filter((p) => p.documentId === documentId)
    if (passages.length === 0) return
    // A top cluster named after the participant (the guide's way of keeping
    // a case's themes together) says nothing in their own table.
    const shownPath = path.length > 1 && (path[0] === name || path[0] === title) ? path.slice(1) : path
    statementRows(ctx, passages).forEach((row, i) =>
      rows.push([i === 0 ? shownPath.join(' › ') : '', row.statement, row.quotes, row.where])
    )
  })

  // The case's statements filed in no cluster: still to be themed.
  const clustered = new Set<string>()
  for (const cluster of data.categories) for (const id of cluster.codeIds) clustered.add(id)
  const parentOf = new Map(data.codes.map((c) => [c.id, c.parentId]))
  const isClustered = (codeId: string): boolean => {
    for (let id: string | null | undefined = codeId; id; id = parentOf.get(id)) if (clustered.has(id)) return true
    return false
  }
  const segmentById = new Map(data.segments.map((seg) => [seg.id, seg]))
  const loose = new Map<string, ClusterPassage>()
  for (const coding of data.codings) {
    if (isClustered(coding.codeId)) continue
    const segment = segmentById.get(coding.segmentId)
    if (!segment || segment.documentId !== documentId) continue
    const passage = loose.get(segment.id) ?? { documentId, documentTitle: title, segment, codeIds: [], noteIds: [] }
    if (!passage.codeIds.includes(coding.codeId)) passage.codeIds.push(coding.codeId)
    loose.set(segment.id, passage)
  }
  const codeOrder = new Map(data.codes.map((c, i) => [c.id, i]))
  const loosePassages = [...loose.values()].sort((a, b) => a.segment.start - b.segment.start)
  loosePassages.forEach((p) => p.codeIds.sort((a, b) => codeOrder.get(a)! - codeOrder.get(b)!))
  statementRows(ctx, loosePassages).forEach((row, i) =>
    rows.push([i === 0 ? s.unclustered : '', row.statement, row.quotes, row.where])
  )

  const blocks: ReportBlock[] = [{ kind: 'heading', level: 2, text: s.personalHeading(name) }]
  if (title !== name) blocks.push({ kind: 'paragraph', text: title, style: 'meta' })
  if (rows.length === 0) return [...blocks, { kind: 'paragraph', text: s.noPassages, style: 'meta' }]
  return [
    ...blocks,
    { kind: 'table', headers: [s.theme, s.statement, s.quote, s.location], rows, widths: [24, 26, 40, 10] }
  ]
}

function groupTables(ctx: IpaContext, roots: ClusterTreeNode[]): ReportBlock[] {
  const { s, data, caseOrder } = ctx
  const matrix = getClusterCaseMatrix(data, true)
  const names = caseOrder.map((id) => ctx.shortName.get(id) ?? '')
  const contributors = (clusterId: string): string[] =>
    caseOrder.filter((id) => (matrix.get(clusterId)?.get(id) ?? 0) > 0)

  const overviewRows: string[][] = []
  walkClusters(roots, (node, _path, depth) => {
    const who = contributors(node.id)
    overviewRows.push([
      `${' '.repeat(depth * 4)}${node.name}`,
      ...caseOrder.map((id) => String(matrix.get(node.id)?.get(id) ?? '') || '—'),
      `${who.length}/${caseOrder.length}`
    ])
  })
  const nameShare = Math.max(25, 100 - 12 * (caseOrder.length + 1))
  const caseShare = (100 - nameShare) / (caseOrder.length + 1)
  const blocks: ReportBlock[] = [
    { kind: 'heading', level: 2, text: s.groupHeading },
    { kind: 'paragraph', text: s.groupMeta, style: 'meta' },
    {
      kind: 'table',
      headers: [s.groupTheme, ...names, s.participants],
      rows: overviewRows,
      widths: [nameShare, ...caseOrder.map(() => caseShare), caseShare]
    }
  ]

  for (const root of roots) {
    const who = contributors(root.id)
    blocks.push({ kind: 'heading', level: 3, text: root.name, color: root.color })
    if (root.definition.trim()) blocks.push({ kind: 'paragraph', text: root.definition.trim(), style: 'intro' })
    blocks.push({
      kind: 'paragraph',
      text: s.presence(who.length, caseOrder.length, who.map((id) => ctx.shortName.get(id)).join(', ')),
      style: 'meta'
    })
    const rows: string[][] = []
    walkClusters([root], (node, path) => {
      const own = ctx.ownPassages.get(node.id) ?? []
      let firstOfTheme = true
      for (const documentId of caseOrder) {
        const passages = own.filter((p) => p.documentId === documentId)
        if (passages.length === 0) continue
        statementRows(ctx, passages).forEach((row, i) => {
          rows.push([
            firstOfTheme ? (path.length > 1 ? path.slice(1).join(' › ') : node.name) : '',
            i === 0 ? ctx.shortName.get(documentId) ?? '' : '',
            row.statement,
            `${row.quotes}\n(${row.where})`
          ])
          firstOfTheme = false
        })
      }
    })
    if (rows.length > 0) {
      blocks.push({
        kind: 'table',
        headers: [s.subtheme, s.participant, s.statement, s.quote],
        rows,
        widths: [22, 14, 24, 40]
      })
    }
  }
  return blocks
}

export function buildIpaTablesReport(data: ProjectData, options: IpaTablesOptions): Report {
  const s = IPA_STRINGS[options.language]
  const ownPassages = new Map<string, ClusterPassage[]>(
    data.categories.map((c: CategoryRecord) => [c.id, getClusterPassages(data, c.id, false)])
  )
  const ctx: IpaContext = {
    data,
    options,
    s,
    caseOrder: getCases(data).map((c) => c.documentId),
    shortName: shortCaseNames(data.documents),
    paragraphOffsets: new Map(data.documents.map((d) => [d.id, getParagraphStartOffsets(d.paragraphs)])),
    codeName: new Map(data.codes.map((c) => [c.id, c.name])),
    noteText: new Map(
      data.notes.map((n) => [
        n.id,
        [n.question?.trim(), n.answer.trim()].filter(Boolean).join(' — ').replace(/\s+/g, ' ')
      ])
    ),
    ownPassages
  }
  const roots = buildClusterTree(data.categories)
  const blocks: ReportBlock[] = []
  if (ctx.caseOrder.length === 0) blocks.push({ kind: 'paragraph', text: s.noDocuments, style: 'meta' })
  else {
    if (options.personal) for (const id of ctx.caseOrder) blocks.push(...personalTable(ctx, id, roots))
    if (options.group) {
      // The group themes as the IPA workshop sees them: not the clusters
      // named after a participant, nor a PET left at the top.
      const workshop = buildIpaWorkshop(data)
      const getIds = new Set(workshop.gets.map((g) => g.cluster.id))
      const getRoots = roots.filter((r) => getIds.has(r.id))
      const loose = workshop.cases.flatMap((c) => c.pets.filter((p) => !p.getId).map((p) => `${c.shortName} — ${p.cluster.name}`))
      if (getRoots.length > 0) {
        blocks.push(...groupTables(ctx, getRoots))
        if (loose.length > 0) blocks.push({ kind: 'paragraph', text: loose.join(s.listSeparator), lead: s.loosePets })
      }
      else {
        blocks.push({ kind: 'heading', level: 2, text: s.groupHeading })
        blocks.push({ kind: 'paragraph', text: s.noClusters, style: 'meta' })
      }
    }
  }
  return { title: `${data.name} — ${s.title}`, blocks }
}
