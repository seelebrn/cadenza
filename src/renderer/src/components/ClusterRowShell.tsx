import { useState } from 'react'
import { cachedIpaClusterRoles, type IpaClusterRole } from '../lib/ipaWorkshop'
import type { DragEvent, ReactNode } from 'react'
import { useProjectStore } from '../store/projectStore'
import { DRAG_KIND_MIME, SOURCE_CLUSTER_MIME } from '../lib/clusterTree'
import type { ClusterTreeNode } from '../lib/clusterTree'
import RenameDialog from './RenameDialog'
import { useT } from '../lib/i18n'

const IPA_ROLE_STYLE: Record<IpaClusterRole['role'], string> = {
  pet: 'bg-violet-100 text-violet-700',
  subtheme: 'bg-violet-50 text-violet-500',
  get: 'bg-emerald-100 text-emerald-700',
  folder: 'bg-slate-100 text-slate-500'
}

interface ClusterRowShellProps {
  node: ClusterTreeNode
  depth: number
  /** Which drag-payload kind this row accepts as a new member, besides
   * another cluster (which every row accepts, to nest one cluster inside
   * another) — 'code' for the codebook tab's rows, 'note' for the notes
   * tab's. Also gates handleDrop so the wrong kind can't be filed here even
   * if it briefly ends up draggable over this row. */
  memberKind: 'code' | 'note'
  /** True when there's nothing to show below the header (no sub-clusters,
   * no matching members) — swaps in the "drag X onto this row" hint. */
  isEmpty: boolean
  emptyPlaceholder: string
  /** Count of this cluster's OTHER member kinds (e.g. a codebook row shows
   * notes+quotes filed here, since its own codes are already shown as
   * rows) — not itself computed here since which kinds count as "other"
   * depends on which tab this is. */
  otherMemberCount: number
  otherMemberTooltip: string
  onAddMember: (categoryId: string, memberId: string) => void
  onRemoveMember: (categoryId: string, memberId: string) => void
  /** The recursive child-cluster rows and this cluster's own member rows —
   * left to the caller since a codebook row's members are a hierarchical,
   * search-filtered code subtree and a notes row's are a flat,
   * document/category-filtered note list: different enough in shape that
   * computing them isn't something this shared shell should own. */
  children?: ReactNode
}

/** The row chrome shared by the codebook tab's ClusterRow and the notes
 * tab's NoteClusterRow: this is the same CategoryRecord the board draws as
 * a cluster frame, so dragging a member onto this row or nesting one
 * cluster onto another here is exactly what dragging on the board does,
 * just from a list instead of a canvas. Same data either way — there's
 * nothing separate to keep in sync. Everything about *which* members a
 * cluster has and how they're rendered stays with the two thin wrappers;
 * this shell only owns the header (color swatch, name edit, kind badge,
 * other-member-count badge, delete) and the drag/drop plumbing common to
 * both. */
function ClusterRowShell({
  node,
  depth,
  memberKind,
  isEmpty,
  emptyPlaceholder,
  otherMemberCount,
  otherMemberTooltip,
  onAddMember,
  onRemoveMember,
  children
}: ClusterRowShellProps): JSX.Element {
  const t = useT()
  // In an IPA project, what this cluster is: a participant's personal theme,
  // one of its sub-themes, a group theme, or a participant's folder.
  const ipaRole = useProjectStore((s) => (s.data ? cachedIpaClusterRoles(s.data).get(node.id) : undefined))
  const ipaRoleLabel = !ipaRole
    ? ''
    : ipaRole.role === 'pet'
      ? `${t('PET', 'TEP')} · ${ipaRole.participant}`
      : ipaRole.role === 'subtheme'
        ? t('sub-theme', 'sous-thème')
        : ipaRole.role === 'get'
          ? `${t('GET', 'TEG')} · ${ipaRole.contributors}/${ipaRole.participants}`
          : t('folder', 'dossier')
  const ipaRoleTitle = !ipaRole
    ? undefined
    : ipaRole.role === 'pet'
      ? t(`Personal experiential theme of ${ipaRole.participant}`, `Thème expérientiel personnel de ${ipaRole.participant}`)
      : ipaRole.role === 'subtheme'
        ? t(`Sub-theme of a personal theme of ${ipaRole.participant}`, `Sous-thème d'un thème personnel de ${ipaRole.participant}`)
        : ipaRole.role === 'get'
          ? t(
              `Group experiential theme: ${ipaRole.contributors} of ${ipaRole.participants} participants`,
              `Thème expérientiel de groupe : ${ipaRole.contributors} participants sur ${ipaRole.participants}`
            )
          : t(`Folder of ${ipaRole.participant}'s personal themes`, `Dossier des thèmes personnels de ${ipaRole.participant}`)
  const renameCategory = useProjectStore((s) => s.renameCategory)
  const setCategoryColor = useProjectStore((s) => s.setCategoryColor)
  const setCategoryDefinition = useProjectStore((s) => s.setCategoryDefinition)
  const deleteCategory = useProjectStore((s) => s.deleteCategory)
  const showOnBoard = useProjectStore((s) => s.showOnBoard)
  const openCategoryOnBoard = useProjectStore((s) => s.openCategoryOnBoard)
  // Nesting one cluster onto another from either tree has no board-drag
  // position to derive a placement from, so it also reflows the default
  // board's cluster layout — same reasoning as the member add/remove
  // actions each wrapper passes in as onAddMember/onRemoveMember.
  const reparentCategory = useProjectStore((s) => s.reparentCategoryAndReflowBoard)
  const withBatch = useProjectStore((s) => s.withBatch)

  const [isEditingName, setIsEditingName] = useState(false)
  const [isEditingDefinition, setIsEditingDefinition] = useState(false)
  const [definitionDraft, setDefinitionDraft] = useState(node.definition)
  const [isDragOver, setIsDragOver] = useState(false)
  // An inline confirm bar rather than window.confirm() — see BoardView's
  // confirmingDeleteBoard for why: a native dialog's Windows/Electron
  // focus-restoration quirk is the leading suspect for a reported "delete
  // something, then every text field is unresponsive for a minute or so"
  // freeze.
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)

  // Same "what this actually means, why it's distinct" write-up a code's
  // own Def toggle already gives it — several of the methods this app
  // targets (Reflexive TA's theme definitions, IPA's superordinate-theme
  // write-ups) treat this as a required deliverable for a theme, not a
  // nice-to-have.
  function commitDefinition(): void {
    if (definitionDraft !== node.definition) setCategoryDefinition(node.id, definitionDraft)
    setIsEditingDefinition(false)
  }

  function handleDrop(e: DragEvent): void {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
    const kind = e.dataTransfer.getData(DRAG_KIND_MIME)
    const draggedId = e.dataTransfer.getData('text/plain')
    if (!draggedId) return
    if (kind === 'cluster') {
      if (draggedId !== node.id) reparentCategory(draggedId, node.id)
      return
    }
    if (kind !== memberKind) return
    withBatch(() => {
      onAddMember(node.id, draggedId)
      const sourceClusterId = e.dataTransfer.getData(SOURCE_CLUSTER_MIME)
      if (sourceClusterId && sourceClusterId !== node.id) {
        onRemoveMember(sourceClusterId, draggedId)
      }
    })
  }

  return (
    <div>
      <div
        className={`group rounded px-1.5 py-1 text-sm hover:bg-slate-50 ${
          isDragOver ? 'bg-blue-50 ring-1 ring-blue-300' : ''
        }`}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
      >
        <div
          className="flex items-center gap-1.5"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', node.id)
            e.dataTransfer.setData(DRAG_KIND_MIME, 'cluster')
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
            onChange={(e) => setCategoryColor(node.id, e.target.value)}
            title={t('Change color', 'Changer la couleur')}
          />
          {ipaRole ? (
            <span
              className={`flex-shrink-0 rounded px-1 text-[10px] font-semibold uppercase ${IPA_ROLE_STYLE[ipaRole.role]}`}
              title={ipaRoleTitle}
            >
              {ipaRoleLabel}
            </span>
          ) : (
            <span className="rounded bg-slate-100 px-1 text-[10px] uppercase text-slate-500">
              {node.kind === 'question' ? '❓' : 'cluster'}
            </span>
          )}

          <button
            className="flex-1 truncate text-left font-medium"
            onDoubleClick={() => setIsEditingName(true)}
            title={`${node.name} ${t('(double-click to rename)', '(double-clic pour renommer)')}`}
          >
            {node.name}
          </button>
          {isEditingName && (
            <RenameDialog
              title={t('Rename cluster', 'Renommer le cluster')}
              initialName={node.name}
              onSave={(name) => renameCategory(node.id, name)}
              onClose={() => setIsEditingName(false)}
            />
          )}

          {otherMemberCount > 0 && (
            <span className="flex-shrink-0 text-[10px] text-slate-400" title={otherMemberTooltip}>
              +{otherMemberCount}
            </span>
          )}

          <div className="hidden flex-shrink-0 gap-1 group-hover:flex">
            <button
              className="rounded border border-slate-300 px-1 text-[10px] hover:bg-slate-100"
              title={t('Show this cluster on the main board', 'Afficher ce cluster sur le tableau principal')}
              onClick={() => showOnBoard('cluster', node.id)}
            >
              {t('Show', 'Afficher')}
            </button>
            <button
              className="rounded border border-slate-300 px-1 text-[10px] hover:bg-slate-100"
              title={t(
                'Open this cluster, its sub-clusters and their codes and notes on a board of their own',
                'Ouvrir ce cluster, ses sous-clusters, leurs codes et leurs notes sur un tableau à part'
              )}
              onClick={() => openCategoryOnBoard(node.id)}
            >
              {t('Open', 'Ouvrir')}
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
            <button
              className="rounded border border-red-200 px-1 text-[10px] text-red-600 hover:bg-red-50"
              onClick={() => setIsConfirmingDelete(true)}
            >
              {t('Delete', 'Supprimer')}
            </button>
          </div>
        </div>

        {isConfirmingDelete && (
          <div className="mt-1 flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-1.5 py-1 text-[10px]">
            <span className="flex-1 text-slate-700">
              {t(`Delete "${node.name}"?`, `Supprimer « ${node.name} » ?`)}
            </span>
            <button
              className="flex-shrink-0 rounded bg-red-600 px-1.5 py-0.5 font-medium text-white hover:bg-red-500"
              onClick={() => {
                deleteCategory(node.id)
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
            placeholder={t(
              "Definition — what this theme means, why it's distinct…",
              'Définition — ce que ce thème signifie, ce qui le distingue…'
            )}
            value={definitionDraft}
            onChange={(e) => setDefinitionDraft(e.target.value)}
            onBlur={commitDefinition}
          />
        )}
        {!isEditingDefinition && node.definition && (
          <p className="mt-0.5 pl-5 line-clamp-2 text-[11px] italic text-slate-400">{node.definition}</p>
        )}

        {isEmpty && <p className="mt-0.5 pl-5 text-[11px] text-slate-400">{emptyPlaceholder}</p>}
      </div>
      {children}
    </div>
  )
}

export default ClusterRowShell
