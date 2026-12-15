import { useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import type { CategoryKind, CategoryRecord } from '@shared/types'
import RenameDialog from './RenameDialog'
import { plural, useLanguage, useT } from '../lib/i18n'

const PALETTE = ['#8b5cf6', '#3b82f6', '#22c55e', '#f97316', '#ef4444', '#14b8a6', '#eab308', '#ec4899']

function nextColor(count: number): string {
  return PALETTE[count % PALETTE.length]
}

/** The user-facing name for a CategoryRecord is "cluster" everywhere — this
 * is also literally what the board draws as a cluster frame (a
 * BoardCluster is just this record's spatial shape on a given board). Kept
 * as CategoryRecord/categoryOps.ts internally since renaming the type would
 * collide with BoardCluster, a genuinely different thing. This same
 * component is used both here (Analysis > Clusters) and as a Workspace
 * sidebar tab — one component, one data source, so a cluster created from
 * the board, this list, or the other copy of this list is the same record
 * everywhere, not three things that need to be kept in sync. */
function ClustersView(): JSX.Element {
  const data = useProjectStore((s) => s.data)
  const createCategory = useProjectStore((s) => s.createCategory)
  const t = useT()

  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<CategoryKind>('theme')

  const clusters = data?.categories ?? []

  function handleCreate(): void {
    const name = newName.trim()
    if (!name) return
    createCategory(name, newKind, nextColor(clusters.length))
    setNewName('')
  }

  const questions = clusters.filter((c) => c.kind === 'question')
  const themes = clusters.filter((c) => c.kind === 'theme')

  return (
    <div className="h-full overflow-auto p-4">
      <div className="mb-4 flex gap-2">
        <select
          className="rounded border border-slate-300 px-2 py-1 text-sm"
          value={newKind}
          onChange={(e) => setNewKind(e.target.value as CategoryKind)}
        >
          <option value="theme">{t('Theme', 'Thème')}</option>
          <option value="question">{t('Question', 'Question')}</option>
        </select>
        <input
          className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder={newKind === 'question' ? t('New analytic question…', 'Nouvelle question analytique…') : t('New theme…', 'Nouveau thème…')}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
        />
        <button
          className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700"
          onClick={handleCreate}
        >
          {t('Add', 'Ajouter')}
        </button>
      </div>

      {clusters.length === 0 && (
        <p className="text-sm text-slate-400">
          {t(
            'No clusters yet. A "question" cluster is Paillé & Mucchielli-style AQA: the cluster itself is the analytic question, and whatever you file under it (codes, notes, quotes) reads as an answer. Clusters created here also show up on the board, and vice versa — same data either way.',
            'Aucun cluster pour l’instant. Un cluster-question relève de l’AQA de Paillé et Mucchielli : le cluster est lui-même la question analytique, et ce que vous y rangez (codes, notes, extraits) se lit comme une réponse. Les clusters créés ici apparaissent aussi sur le tableau, et inversement — ce sont les mêmes données.'
          )}
        </p>
      )}

      {questions.length > 0 && (
        <div className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-slate-600">{t('Analytic questions (AQA)', 'Questions analytiques (AQA)')}</h2>
          <div className="space-y-3">
            {questions.map((cat) => (
              <ClusterCard key={cat.id} category={cat} />
            ))}
          </div>
        </div>
      )}

      {themes.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold text-slate-600">{t('Themes', 'Thèmes')}</h2>
          <div className="space-y-3">
            {themes.map((cat) => (
              <ClusterCard key={cat.id} category={cat} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ClusterCard({ category }: { category: CategoryRecord }): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const renameCategory = useProjectStore((s) => s.renameCategory)
  const setCategoryColor = useProjectStore((s) => s.setCategoryColor)
  const setCategoryDefinition = useProjectStore((s) => s.setCategoryDefinition)
  const deleteCategory = useProjectStore((s) => s.deleteCategory)
  const showOnBoard = useProjectStore((s) => s.showOnBoard)
  const openCategoryOnBoard = useProjectStore((s) => s.openCategoryOnBoard)
  // Same reasoning as the codebook/notes trees: adding/removing a member
  // here has no board-drag position to size the cluster's frame from, so
  // it also reflows the default board's cluster layout.
  const addCodeToCategory = useProjectStore((s) => s.addCodeToCategoryAndReflowBoard)
  const removeCodeFromCategory = useProjectStore((s) => s.removeCodeFromCategoryAndReflowBoard)
  const addNoteToCategory = useProjectStore((s) => s.addNoteToCategoryAndReflowBoard)
  const removeNoteFromCategory = useProjectStore((s) => s.removeNoteFromCategoryAndReflowBoard)
  const removeSegmentFromCategory = useProjectStore((s) => s.removeSegmentFromCategory)
  const t = useT()
  const language = useLanguage()

  const [isEditingName, setIsEditingName] = useState(false)
  const [definitionDraft, setDefinitionDraft] = useState(category.definition)
  const [isExpanded, setIsExpanded] = useState(category.kind === 'question')
  // An inline confirm bar rather than window.confirm() — see BoardView's
  // confirmingDeleteBoard for why: a native dialog's Windows/Electron
  // focus-restoration quirk is the leading suspect for a reported "delete
  // something, then every text field is unresponsive for a minute or so"
  // freeze.
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)

  if (!data) return null

  const memberCodes = category.codeIds
    .map((id) => data.codes.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
  const memberNotes = category.noteIds
    .map((id) => data.notes.find((n) => n.id === id))
    .filter((n): n is NonNullable<typeof n> => Boolean(n))
  const memberSegments = category.segmentIds
    .map((id) => data.segments.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))

  const availableCodes = data.codes.filter((c) => !category.codeIds.includes(c.id))
  const availableNotes = data.notes.filter((n) => !category.noteIds.includes(n.id))

  function commitDefinition(): void {
    if (definitionDraft !== category.definition) setCategoryDefinition(category.id, definitionDraft)
  }

  const itemCount = memberCodes.length + memberNotes.length + memberSegments.length

  return (
    <div className="rounded border border-slate-200 p-3">
      <div className="flex items-center gap-2">
        <input
          type="color"
          className="h-4 w-4 flex-shrink-0 cursor-pointer border-0 bg-transparent p-0"
          value={category.color}
          onChange={(e) => setCategoryColor(category.id, e.target.value)}
          title={t('Change color', 'Changer la couleur')}
        />
        <button
          className="flex-1 truncate text-left text-sm font-medium text-slate-800"
          onDoubleClick={() => setIsEditingName(true)}
          title={t(`${category.name} (double-click to rename)`, `${category.name} (double-cliquez pour renommer)`)}
        >
          {category.kind === 'question' ? t(`“${category.name}”`, `« ${category.name} »`) : category.name}
        </button>
        {isEditingName && (
          <RenameDialog
            title={t('Rename cluster', 'Renommer le cluster')}
            initialName={category.name}
            onSave={(name) => renameCategory(category.id, name)}
            onClose={() => setIsEditingName(false)}
          />
        )}
        <button
          className="flex-shrink-0 text-xs text-slate-500 hover:underline"
          title={t('Show this cluster on the main board', 'Afficher ce cluster sur le tableau principal')}
          onClick={() => showOnBoard('cluster', category.id)}
        >
          {t('Show on board', 'Afficher sur le tableau')}
        </button>
        <button
          className="flex-shrink-0 text-xs text-slate-500 hover:underline"
          title={t(
            'Open this cluster, its sub-clusters and their codes and notes on a board of their own',
            'Ouvrir ce cluster, ses sous-clusters, leurs codes et leurs notes sur un tableau à part'
          )}
          onClick={() => openCategoryOnBoard(category.id)}
        >
          {t('Open on a board', 'Ouvrir sur un tableau')}
        </button>
        <button
          className="flex-shrink-0 text-xs text-slate-400 hover:text-slate-600"
          onClick={() => setIsExpanded((v) => !v)}
        >
          {isExpanded ? t('Collapse', 'Replier') : plural(language, itemCount, t('item', 'élément'), t('items', 'éléments'))}
        </button>
        <button
          className="flex-shrink-0 text-xs text-red-500 hover:underline"
          onClick={() => setIsConfirmingDelete(true)}
        >
          {t('Delete', 'Supprimer')}
        </button>
      </div>

      {isConfirmingDelete && (
        <div className="mt-2 flex items-center gap-2 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs">
          <span className="flex-1 text-slate-700">
            {t(`Delete "${category.name}"?`, `Supprimer « ${category.name} » ?`)}
          </span>
          <button
            className="flex-shrink-0 rounded bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-500"
            onClick={() => {
              deleteCategory(category.id)
              setIsConfirmingDelete(false)
            }}
          >
            {t('Delete', 'Supprimer')}
          </button>
          <button
            className="flex-shrink-0 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
            onClick={() => setIsConfirmingDelete(false)}
          >
            {t('Cancel', 'Annuler')}
          </button>
        </div>
      )}

      {isExpanded && (
        <div className="mt-3 space-y-3 text-xs">
          <div>
            <span className="mb-1 block font-medium text-slate-500">
              {category.kind === 'question'
                ? t('Definition — what this question means', 'Définition — ce que signifie cette question')
                : t('Definition — what this theme means', 'Définition — ce que signifie ce thème')}
            </span>
            <textarea
              className="w-full rounded border border-slate-300 p-1.5"
              rows={2}
              placeholder={t(
                'What does this theme mean? Why is it distinct from a neighboring one?',
                'Que signifie ce thème ? En quoi se distingue-t-il d’un thème voisin ?'
              )}
              value={definitionDraft}
              onChange={(e) => setDefinitionDraft(e.target.value)}
              onBlur={commitDefinition}
            />
          </div>

          <div>
            <div className="mb-1 flex items-center gap-2">
              <span className="font-medium text-slate-500">{t('Codes/items', 'Codes/items')}</span>
              {availableCodes.length > 0 && (
                <select
                  className="rounded border border-slate-300 text-[11px]"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) addCodeToCategory(category.id, e.target.value)
                  }}
                >
                  <option value="">{t('+ Add code…', '+ Ajouter un code…')}</option>
                  {availableCodes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {memberCodes.length === 0 && <p className="text-slate-400">{t('None yet.', 'Rien pour l’instant.')}</p>}
            <ul className="space-y-1">
              {memberCodes.map((code) => (
                <li key={code.id} className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: code.color }} />
                    {code.name}
                  </span>
                  <button
                    className="text-red-500 hover:underline"
                    onClick={() => removeCodeFromCategory(category.id, code.id)}
                  >
                    {t('Remove', 'Retirer')}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="mb-1 flex items-center gap-2">
              <span className="font-medium text-slate-500">
                {category.kind === 'question' ? t('Answers (notes)', 'Réponses (notes)') : t('Notes', 'Notes')}
              </span>
              {availableNotes.length > 0 && (
                <select
                  className="rounded border border-slate-300 text-[11px]"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) addNoteToCategory(category.id, e.target.value)
                  }}
                >
                  <option value="">{t('+ Add note…', '+ Ajouter une note…')}</option>
                  {availableNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {(n.question || n.answer).slice(0, 40)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {memberNotes.length === 0 && <p className="text-slate-400">{t('None yet.', 'Rien pour l’instant.')}</p>}
            <ul className="space-y-1">
              {memberNotes.map((note) => (
                <li key={note.id} className="rounded bg-slate-50 p-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {note.question && <p className="font-medium text-slate-700">{t('Q:', 'Q :')} {note.question}</p>}
                      <p className="whitespace-pre-wrap text-slate-600">{note.answer}</p>
                    </div>
                    <button
                      className="flex-shrink-0 text-red-500 hover:underline"
                      onClick={() => removeNoteFromCategory(category.id, note.id)}
                    >
                      {t('Remove', 'Retirer')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {memberSegments.length > 0 && (
            <div>
              <span className="font-medium text-slate-500">{t('Quotes filed directly', 'Extraits rangés directement')}</span>
              <ul className="mt-1 space-y-1">
                {memberSegments.map((segment) => (
                  <li key={segment.id} className="flex items-center justify-between gap-2">
                    <span className="italic text-slate-600">&ldquo;{segment.text}&rdquo;</span>
                    <button
                      className="flex-shrink-0 text-red-500 hover:underline"
                      onClick={() => removeSegmentFromCategory(category.id, segment.id)}
                    >
                      {t('Remove', 'Retirer')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default ClustersView
