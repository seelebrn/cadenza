import { useMemo, useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { flattenCodeTree } from '@shared/codeTree'
import { getCaseGroups, getCases, getClusterCaseMatrix, getClusterPassages, getCodeCaseMatrix, type CaseInfo } from '@shared/comparison'
import { getAttributeNames } from '@shared/documentOps'
import { retrieveByCode } from '@shared/retrieval'
import { buildClusterTree, type ClusterTreeNode } from '../lib/clusterTree'
import { useRowWindow } from '../lib/useRowWindow'
import type { Segment } from '@shared/types'
import { plural, useLanguage, useT } from '../lib/i18n'

/** Phase 7 — cross-case comparison. A "case" is simply a document (no
 * separate case/participant concept exists in the data model, and this
 * matches how documents are already used everywhere else). Two linked
 * sub-views:
 *  - "Themes × cases": one row per cluster (nested clusters indented, and
 *    optionally the codes filed in each) or per code, one column per case,
 *    the number of passages in each cell and, last, in how many cases the
 *    row appears. With clusters as the themes this is IPA's group
 *    experiential themes table: a group theme gathering personal themes
 *    shows, case by case, who contributes to it. It used to read the code
 *    hierarchy only, so themes built as clusters (as the getting-started
 *    guide advises) never showed in it.
 *  - "Contrast": a Kaufmann-style side-by-side reading — pick one cluster
 *    or code, see every case's passages in its own column, including cases
 *    with none, since absence across cases is itself meaningful.
 * Both can be grouped by a case attribute (see DocumentRecord.attributes):
 * one column per attribute value instead of per case — "what do the
 * nurses say vs. the managers". */

type RowsKind = 'clusters' | 'codes'

interface MatrixRow {
  key: string
  kind: 'cluster' | 'code' | 'note'
  id: string
  name: string
  color: string
  depth: number
  /** Passages per document (only documents with some). */
  counts: Map<string, number>
}

interface ContrastPassage {
  key: string
  documentId: string
  documentTitle: string
  segment: Segment
  /** For a cluster, the codes that put the passage there. */
  via: string
}

function ComparisonView(): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const goToPassage = useWorkspaceUiStore((s) => s.goToPassage)
  const t = useT()
  const language = useLanguage()

  const [mode, setMode] = useState<'matrix' | 'contrast'>('matrix')
  const [includeDescendants, setIncludeDescendants] = useState(true)
  // 'cluster:<id>' or 'code:<id>', or '' before a choice.
  const [contrastTarget, setContrastTarget] = useState('')
  const [groupBy, setGroupBy] = useState('')
  const [rowsChoice, setRowsChoice] = useState<RowsKind | null>(null)
  const [showClusterCodes, setShowClusterCodes] = useState(false)

  const flatCodes = useMemo(() => (data ? flattenCodeTree(data.codes) : []), [data])
  const clusterTree = useMemo(() => (data ? buildClusterTree(data.categories) : []), [data])
  const cases = useMemo(() => (data ? getCases(data) : []), [data])
  const attributeNames = useMemo(() => (data ? getAttributeNames(data) : []), [data])
  const isGrouped = groupBy !== '' && attributeNames.includes(groupBy)
  const hasClusters = clusterTree.length > 0
  // Kaufmann compares hypotheses — clusters holding fiches — not codes,
  // which are only an index there.
  const isKaufmann = data?.method === 'kaufmann'
  // Clusters by default when there are some: they are where themes live.
  const rowsKind: RowsKind = rowsChoice ?? (hasClusters || isKaufmann ? 'clusters' : 'codes')

  // The columns: one per case, or one per attribute value when grouped.
  const columns = useMemo<Array<{ key: string; label: string; cases: CaseInfo[] }>>(() => {
    if (!data) return []
    if (isGrouped) {
      return getCaseGroups(data, groupBy).map((g) => ({ key: g.value, label: g.value, cases: g.cases }))
    }
    return cases.map((c) => ({ key: c.documentId, label: c.documentTitle, cases: [c] }))
  }, [data, cases, isGrouped, groupBy])

  const rows = useMemo<MatrixRow[]>(() => {
    if (!data) return []
    const codeCounts = (codeIds: string[], rollUp: boolean): Map<string, Map<string, number>> => {
      const byCode = new Map<string, Map<string, number>>()
      for (const cell of getCodeCaseMatrix(data, codeIds, rollUp)) {
        const counts = byCode.get(cell.codeId) ?? new Map<string, number>()
        counts.set(cell.documentId, cell.count)
        byCode.set(cell.codeId, counts)
      }
      return byCode
    }
    if (rowsKind === 'codes') {
      const byCode = codeCounts(
        flatCodes.map((f) => f.code.id),
        includeDescendants
      )
      return flatCodes.map(({ code, depth }) => ({
        key: `code:${code.id}`,
        kind: 'code',
        id: code.id,
        name: code.name,
        color: code.color,
        depth,
        counts: byCode.get(code.id) ?? new Map()
      }))
    }
    const byCluster = getClusterCaseMatrix(data, includeDescendants)
    // A code filed in a cluster stands for its whole branch, as everywhere
    // a cluster is read — hence rolled up whatever the checkbox says.
    const byCode = showClusterCodes ? codeCounts(data.codes.map((c) => c.id), true) : new Map()
    const codeById = new Map(data.codes.map((c) => [c.id, c]))
    const noteById = new Map(data.notes.map((n) => [n.id, n]))
    const segmentDocument = new Map(data.segments.map((seg) => [seg.id, seg.documentId]))
    const noteColor = new Map(data.noteCategories.map((c) => [c.id, c.color]))
    const out: MatrixRow[] = []
    const walk = (node: ClusterTreeNode, depth: number, path: string): void => {
      out.push({
        key: `${path}cluster:${node.id}`,
        kind: 'cluster',
        id: node.id,
        name: node.name,
        color: node.color,
        depth,
        counts: byCluster.get(node.id) ?? new Map()
      })
      for (const child of node.children) walk(child, depth + 1, `${path}${node.id}/`)
      if (showClusterCodes) {
        for (const codeId of node.codeIds) {
          const code = codeById.get(codeId)
          if (!code) continue
          out.push({
            key: `${path}${node.id}/code:${code.id}`,
            kind: 'code',
            id: code.id,
            name: code.name,
            color: code.color,
            depth: depth + 1,
            counts: byCode.get(code.id) ?? new Map()
          })
        }
        // Notes filed in it — experiential statements written as notes.
        for (const noteId of node.noteIds) {
          const note = noteById.get(noteId)
          if (note?.attachedTo.kind !== 'segment') continue
          const documentId = segmentDocument.get(note.attachedTo.segmentId)
          if (!documentId) continue
          out.push({
            key: `${path}${node.id}/note:${note.id}`,
            kind: 'note',
            id: note.id,
            name: (note.question?.trim() || note.answer.trim()).replace(/\s+/g, ' '),
            color: (note.noteCategoryId && noteColor.get(note.noteCategoryId)) || '#64748b',
            depth: depth + 1,
            counts: new Map([[documentId, 1]])
          })
        }
      }
    }
    for (const root of clusterTree) walk(root, 0, '')
    return out
  }, [data, rowsKind, flatCodes, clusterTree, includeDescendants, showClusterCodes])

  const contrastPassages = useMemo<ContrastPassage[]>(() => {
    if (!data || !contrastTarget) return []
    const colon = contrastTarget.indexOf(':')
    const kind = contrastTarget.slice(0, colon)
    const id = contrastTarget.slice(colon + 1)
    if (kind === 'cluster') {
      const nameOf = new Map(data.codes.map((c) => [c.id, c.name]))
      const noteOf = new Map(data.notes.map((n) => [n.id, (n.question?.trim() || n.answer.trim()).replace(/\s+/g, ' ')]))
      return getClusterPassages(data, id, includeDescendants).map((p) => ({
        key: p.segment.id,
        documentId: p.documentId,
        documentTitle: p.documentTitle,
        segment: p.segment,
        via: [...p.codeIds.map((c) => nameOf.get(c) ?? ''), ...p.noteIds.map((n) => noteOf.get(n) ?? '')]
          .filter(Boolean)
          .join(' · ')
      }))
    }
    return retrieveByCode(data, id, { includeDescendants }).map((r) => ({
      key: r.codingId,
      documentId: r.documentId,
      documentTitle: r.documentTitle,
      segment: r.segment,
      via: ''
    }))
  }, [data, contrastTarget, includeDescendants])

  const contrastByCase = useMemo(() => {
    const byDoc = new Map<string, ContrastPassage[]>()
    for (const p of contrastPassages) byDoc.set(p.documentId, [...(byDoc.get(p.documentId) ?? []), p])
    return byDoc
  }, [contrastPassages])

  function openContrastFor(row: MatrixRow): void {
    // A note is one passage: open it where it is.
    if (row.kind === 'note' && data) {
      const note = data.notes.find((n) => n.id === row.id)
      const segment =
        note?.attachedTo.kind === 'segment'
          ? data.segments.find((seg) => seg.id === (note.attachedTo as { segmentId: string }).segmentId)
          : undefined
      if (segment) {
        goToPassage({ documentId: segment.documentId, start: segment.start, end: segment.end, text: segment.text })
      }
      return
    }
    setContrastTarget(`${row.kind}:${row.id}`)
    setMode('contrast')
  }

  const rowWindow = useRowWindow(rows.length, 37)

  if (!data) return null

  const hasCases = cases.length > 0
  const hasRows = rowsKind === 'clusters' ? hasClusters : flatCodes.length > 0
  const clusterOptions: Array<{ id: string; name: string; depth: number }> = []
  const collect = (node: ClusterTreeNode, depth: number): void => {
    clusterOptions.push({ id: node.id, name: node.name, depth })
    node.children.forEach((child) => collect(child, depth + 1))
  }
  clusterTree.forEach((root) => collect(root, 0))

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 px-4 py-2 text-sm">
        <button
          className={mode === 'matrix' ? 'font-semibold text-slate-900' : 'text-slate-400 hover:text-slate-600'}
          onClick={() => setMode('matrix')}
        >
          {t('Themes × cases', 'Thèmes × cas')}
        </button>
        <button
          className={mode === 'contrast' ? 'font-semibold text-slate-900' : 'text-slate-400 hover:text-slate-600'}
          onClick={() => setMode('contrast')}
        >
          {t('Contrast side by side', 'Côte à côte')}
        </button>
        {mode === 'matrix' && (
          <span className="flex overflow-hidden rounded border border-slate-300 text-xs">
            <button
              className={`px-2 py-0.5 ${rowsKind === 'clusters' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'}`}
              title={t('One row per cluster, nested clusters indented under theirs', 'Une ligne par cluster, les clusters imbriqués en retrait sous le leur')}
              onClick={() => setRowsChoice('clusters')}
            >
              {t('Clusters', 'Clusters')}
            </button>
            <button
              className={`px-2 py-0.5 ${rowsKind === 'codes' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'}`}
              title={t('One row per code or item, sub-codes indented under theirs', 'Une ligne par code ou item, les sous-codes en retrait sous le leur')}
              onClick={() => setRowsChoice('codes')}
            >
              {t('Codes', 'Codes')}
            </button>
          </span>
        )}
        <label
          className="ml-auto flex items-center gap-1 text-xs text-slate-500"
          title={
            attributeNames.length === 0
              ? t(
                  'Record case attributes (role, site, age…) under a document\'s title in the Workspace to compare groups of cases',
                  'Renseignez des attributs de cas (rôle, site, âge…) sous le titre d’un document, dans l’Espace de travail, pour comparer des groupes de cas'
                )
              : t('One column per value of this attribute, instead of one per case', 'Une colonne par valeur de cet attribut, au lieu d’une par cas')
          }
        >
          {t('Group cases by', 'Regrouper les cas par')}
          <select
            className="rounded border border-slate-300 px-1 py-0.5"
            value={isGrouped ? groupBy : ''}
            onChange={(e) => setGroupBy(e.target.value)}
            disabled={attributeNames.length === 0}
          >
            <option value="">{t('— each case —', '— chaque cas —')}</option>
            {attributeNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {mode === 'matrix' && rowsKind === 'clusters' && (
          <label
            className="flex items-center gap-1 text-xs text-slate-500"
            title={t(
              'Under each cluster, the codes and notes filed in it (an IPA theme\'s experiential statements), each with its own counts',
              'Sous chaque cluster, les codes et notes qui y sont rangés (les énoncés expérientiels d’un thème IPA), chacun avec ses propres comptes'
            )}
          >
            <input type="checkbox" checked={showClusterCodes} onChange={(e) => setShowClusterCodes(e.target.checked)} />
            {t('Show their codes and notes', 'Afficher leurs codes et notes')}
          </label>
        )}
        <label
          className="flex items-center gap-1 text-xs text-slate-500"
          title={
            rowsKind === 'clusters' && mode === 'matrix'
              ? t(
                  'Count a cluster’s nested clusters in it: a group theme then holds the passages of the personal themes it gathers',
                  'Compter dans un cluster ses clusters imbriqués : un thème de groupe contient alors les passages des thèmes personnels qu’il rassemble'
                )
              : t(
                  'Count a code’s sub-codes in it (and a cluster’s nested clusters)',
                  'Compter dans un code ses sous-codes (et dans un cluster ses clusters imbriqués)'
                )
          }
        >
          <input
            type="checkbox"
            checked={includeDescendants}
            onChange={(e) => setIncludeDescendants(e.target.checked)}
          />
          {rowsKind === 'clusters' && mode === 'matrix'
            ? t('Include nested clusters', 'Inclure les clusters imbriqués')
            : t('Roll up sub-codes and nested clusters', 'Inclure sous-codes et clusters imbriqués')}
        </label>
      </div>

      {!hasCases ||
      (mode === 'matrix' && !hasRows) ||
      (mode === 'contrast' && !hasClusters && (isKaufmann || flatCodes.length === 0)) ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-400">
          {!hasCases
            ? t('Import at least one document to compare cases.', 'Importez au moins un document pour comparer des cas.')
            : isKaufmann && !hasClusters && (rowsKind === 'clusters' || mode === 'contrast')
              ? t(
                  'Create a cluster for each hypothesis (Board › New cluster, or the Codes and items panel) and file the sheets that feed or contradict it there: the hypotheses are then set against each interview.',
                  'Créez un cluster par hypothèse (Tableau › Nouveau cluster, ou le panneau Codes et items) et rangez-y les fiches qui la nourrissent ou la contredisent : les hypothèses sont alors confrontées à chaque entretien.'
                )
            : rowsKind === 'clusters' && mode === 'matrix'
              ? t('Create at least one cluster to compare across cases.', 'Créez au moins un cluster pour comparer les cas.')
              : t('Create at least one code to compare across cases.', 'Créez au moins un code pour comparer les cas.')}
        </div>
      ) : mode === 'matrix' ? (
        <div ref={rowWindow.scrollRef} className="relative flex-1 overflow-auto p-4" onScroll={rowWindow.onScroll}>
          <p className="mb-3 max-w-3xl text-xs text-slate-400">
            {rowsKind === 'clusters'
              ? t(
                  'How many passages each cluster holds in each case — those coded with the codes filed in it, those its notes are on, and the quotes filed in it as they are — and, last, in how many cases it appears. With your themes as clusters, this is the group experiential themes table of IPA: a group theme shows who contributes to it. Click a cell to read the passages side by side.',
                  'Combien de passages chaque cluster contient dans chaque cas — ceux codés avec les codes qui y sont rangés, ceux qui portent ses notes et les extraits qui y sont rangés tels quels — et, en dernier, dans combien de cas il apparaît. Avec vos thèmes en clusters, c’est le tableau des thèmes expérientiels de groupe de l’IPA : un thème de groupe montre qui y contribue. Cliquez sur une cellule pour lire les passages côte à côte.'
                )
              : t(
                  'How many coded passages each code/item has in each case, and in how many cases it appears. Click a cell to read the passages side by side.',
                  'Combien de passages codés chaque code/item compte dans chaque cas, et dans combien de cas il apparaît. Cliquez sur une cellule pour lire les passages côte à côte.'
                )}
            {isGrouped &&
              t(
                ` Columns: the cases with each value of “${groupBy}” (and in how many of them).`,
                ` Colonnes : les cas ayant chaque valeur de « ${groupBy} » (et dans combien d’entre eux).`
              )}
          </p>
          <table className="min-w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 border-b border-slate-200 bg-white p-2 text-left font-medium text-slate-500">
                  {rowsKind === 'clusters' ? t('Cluster', 'Cluster') : t('Code / item', 'Code / item')}
                </th>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className="whitespace-nowrap border-b border-slate-200 p-2 text-left font-medium text-slate-500"
                    title={isGrouped ? col.cases.map((c) => c.documentTitle).join(', ') : undefined}
                  >
                    {col.label}
                    {isGrouped && (
                      <span className="ml-1 font-normal text-slate-400">
                        ({plural(language, col.cases.length, t('case', 'cas'), t('cases', 'cas'))})
                      </span>
                    )}
                  </th>
                ))}
                <th
                  className="whitespace-nowrap border-b border-l border-slate-200 p-2 text-left font-medium text-slate-500"
                  title={t('In how many cases this appears', 'Dans combien de cas cela apparaît')}
                >
                  {t('Cases', 'Cas')}
                </th>
              </tr>
            </thead>
            {/* Only the rows in view are rendered (useRowWindow): hence rows
                of one height and a name column of one width, which would
                otherwise follow whichever names happen to be on screen. */}
            <tbody ref={rowWindow.bodyRef}>
              {rowWindow.spacerBefore > 0 && <tr style={{ height: rowWindow.spacerBefore }} aria-hidden />}
              {rows.slice(rowWindow.firstRow, rowWindow.lastRow).map((row) => {
                const caseTotal = cases.filter((c) => (row.counts.get(c.documentId) ?? 0) > 0).length
                return (
                  <tr key={row.key} data-row className="h-9 hover:bg-slate-50">
                    <td
                      className="sticky left-0 z-10 border-b border-slate-100 bg-white px-2 py-0"
                      style={{ paddingLeft: `${row.depth * 14 + 8}px` }}
                      title={row.name}
                    >
                      <span className="flex w-72 items-center gap-1.5">
                        <span
                          className={`inline-block h-2 w-2 flex-shrink-0 ${row.kind === 'cluster' ? 'rounded-sm' : 'rounded-full'}`}
                          style={{ backgroundColor: row.kind === 'note' ? undefined : row.color }}
                        >
                          {row.kind === 'note' && (
                            <span className="-mt-1 block text-[10px] leading-none" style={{ color: row.color }}>
                              ✎
                            </span>
                          )}
                        </span>
                        <span
                          className={`truncate ${row.kind === 'cluster' && rowsKind === 'clusters' ? 'font-medium text-slate-800' : 'text-slate-600'} ${row.kind === 'note' ? 'italic' : ''}`}
                        >
                          {row.name}
                        </span>
                      </span>
                    </td>
                    {columns.map((col) => {
                      let count = 0
                      let caseCount = 0
                      for (const c of col.cases) {
                        const n = row.counts.get(c.documentId) ?? 0
                        count += n
                        if (n > 0) caseCount++
                      }
                      return (
                        <td key={col.key} className="border-b border-slate-100 px-2 py-0">
                          {count > 0 ? (
                            <button
                              className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200"
                              title={
                                isGrouped
                                  ? t(
                                      `${count} passage${count === 1 ? '' : 's'} in ${caseCount} of ${col.cases.length} case${col.cases.length === 1 ? '' : 's'} — see them side by side`,
                                      `${plural('fr', count, 'passage', 'passages')} dans ${caseCount} cas sur ${col.cases.length} — les voir côte à côte`
                                    )
                                  : row.kind === 'note'
                                    ? t('Go to the passage this note is on', 'Aller au passage qui porte cette note')
                                    : t('See these passages side by side', 'Voir ces passages côte à côte')
                              }
                              onClick={() => openContrastFor(row)}
                            >
                              {count}
                              {isGrouped && (
                                <span className="ml-1 font-normal text-slate-400">
                                  {caseCount}/{col.cases.length}
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      )
                    })}
                    <td className="whitespace-nowrap border-b border-l border-slate-100 px-2 py-0 text-slate-500">
                      {caseTotal > 0 ? `${caseTotal}/${cases.length}` : <span className="text-slate-300">—</span>}
                    </td>
                  </tr>
                )
              })}
              {rowWindow.spacerAfter > 0 && <tr style={{ height: rowWindow.spacerAfter }} aria-hidden />}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2 text-sm">
            <select
              className="max-w-full rounded border border-slate-300 px-2 py-1"
              value={contrastTarget}
              onChange={(e) => setContrastTarget(e.target.value)}
            >
              <option value="">{t('Choose a cluster or a code…', 'Choisir un cluster ou un code…')}</option>
              {clusterOptions.length > 0 && (
                <optgroup label={t('Clusters', 'Clusters')}>
                  {clusterOptions.map((c) => (
                    <option key={c.id} value={`cluster:${c.id}`}>
                      {'—'.repeat(c.depth)} {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {flatCodes.length > 0 && (
                <optgroup label={t('Codes & items', 'Codes et items')}>
                  {flatCodes.map(({ code, depth }) => (
                    <option key={code.id} value={`code:${code.id}`}>
                      {'—'.repeat(depth)} {code.name} ({code.kind})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div className="flex-1 overflow-auto p-4">
            {contrastTarget === '' && (
              <p className="text-sm text-slate-400">
                {t(
                  'Pick a cluster or a code to see how every case addresses it, side by side.',
                  'Choisissez un cluster ou un code pour voir, côte à côte, comment chaque cas l’aborde.'
                )}
              </p>
            )}
            {contrastTarget !== '' && (
              <div className="flex gap-3 overflow-x-auto pb-2">
                {columns.map((col) => {
                  const results = col.cases.flatMap((c) => contrastByCase.get(c.documentId) ?? [])
                  return (
                    <div key={col.key} className="w-72 flex-shrink-0 rounded border border-slate-200">
                      <div className="border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold text-slate-600">
                        {col.label}
                        <span className="ml-1 font-normal text-slate-400">
                          ({results.length}
                          {isGrouped ? ` · ${plural(language, col.cases.length, t('case', 'cas'), t('cases', 'cas'))}` : ''})
                        </span>
                      </div>
                      <div className="max-h-[60vh] space-y-2 overflow-y-auto p-2">
                        {results.length === 0 && (
                          <p className="text-xs italic text-slate-400">
                            {isGrouped
                              ? t('No instances in these cases.', 'Aucune occurrence dans ces cas.')
                              : t('No instances in this case.', 'Aucune occurrence dans ce cas.')}
                          </p>
                        )}
                        {results.map((r) => (
                          <div key={r.key} className="rounded border border-slate-100 bg-white p-2 text-xs">
                            {isGrouped && <p className="mb-0.5 text-[10px] text-slate-400">{r.documentTitle}</p>}
                            {r.via && <p className="mb-0.5 font-medium text-slate-600">{r.via}</p>}
                            <p className="italic text-slate-700">&ldquo;{r.segment.text}&rdquo;</p>
                            <button
                              className="mt-1 text-slate-400 hover:text-slate-600 hover:underline"
                              onClick={() =>
                                goToPassage({
                                  documentId: r.documentId,
                                  start: r.segment.start,
                                  end: r.segment.end,
                                  text: r.segment.text
                                })
                              }
                            >
                              {t('Go to passage →', 'Aller au passage →')}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default ComparisonView
