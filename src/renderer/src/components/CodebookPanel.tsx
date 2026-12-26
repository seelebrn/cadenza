import { useEffect, useMemo, useState } from 'react'
import { useFeatures } from '../lib/methods'
import type { DragEvent } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { buildClusterTree, DRAG_KIND_MIME, SOURCE_CLUSTER_MIME } from '../lib/clusterTree'
import type { ClusterTreeNode } from '../lib/clusterTree'
import {
  buildTree,
  filterClusterTree,
  filterClusterTreeByIds,
  filterTreeByIds,
  filterTreeByQuery,
  findTreeNode,
  pruneClaimed
} from '../lib/codebookTree'
import type { TreeNode } from '../lib/codebookTree'
import type { CategoryKind, CodeNode, TagKind } from '@shared/types'
import ClusterRowShell from './ClusterRowShell'
import RenameDialog from './RenameDialog'
import { useT } from '../lib/i18n'
import LlmBadge from './LlmBadge'
import LlmImportSummary from './LlmImportSummary'
import type { LlmImportReport } from '@shared/llmCodesImport'
import { shortCaseNames } from '../lib/reportBuilders'

const PALETTE = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899']

function nextColor(count: number): string {
  return PALETTE[count % PALETTE.length]
}

type MergedRootNode =
  | { kind: 'code'; id: string; createdAt: string; node: TreeNode }
  | { kind: 'cluster'; id: string; createdAt: string; node: ClusterTreeNode }

function CodebookPanel(): JSX.Element {
  const t = useT()
  const data = useProjectStore((s) => s.data)
  const addCode = useProjectStore((s) => s.addCode)
  const importLlmCodes = useProjectStore((s) => s.importLlmCodes)
  const [llmReport, setLlmReport] = useState<LlmImportReport | null>(null)
  const reparentCode = useProjectStore((s) => s.reparentCode)
  const applyCodeToSelection = useProjectStore((s) => s.applyCodeToSelection)
  const createCategory = useProjectStore((s) => s.createCategory)
  // Nesting/un-nesting from this tree has no board-drag position to derive
  // a placement from (unlike doing it on the board itself), so it also
  // resets the default board's cluster layout to recompute fresh —
  // otherwise a cluster that's already been touched once on the board
  // stays frozen wherever it was, ignoring this change entirely.
  const reparentCategory = useProjectStore((s) => s.reparentCategoryAndReflowBoard)
  // Removing a code from a cluster (the root drop zone's "outside" case)
  // has no board-drag position to shrink the cluster from — reflows the
  // default board so the destination visibly shrinks back down.
  const removeCodeFromCategory = useProjectStore((s) => s.removeCodeFromCategoryAndReflowBoard)
  const fileSpanUnderCategory = useProjectStore((s) => s.fileSpanUnderCategory)
  const withBatch = useProjectStore((s) => s.withBatch)
  const activeSpan = useWorkspaceUiStore((s) => s.activeSpan)
  const clearUi = useWorkspaceUiStore((s) => s.clear)
  const suggestedCodeName = useWorkspaceUiStore((s) => s.suggestedCodeName)
  const setSuggestedCodeName = useWorkspaceUiStore((s) => s.setSuggestedCodeName)

  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<TagKind | 'cluster'>('code')
  // Only shown/used when newKind === 'cluster' — same theme/question choice
  // Analysis > Clusters and the board's own "+ New cluster" already offer;
  // this form used to hardcode 'theme', making it impossible to create an
  // AQA-style question-cluster from the Workspace sidebar.
  // 'folder': a participant's folder (IPA), tied to the interview chosen.
  const [newClusterKind, setNewClusterKind] = useState<CategoryKind | 'folder'>('theme')
  const [folderDocumentId, setFolderDocumentId] = useState('')
  const features = useFeatures()
  const createFolder = useProjectStore((s) => s.createFolder)
  const shortNames = useMemo(() => shortCaseNames(data?.documents ?? []), [data?.documents])
  const [isRootDragOver, setIsRootDragOver] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  // "This doc" narrows the codebook to the open document — the codes used
  // in it, and the clusters holding them — so a case's own codes can be
  // worked on without the others' (IPA's experiential statements, one
  // participant at a time). Codes used nowhere yet stay in view: one just
  // created must not disappear.
  const [scope, setScope] = useState<'all' | 'document'>('all')
  const selectedDocumentId = useWorkspaceUiStore((s) => s.selectedDocumentId)

  const codes = useMemo(() => data?.codes ?? [], [data])
  const clusters = useMemo(() => data?.categories ?? [], [data])
  const normalizedQuery = searchQuery.trim().toLowerCase()

  const documentScope = useMemo(() => {
    if (scope !== 'document' || !data || !selectedDocumentId) return null
    const segmentDocument = new Map(data.segments.map((seg) => [seg.id, seg.documentId]))
    const usedHere = new Set<string>()
    const usedAnywhere = new Set<string>()
    for (const coding of data.codings) {
      usedAnywhere.add(coding.codeId)
      if (segmentDocument.get(coding.segmentId) === selectedDocumentId) usedHere.add(coding.codeId)
    }
    const codeIds = new Set(data.codes.filter((c) => usedHere.has(c.id) || !usedAnywhere.has(c.id)).map((c) => c.id))
    const clusterIds = new Set(
      data.categories
        .filter((c) => c.segmentIds.some((id) => segmentDocument.get(id) === selectedDocumentId))
        .map((c) => c.id)
    )
    return { codeIds, clusterIds }
  }, [scope, data, selectedDocumentId])

  // The full natural code hierarchy, kept around (unpruned) as a lookup
  // table for cluster rows to pull a member's own subtree from — a code
  // nested under another code doesn't lose that nesting just because it's
  // also filed under a cluster.
  const fullCodeTree = useMemo(() => buildTree(codes), [codes])
  const claimedCodeIds = useMemo(() => new Set(clusters.flatMap((c) => c.codeIds)), [clusters])
  const visibleCodeRoots = useMemo(() => {
    const pruned = pruneClaimed(fullCodeTree, claimedCodeIds)
    const scoped = documentScope ? filterTreeByIds(pruned, documentScope.codeIds) : pruned
    return filterTreeByQuery(scoped, normalizedQuery)
  }, [fullCodeTree, claimedCodeIds, normalizedQuery, documentScope])
  const clusterTree = useMemo(() => {
    const tree = buildClusterTree(clusters)
    const scoped = documentScope
      ? filterClusterTreeByIds(tree, fullCodeTree, documentScope.codeIds, documentScope.clusterIds)
      : tree
    return filterClusterTree(scoped, fullCodeTree, normalizedQuery)
  }, [clusters, fullCodeTree, normalizedQuery, documentScope])

  // One combined, chronologically-ordered tree: clusters and un-clustered
  // root codes as siblings, exactly like the user asked for — a cluster is
  // just another kind of row in the same tree, not a separate section.
  const mergedRoots = useMemo<MergedRootNode[]>(() => {
    const entries: MergedRootNode[] = [
      ...visibleCodeRoots.map((n) => ({ kind: 'code' as const, id: n.id, createdAt: n.createdAt, node: n })),
      ...clusterTree.map((n) => ({ kind: 'cluster' as const, id: n.id, createdAt: n.createdAt, node: n }))
    ]
    return entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }, [visibleCodeRoots, clusterTree])

  // "Promote to code" (from the notes panel) drops a suggested name here.
  useEffect(() => {
    if (suggestedCodeName === null) return
    setNewName(suggestedCodeName)
    setSuggestedCodeName(null)
  }, [suggestedCodeName, setSuggestedCodeName])

  function handleCreate(): void {
    const name = newName.trim()
    if (newKind === 'cluster' && newClusterKind === 'folder') {
      const documentId = folderDocumentId || selectedDocumentId || data?.documents[0]?.id
      if (!documentId) return
      createFolder(documentId, name || shortNames.get(documentId) || '', '#64748b')
      setNewName('')
      return
    }
    if (!name) return
    if (newKind === 'cluster') {
      const clusterKind: CategoryKind = newClusterKind === 'question' ? 'question' : 'theme'
      withBatch(() => {
        const clusterId = createCategory(name, clusterKind, nextColor(codes.length + clusters.length))
        if (clusterId && activeSpan) {
          fileSpanUnderCategory(activeSpan.documentId, activeSpan.start, activeSpan.end, activeSpan.text, clusterId)
        }
      })
      setNewName('')
      return
    }
    withBatch(() => {
      const codeId = addCode({ name, kind: newKind, color: nextColor(codes.length) })
      if (codeId && activeSpan) {
        applyCodeToSelection(activeSpan.documentId, activeSpan.start, activeSpan.end, activeSpan.text, codeId)
      }
    })
    setNewName('')
  }

  function handleRootDrop(e: DragEvent): void {
    e.preventDefault()
    setIsRootDragOver(false)
    const kind = e.dataTransfer.getData(DRAG_KIND_MIME)
    const draggedId = e.dataTransfer.getData('text/plain')
    if (!draggedId) return
    if (kind === 'cluster') {
      reparentCategory(draggedId, null)
      return
    }
    // A code dropped at the root: if it was shown under a cluster, "outside"
    // means leaving that cluster (its own code-hierarchy position, if any,
    // is untouched and it'll reappear there). Otherwise this is the
    // existing un-nest-from-parent-code gesture.
    const sourceClusterId = e.dataTransfer.getData(SOURCE_CLUSTER_MIME)
    if (sourceClusterId) removeCodeFromCategory(sourceClusterId, draggedId)
    else reparentCode(draggedId, null)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {activeSpan && (
        <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <p className="mb-1 font-medium">
            {t(
              'Apply as many codes/clusters as you like to the highlighted text below, then clear it:',
              'Appliquez autant de codes et de clusters que vous voulez au texte surligné ci-dessous, puis effacez la sélection :'
            )}
          </p>
          <p className="italic">&ldquo;{activeSpan.text}&rdquo;</p>
          <button className="mt-1 text-amber-700 underline" onClick={clearUi}>
            {t('Done — clear selection', 'Terminé — effacer la sélection')}
          </button>
        </div>
      )}

      <div className="border-b border-slate-200 px-3 py-1.5 text-right">
        <button
          className="text-xs text-slate-500 hover:underline"
          onClick={() => void importLlmCodes().then(setLlmReport)}
        >
          {t('Import LLM-coded data (.json)', 'Importer des données codées par un LLM (.json)')}
        </button>
        {llmReport && (
          <div className="mt-1 text-left">
            <LlmImportSummary report={llmReport} onClose={() => setLlmReport(null)} />
          </div>
        )}
      </div>

      <div className="flex gap-2 border-b border-slate-200 p-3">
        <select
          className="rounded border border-slate-300 text-xs"
          value={newKind}
          onChange={(e) => setNewKind(e.target.value as TagKind | 'cluster')}
        >
          <option value="code">{t('Code', 'Code')}</option>
          {/* Inventory items: the comprehensive interview's (and the free mode's). */}
          {features.items && <option value="item">{t('Item', 'Item')}</option>}
          <option value="cluster">{t('Cluster', 'Cluster')}</option>
        </select>
        {newKind === 'cluster' && (
          <select
            className="rounded border border-slate-300 text-xs"
            value={newClusterKind}
            title={t(
              "A theme is an emergent grouping; a question is itself the analytic question (AQA-style) — whatever's filed under it reads as evidence/answers.",
              'Un thème est un regroupement émergent ; une question est elle-même la question analytique (façon AQA) — ce qui est classé dessous se lit comme éléments de réponse.'
            )}
            onChange={(e) => {
              setNewClusterKind(e.target.value as CategoryKind | 'folder')
              if (e.target.value === 'folder') setFolderDocumentId(selectedDocumentId ?? data?.documents[0]?.id ?? '')
            }}
          >
            <option value="theme">{t('Theme', 'Thème')}</option>
            {features.questions && <option value="question">{t('Question', 'Question')}</option>}
            {features.ipa && <option value="folder">{t('Interview folder', "Dossier d'entretien")}</option>}
          </select>
        )}
        {newKind === 'cluster' && newClusterKind === 'folder' && (
          <select
            className="max-w-[7rem] rounded border border-slate-300 text-xs"
            title={t('The interview this folder stands for', "L'entretien dont c'est le dossier")}
            value={folderDocumentId}
            onChange={(e) => setFolderDocumentId(e.target.value)}
          >
            {(data?.documents ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {shortNames.get(d.id) ?? d.title}
              </option>
            ))}
          </select>
        )}
        <input
          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder={
            newKind === 'cluster'
              ? newClusterKind === 'question'
                ? t('New analytic question…', 'Nouvelle question analytique…')
                : newClusterKind === 'folder'
                  ? t('Name (optional)', 'Nom (facultatif)')
                  : t('New theme…', 'Nouveau thème…')
              : t(`New ${newKind}…`, newKind === 'item' ? 'Nouvel item…' : 'Nouveau code…')
          }
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
        />
        <button
          className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-700"
          onClick={handleCreate}
        >
          {t('Add', 'Ajouter')}
        </button>
      </div>

      <div className="flex items-center gap-2 border-b border-slate-200 p-2 text-xs text-slate-500">
        <input
          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
          placeholder={t('Filter codes/clusters…', 'Filtrer codes et clusters…')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <span className="flex flex-shrink-0 overflow-hidden rounded border border-slate-300">
          <button
            className={`px-1.5 py-0.5 ${scope === 'document' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'} disabled:opacity-40`}
            title={t(
              'Only the codes used in the open document (and those not used yet), with the clusters holding them',
              'Seulement les codes utilisés dans le document ouvert (et ceux pas encore utilisés), avec les clusters qui les contiennent'
            )}
            disabled={!selectedDocumentId}
            onClick={() => setScope('document')}
          >
            {t('This doc', 'Ce doc')}
          </button>
          <button
            className={`px-1.5 py-0.5 ${scope === 'all' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'}`}
            title={t('Every code in the project', 'Tous les codes du projet')}
            onClick={() => setScope('all')}
          >
            {t('All', 'Tous')}
          </button>
        </span>
      </div>

      <div
        className={`flex-1 overflow-auto p-2 ${isRootDragOver ? 'bg-blue-50' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setIsRootDragOver(true)
        }}
        onDragLeave={() => setIsRootDragOver(false)}
        onDrop={handleRootDrop}
      >
        {mergedRoots.length === 0 && (
          <p className="p-3 text-center text-sm text-slate-400">
            {normalizedQuery
              ? t('Nothing matches that filter.', 'Rien ne correspond à ce filtre.')
              : documentScope
                ? t('No codes used in this document yet.', 'Aucun code utilisé dans ce document pour l’instant.')
                : t('No codes or clusters yet.', 'Aucun code ni aucun cluster pour l’instant.')}
          </p>
        )}
        {mergedRoots.length > 0 && !normalizedQuery && (
          <p className="mb-1 px-1 text-[10px] text-slate-400">
            {t(
              'Drag a code onto a cluster to group it, or onto another code to nest it — drop here to move it back out. Clusters made here show up on the board, and vice versa.',
              'Glissez un code sur un cluster pour l’y regrouper, ou sur un autre code pour l’y imbriquer — déposez-le ici pour l’en sortir. Les clusters créés ici apparaissent sur le tableau, et inversement.'
            )}
          </p>
        )}
        {mergedRoots.map((entry) =>
          entry.kind === 'code' ? (
            <CodeRow key={entry.id} node={entry.node} depth={0} allCodes={codes} />
          ) : (
            <ClusterRow
              key={entry.id}
              node={entry.node}
              depth={0}
              codes={codes}
              fullCodeTree={fullCodeTree}
              claimedCodeIds={claimedCodeIds}
              searchQuery={normalizedQuery}
              scopeCodeIds={documentScope?.codeIds ?? null}
            />
          )
        )}
      </div>

      <InspectedCodings />
    </div>
  )
}

interface CodeRowProps {
  node: TreeNode
  depth: number
  allCodes: CodeNode[]
  /** Set when this row is rendered as a cluster's member rather than at the
   * plain root — lets a drop target elsewhere know which cluster to remove
   * it from, so a code has one home in the tree at a time. */
  sourceClusterId?: string
}

function CodeRow({ node, depth, allCodes, sourceClusterId }: CodeRowProps): JSX.Element {
  const t = useT()
  const renameCode = useProjectStore((s) => s.renameCode)
  const setCodeColor = useProjectStore((s) => s.setCodeColor)
  const setCodeDefinition = useProjectStore((s) => s.setCodeDefinition)
  const reparentCode = useProjectStore((s) => s.reparentCode)
  const deleteCode = useProjectStore((s) => s.deleteCode)
  const showOnBoard = useProjectStore((s) => s.showOnBoard)
  const mergeCodes = useProjectStore((s) => s.mergeCodes)
  const removeCodeFromCategory = useProjectStore((s) => s.removeCodeFromCategoryAndReflowBoard)
  const applyCodeToSelection = useProjectStore((s) => s.applyCodeToSelection)
  const withBatch = useProjectStore((s) => s.withBatch)
  const activeSpan = useWorkspaceUiStore((s) => s.activeSpan)
  const setInspectedCodeId = useWorkspaceUiStore((s) => s.setInspectedCodeId)

  const [isEditingName, setIsEditingName] = useState(false)
  const [isEditingDefinition, setIsEditingDefinition] = useState(false)
  const [definitionDraft, setDefinitionDraft] = useState(node.definition)
  const [isDragOver, setIsDragOver] = useState(false)
  // An inline confirm bar rather than window.confirm() — see BoardView's
  // confirmingDeleteBoard for why: a native dialog's Windows/Electron
  // focus-restoration quirk is the leading suspect for a reported "delete
  // a code, then every text field is unresponsive for a minute or so"
  // freeze.
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)
  // The row's action buttons exist only while the row is hovered (or its
  // "Merge into…" list has focus — moving onto the open list leaves the
  // row). They used to be rendered for every row and hidden with CSS: with
  // a "Merge into…" option per other code, 500 codes meant 250,000+
  // hidden <option> elements, and seconds to open the Workspace.
  const [isHovered, setIsHovered] = useState(false)
  const [isMergeListFocused, setIsMergeListFocused] = useState(false)

  function commitDefinition(): void {
    if (definitionDraft !== node.definition) setCodeDefinition(node.id, definitionDraft)
    setIsEditingDefinition(false)
  }

  function handleDrop(e: DragEvent): void {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
    if (e.dataTransfer.getData(DRAG_KIND_MIME) === 'cluster') return
    const draggedId = e.dataTransfer.getData('text/plain')
    if (!draggedId || draggedId === node.id) return
    withBatch(() => {
      reparentCode(draggedId, node.id)
      // Nesting a code under another code is a different tree slot than
      // "inside a cluster" — leave the cluster it came from, if any, so it
      // now shows only in the position just dropped onto.
      const draggedSourceClusterId = e.dataTransfer.getData(SOURCE_CLUSTER_MIME)
      if (draggedSourceClusterId) removeCodeFromCategory(draggedSourceClusterId, draggedId)
    })
  }

  const showActions = isHovered || isMergeListFocused

  return (
    <div>
      <div
        className={`group rounded px-1.5 py-1 text-sm hover:bg-slate-50 ${
          isDragOver ? 'bg-blue-50 ring-1 ring-blue-300' : ''
        }`}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <div
          className="flex items-center gap-1.5"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', node.id)
            e.dataTransfer.setData(DRAG_KIND_MIME, 'code')
            e.dataTransfer.setData(SOURCE_CLUSTER_MIME, sourceClusterId ?? '')
          }}
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragOver(true)
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
        >
          <input
            type="color"
            className="h-4 w-4 flex-shrink-0 cursor-pointer border-0 bg-transparent p-0"
            value={node.color}
            onChange={(e) => setCodeColor(node.id, e.target.value)}
            title={t('Change color', 'Changer la couleur')}
          />
          <span className="rounded bg-slate-100 px-1 text-[10px] uppercase text-slate-500">
            {node.kind}
          </span>

          <button
            className="flex-1 truncate text-left"
            onDoubleClick={() => setInspectedCodeId(node.id)}
            title={`${node.name} ${t('(double-click for usage info, ✎ to rename)', '(double-clic pour les informations d’usage, ✎ pour renommer)')}`}
          >
            {node.name}
          </button>
          {node.origin === 'llm' && <LlmBadge />}
          {isEditingName && (
            <RenameDialog
              title={t('Rename code', 'Renommer le code')}
              initialName={node.name}
              onSave={(name) => renameCode(node.id, name)}
              onClose={() => setIsEditingName(false)}
            />
          )}

          {showActions && (
            <div className="flex flex-shrink-0 gap-1">
              {activeSpan && (
                <button
                  className="rounded border border-slate-300 px-1 text-[10px] hover:bg-slate-100"
                  title={t('Apply to the active span', 'Appliquer au passage sélectionné')}
                  onClick={() =>
                    applyCodeToSelection(activeSpan.documentId, activeSpan.start, activeSpan.end, activeSpan.text, node.id)
                  }
                >
                  {t('Apply', 'Appliquer')}
                </button>
              )}
              <button
                className="rounded border border-slate-300 px-1 text-[10px] hover:bg-slate-100"
                title={t('Rename', 'Renommer')}
                onClick={() => setIsEditingName(true)}
              >
                ✎
              </button>
              <button
                className="rounded border border-slate-300 px-1 text-[10px] hover:bg-slate-100"
                title={t('Edit definition', 'Modifier la définition')}
                onClick={() => {
                  setDefinitionDraft(node.definition)
                  setIsEditingDefinition((v) => !v)
                }}
              >
                {t('Def', 'Déf.')}
              </button>
              {allCodes.length > 1 && (
                <select
                  className="rounded border border-slate-300 text-[10px]"
                  defaultValue=""
                  title={t('Merge into…', 'Fusionner avec…')}
                  onFocus={() => setIsMergeListFocused(true)}
                  onBlur={() => setIsMergeListFocused(false)}
                  onChange={(e) => {
                    if (e.target.value) mergeCodes(node.id, e.target.value)
                  }}
                >
                  <option value="" disabled>
                    {t('Merge into…', 'Fusionner avec…')}
                  </option>
                  {allCodes
                    .filter((c) => c.id !== node.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              )}
              {sourceClusterId && (
                <button
                  className="rounded border border-slate-300 px-1 text-[10px] hover:bg-slate-100"
                  title={t('Remove from this cluster', 'Retirer de ce cluster')}
                  onClick={() => removeCodeFromCategory(sourceClusterId, node.id)}
                >
                  {t('Unfile', 'Déclasser')}
                </button>
              )}
              <button
                className="rounded border border-slate-300 px-1 text-[10px] hover:bg-slate-100"
                title={t('Show this code on the main board', 'Afficher ce code sur le tableau principal')}
                onClick={() => showOnBoard('code', node.id)}
              >
                {t('Board', 'Tableau')}
              </button>
              <button
                className="rounded border border-red-200 px-1 text-[10px] text-red-600 hover:bg-red-50"
                onClick={() => setIsConfirmingDelete(true)}
              >
                {t('Delete', 'Supprimer')}
              </button>
            </div>
          )}
        </div>

        {isConfirmingDelete && (
          <div className="mt-1 flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-1.5 py-1 text-[10px]">
            <span className="flex-1 text-slate-700">
              {t(
                `Delete "${node.name}"? Codings using it will be removed.`,
                `Supprimer « ${node.name} » ? Les codages qui l’utilisent seront retirés.`
              )}
            </span>
            <button
              className="flex-shrink-0 rounded bg-red-600 px-1.5 py-0.5 font-medium text-white hover:bg-red-500"
              onClick={() => {
                deleteCode(node.id)
                setIsConfirmingDelete(false)
              }}
            >
              {t('Delete', 'Supprimer')}
            </button>
            <button
              className="flex-shrink-0 rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-100"
              onClick={() => setIsConfirmingDelete(false)}
            >
              {t('Cancel', 'Annuler')}
            </button>
          </div>
        )}

        {isEditingDefinition && (
          <textarea
            autoFocus
            className="mt-1 w-full rounded border border-slate-300 p-1 text-xs"
            rows={2}
            placeholder={t('Definition…', 'Définition…')}
            value={definitionDraft}
            onChange={(e) => setDefinitionDraft(e.target.value)}
            onBlur={commitDefinition}
          />
        )}
      </div>
      {node.children.map((child) => (
        <CodeRow key={child.id} node={child} depth={depth + 1} allCodes={allCodes} sourceClusterId={sourceClusterId} />
      ))}
    </div>
  )
}

interface ClusterRowProps {
  node: ClusterTreeNode
  depth: number
  codes: CodeNode[]
  fullCodeTree: TreeNode[]
  claimedCodeIds: Set<string>
  /** Pre-lowercased filter text from the panel's search box — empty means
   * no filter. This row itself is only rendered at all when it (or
   * something inside it) already matched (see filterClusterTree), so this
   * just narrows which of ITS OWN member codes show. */
  searchQuery: string
  /** With "This doc": the codes to show (used in the open document, or
   * nowhere yet) — null shows them all. */
  scopeCodeIds: Set<string> | null
}

/** A cluster, shown as just another row in the same tree as codes — this
 * is the same CategoryRecord the board draws as a cluster frame, so
 * dragging a code onto this row (addCodeToCategory) or nesting one cluster
 * onto another (reparentCategory) is exactly what dragging on the board
 * does, just from a list instead of a canvas. Same data either way, so the
 * two are never out of sync — there's nothing separate to keep in sync.
 * The row chrome itself (color swatch, name edit, drag/drop) is shared
 * with the notes tab's equivalent row via ClusterRowShell — this wrapper's
 * job is just computing which codes belong here. */
function ClusterRow({
  node,
  depth,
  codes,
  fullCodeTree,
  claimedCodeIds,
  searchQuery,
  scopeCodeIds
}: ClusterRowProps): JSX.Element {
  const t = useT()
  const addCodeToCategory = useProjectStore((s) => s.addCodeToCategoryAndReflowBoard)
  const removeCodeFromCategory = useProjectStore((s) => s.removeCodeFromCategoryAndReflowBoard)

  // If this cluster's own name is what matched the search, show
  // everything under it unfiltered (same "found the neighborhood" logic
  // filterClusterTree uses) — only narrow member codes/sub-clusters by the
  // query when this row is showing at all *because* something inside it
  // matched, not because it matched itself.
  const selfMatches = searchQuery !== '' && node.name.toLowerCase().includes(searchQuery)
  const effectiveChildQuery = selfMatches ? '' : searchQuery

  // Each member code renders here with its own natural subtree intact
  // (children pruned of anything claimed by a cluster elsewhere), so
  // nesting codes under codes keeps working the same way inside a cluster
  // as it does at the root. A search query additionally prunes down to
  // just the members (or their sub-codes) that actually match.
  const memberCodeNodes = useMemo(() => {
    const seen = new Set<string>()
    const out: TreeNode[] = []
    for (const id of node.codeIds) {
      if (seen.has(id)) continue
      seen.add(id)
      const found = findTreeNode(fullCodeTree, id)
      if (found) out.push({ ...found, children: pruneClaimed(found.children, claimedCodeIds) })
    }
    return filterTreeByQuery(scopeCodeIds ? filterTreeByIds(out, scopeCodeIds) : out, effectiveChildQuery)
  }, [node.codeIds, fullCodeTree, claimedCodeIds, effectiveChildQuery, scopeCodeIds])
  const otherMemberCount = node.noteIds.length + node.segmentIds.length

  return (
    <ClusterRowShell
      node={node}
      depth={depth}
      memberKind="code"
      isEmpty={memberCodeNodes.length === 0 && node.children.length === 0}
      emptyPlaceholder={t('Drag a code onto this row to file it here.', 'Glissez un code sur cette ligne pour l’y classer.')}
      otherMemberCount={otherMemberCount}
      otherMemberTooltip={t(
        'Notes/quotes filed here — manage in Analysis > Clusters',
        'Notes et extraits classés ici — à gérer dans Analyse > Clusters'
      )}
      onAddMember={addCodeToCategory}
      onRemoveMember={removeCodeFromCategory}
    >
      {node.children.map((child) => (
        <ClusterRow
          key={child.id}
          node={child}
          depth={depth + 1}
          codes={codes}
          fullCodeTree={fullCodeTree}
          claimedCodeIds={claimedCodeIds}
          searchQuery={effectiveChildQuery}
          scopeCodeIds={scopeCodeIds}
        />
      ))}
      {memberCodeNodes.map((code) => (
        <CodeRow key={code.id} node={code} depth={depth + 1} allCodes={codes} sourceClusterId={node.id} />
      ))}
    </ClusterRowShell>
  )
}

/** Shows the codings on the active span, if it happens to already have any
 * — reactively derived from live data (not a frozen snapshot), so applying
 * a new code or removing one updates this list immediately without
 * needing to re-click the passage. */
function InspectedCodings(): JSX.Element | null {
  const t = useT()
  const data = useProjectStore((s) => s.data)
  const removeCoding = useProjectStore((s) => s.removeCoding)
  const activeSpan = useWorkspaceUiStore((s) => s.activeSpan)

  const items = useMemo(() => {
    if (!data || !activeSpan) return []
    const segment = data.segments.find(
      (s) =>
        s.documentId === activeSpan.documentId && s.start === activeSpan.start && s.end === activeSpan.end
    )
    if (!segment) return []
    return data.codings
      .filter((c) => c.segmentId === segment.id)
      .map((coding) => ({ coding, code: data.codes.find((c) => c.id === coding.codeId) }))
  }, [data, activeSpan])

  if (items.length === 0) return null

  return (
    <div className="max-h-56 overflow-auto border-t border-slate-200 bg-slate-50 p-3">
      <h3 className="mb-1 text-xs font-semibold text-slate-600">{t('Already on this passage', 'Déjà sur ce passage')}</h3>
      <ul className="space-y-1">
        {items.map(({ coding, code }) => (
          <li key={coding.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 truncate">
              <span
                className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full"
                style={{ backgroundColor: code?.color ?? '#999' }}
              />
              {code?.name ?? t('(deleted code)', '(code supprimé)')}
              {coding.origin === 'llm' && <LlmBadge model={coding.model} />}
            </span>
            <button className="flex-shrink-0 text-red-500 hover:underline" onClick={() => removeCoding(coding.id)}>
              {t('Remove', 'Retirer')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default CodebookPanel
