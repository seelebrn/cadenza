import { useEffect, useMemo, useState } from 'react'
import { useFeatures, useMethod } from '../lib/methods'
import { statementCategory } from '@shared/ipaStatements'
import type { DragEvent } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { buildClusterTree, DRAG_KIND_MIME, SOURCE_CLUSTER_MIME } from '../lib/clusterTree'
import type { ClusterTreeNode } from '../lib/clusterTree'
import { clusterNameMatches, filterNoteClusterTree, normalizeForFilter, noteMatchesQuery } from '../lib/noteFilter'
import { describeNoteAttachment } from '@shared/notesOps'
import type { CategoryKind, NoteCategoryDef, NoteRecord } from '@shared/types'
import ClusterRowShell from './ClusterRowShell'
import RenameDialog from './RenameDialog'
import { matchingQuestion } from '../lib/aqaCanevas'
import { dateLocale, useLanguage, useT } from '../lib/i18n'
import { shortCaseNames } from '../lib/reportBuilders'

const PALETTE = ['#3b82f6', '#f97316', '#8b5cf6', '#22c55e', '#ef4444', '#14b8a6', '#eab308', '#ec4899']
const CLUSTER_PALETTE = ['#8b5cf6', '#3b82f6', '#22c55e', '#f97316', '#ef4444', '#14b8a6', '#eab308', '#ec4899']

function nextColor(count: number): string {
  return PALETTE[count % PALETTE.length]
}

function nextClusterColor(count: number): string {
  return CLUSTER_PALETTE[count % CLUSTER_PALETTE.length]
}

type MergedRootNode =
  | { kind: 'note'; id: string; createdAt: string; note: NoteRecord }
  | { kind: 'cluster'; id: string; createdAt: string; node: ClusterTreeNode }

function parseTags(raw: string): string[] {
  return raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
}

function NotesPanel(): JSX.Element {
  const t = useT()
  const data = useProjectStore((s) => s.data)
  const addNote = useProjectStore((s) => s.addNote)
  const addNoteToSelection = useProjectStore((s) => s.addNoteToSelection)
  const createCategory = useProjectStore((s) => s.createCategory)
  // Nesting/un-nesting from this tree has no board-drag position to derive
  // a placement from (unlike doing it on the board itself), so it also
  // resets the default board's cluster layout to recompute fresh.
  const reparentCategory = useProjectStore((s) => s.reparentCategoryAndReflowBoard)
  const removeNoteFromCategory = useProjectStore((s) => s.removeNoteFromCategoryAndReflowBoard)
  const fileNoteUnder = useProjectStore((s) => s.addNoteToCategoryAndReflowBoard)
  const withBatch = useProjectStore((s) => s.withBatch)

  const activeSpan = useWorkspaceUiStore((s) => s.activeSpan)
  const clearUi = useWorkspaceUiStore((s) => s.clear)
  const selectedDocumentId = useWorkspaceUiStore((s) => s.selectedDocumentId)

  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [tags, setTags] = useState('')
  const [noteCategoryId, setNoteCategoryId] = useState<string | null>(null)
  const [manualTarget, setManualTarget] = useState<'document' | 'project'>('document')
  const [filterChoice, setFilterMode] = useState<'document' | 'all'>('document')
  // "This doc" with no interview open would show nothing at all — right
  // after opening a project, every note seemed to be missing. Until one is
  // open, every note shows.
  const filterMode: 'document' | 'all' = selectedDocumentId ? filterChoice : 'all'
  const [categoryFilter, setCategoryFilter] = useState<string | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const normalizedQuery = normalizeForFilter(searchQuery.trim())
  const [newClusterName, setNewClusterName] = useState('')
  // Same theme/question choice Analysis > Clusters and the board's own
  // "+ New cluster" already offer — this form used to hardcode 'theme',
  // making it impossible to create an AQA-style question-cluster from here.
  // 'folder': a participant's folder (IPA), tied to the interview chosen.
  const [newClusterKind, setNewClusterKind] = useState<CategoryKind | 'folder'>('theme')
  const [folderDocumentId, setFolderDocumentId] = useState('')
  const features = useFeatures()
  const createFolder = useProjectStore((s) => s.createFolder)
  const shortNames = useMemo(() => shortCaseNames(data?.documents ?? []), [data?.documents])
  const [isRootDragOver, setIsRootDragOver] = useState(false)
  // At most one form is open under the toolbar; all folded by default so
  // the notes list gets the room. The note form opens by itself when a new
  // passage is highlighted in the reader — noting a passage is the main way
  // notes are written — and folds again once the note is added.
  const [openForm, setOpenForm] = useState<'note' | 'cluster' | 'categories' | null>(null)
  const toggleForm = (form: 'note' | 'cluster' | 'categories'): void => setOpenForm((f) => (f === form ? null : form))
  const activeSpanKey = activeSpan ? `${activeSpan.documentId}:${activeSpan.start}:${activeSpan.end}` : null
  useEffect(() => {
    if (activeSpanKey) setOpenForm('note')
  }, [activeSpanKey])

  const categories = data?.noteCategories ?? []
  const clusters = useMemo(() => data?.categories ?? [], [data])
  const clusterTree = useMemo(() => buildClusterTree(clusters), [clusters])
  const claimedNoteIds = useMemo(() => new Set(clusters.flatMap((c) => c.noteIds)), [clusters])

  useEffect(() => {
    if (!selectedDocumentId && manualTarget === 'document') setManualTarget('project')
  }, [selectedDocumentId, manualTarget])

  function handleAdd(): void {
    const trimmedAnswer = answer.trim()
    if (!trimmedAnswer) return
    const tagList = parseTags(tags)
    const q = question.trim() || null
    // A question worded as one of the canevas's files the note under it at once.
    const target = data ? matchingQuestion(data, q) : null

    withBatch(() => {
      let noteId: string | null
      if (activeSpan) {
        noteId = addNoteToSelection(
          activeSpan.documentId,
          activeSpan.start,
          activeSpan.end,
          activeSpan.text,
          q,
          trimmedAnswer,
          tagList,
          noteCategoryId
        )
      } else if (manualTarget === 'document' && selectedDocumentId) {
        noteId = addNote({ kind: 'document', documentId: selectedDocumentId }, q, trimmedAnswer, tagList, noteCategoryId)
      } else {
        noteId = addNote({ kind: 'project' }, q, trimmedAnswer, tagList, noteCategoryId)
      }
      if (noteId && target) fileNoteUnder(target.id, noteId)
    })

    setQuestion('')
    setAnswer('')
    setTags('')
    setOpenForm(null)
    // noteCategoryId deliberately persists — taking several notes of the
    // same category in a row is a common pattern, so don't reset it.
  }

  const visibleNotes = useMemo(() => {
    if (!data) return []
    let list = data.notes
    if (filterMode === 'document') {
      list = selectedDocumentId
        ? list.filter((n) => {
            const attachedTo = n.attachedTo
            if (attachedTo.kind === 'document') return attachedTo.documentId === selectedDocumentId
            if (attachedTo.kind === 'segment') {
              const segment = data.segments.find((s) => s.id === attachedTo.segmentId)
              return segment?.documentId === selectedDocumentId
            }
            return false
          })
        : []
    }
    if (categoryFilter !== 'all') {
      list = list.filter((n) => n.noteCategoryId === categoryFilter)
    }
    return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }, [data, filterMode, selectedDocumentId, categoryFilter])

  // The filter box narrows further: notes whose text or tags match, and
  // clusters whose name matches or that hold a matching note.
  const matchingNotes = useMemo(
    () => (normalizedQuery ? visibleNotes.filter((n) => noteMatchesQuery(n, normalizedQuery)) : visibleNotes),
    [visibleNotes, normalizedQuery]
  )
  const filteredClusterTree = useMemo(
    () => filterNoteClusterTree(clusterTree, new Set(matchingNotes.map((n) => n.id)), normalizedQuery),
    [clusterTree, matchingNotes, normalizedQuery]
  )

  // One combined tree, same idea as the codebook tab: clusters and
  // unclustered notes (that also pass the current filters) as siblings, in
  // creation order — a cluster is just another row here, not a separate
  // section, and a note filed under one renders as that cluster's child
  // instead of also appearing at the root.
  // In IPA, the exploratory notes left unfiled run to dozens per interview:
  // at the root they pushed the folders, PETs and GETs out of sight. They
  // are gathered in one folded group below the tree instead (a search still
  // shows them in place).
  const method = useMethod()
  const [exploratoryOpen, setExploratoryOpen] = useState(false)
  const statementTypeId = useMemo(() => (data ? statementCategory(data)?.id : undefined), [data])
  const groupExploratory = method === 'ipa' && !normalizedQuery
  const looseExploratory = useMemo(
    () =>
      groupExploratory
        ? matchingNotes.filter((n) => !claimedNoteIds.has(n.id) && (!statementTypeId || n.noteCategoryId !== statementTypeId))
        : [],
    [groupExploratory, matchingNotes, claimedNoteIds, statementTypeId]
  )

  const mergedRoots = useMemo<MergedRootNode[]>(() => {
    const grouped = new Set(looseExploratory.map((n) => n.id))
    const rootNotes = matchingNotes.filter((n) => !claimedNoteIds.has(n.id) && !grouped.has(n.id))
    const entries: MergedRootNode[] = [
      ...rootNotes.map((n) => ({ kind: 'note' as const, id: n.id, createdAt: n.createdAt, note: n })),
      ...filteredClusterTree.map((n) => ({ kind: 'cluster' as const, id: n.id, createdAt: n.createdAt, node: n }))
    ]
    return entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }, [matchingNotes, claimedNoteIds, filteredClusterTree, looseExploratory])

  function handleCreateCluster(): void {
    const name = newClusterName.trim()
    if (newClusterKind === 'folder') {
      const documentId = folderDocumentId || selectedDocumentId || data?.documents[0]?.id
      if (!documentId) return
      createFolder(documentId, name || shortNames.get(documentId) || '', '#64748b')
      setNewClusterName('')
      setOpenForm(null)
      return
    }
    if (!name) return
    createCategory(name, newClusterKind, nextClusterColor(clusters.length))
    setNewClusterName('')
    setOpenForm(null)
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
    // Notes have no hierarchy of their own (unlike codes) — dropping one
    // back at the root only ever means "take it out of the cluster it was
    // shown under."
    const sourceClusterId = e.dataTransfer.getData(SOURCE_CLUSTER_MIME)
    if (sourceClusterId) removeNoteFromCategory(sourceClusterId, draggedId)
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center gap-1.5 border-b border-slate-200 px-2 py-1.5 text-xs text-slate-600">
        <button
          className={`rounded border px-2 py-0.5 ${
            openForm === 'note' ? 'border-slate-700 bg-slate-700 text-white' : activeSpan
              ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
              : 'border-slate-300 hover:bg-slate-100'
          }`}
          title={
            activeSpan
              ? t('Write a note on the highlighted passage', 'Écrire une note sur le passage surligné')
              : t('Write a note on this document or the project', 'Écrire une note sur ce document ou sur le projet')
          }
          onClick={() => toggleForm('note')}
        >
          {t('+ Note', '+ Note')}
        </button>
        <button
          className={`rounded border px-2 py-0.5 ${
            openForm === 'cluster' ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 hover:bg-slate-100'
          }`}
          onClick={() => toggleForm('cluster')}
        >
          {t('+ Cluster', '+ Cluster')}
        </button>
        <span className="flex-1" />
        <button
          className={`rounded border px-2 py-0.5 ${
            openForm === 'categories' ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 hover:bg-slate-100'
          }`}
          onClick={() => toggleForm('categories')}
        >
          {t('Categories', 'Types')} ({categories.length}) {openForm === 'categories' ? '▾' : '▸'}
        </button>
      </div>

      {openForm === 'categories' && <NoteCategoryManager />}

      {openForm === 'cluster' && (
        <div className="flex gap-1.5 border-b border-slate-200 p-2">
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
          {newClusterKind === 'folder' && (
            <select
              className="max-w-[8rem] rounded border border-slate-300 text-xs"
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
            className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder={
              newClusterKind === 'question'
                ? t('New analytic question…', 'Nouvelle question analytique…')
                : newClusterKind === 'folder'
                  ? t("Name (optional: the participant's)", 'Nom (facultatif : celui du participant)')
                  : t('New cluster…', 'Nouveau cluster…')
            }
            value={newClusterName}
            onChange={(e) => setNewClusterName(e.target.value)}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateCluster()
              if (e.key === 'Escape') setOpenForm(null)
            }}
          />
          <button
            className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-700"
            onClick={handleCreateCluster}
          >
            {t('Add cluster', 'Ajouter le cluster')}
          </button>
        </div>
      )}

      {openForm === 'note' && (
        <div className="space-y-1.5 border-b border-slate-200 p-3">
          {activeSpan && (
            <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
              <p className="font-medium">{t('On the highlighted text:', 'Sur le texte surligné :')}</p>
              <p className="line-clamp-3 italic">&ldquo;{activeSpan.text}&rdquo;</p>
              <button className="mt-0.5 text-amber-700 underline" onClick={clearUi}>
                {t('Clear selection', 'Effacer la sélection')}
              </button>
            </div>
          )}
          {!activeSpan && (
            <div className="flex gap-3 text-xs text-slate-500">
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  checked={manualTarget === 'document'}
                  disabled={!selectedDocumentId}
                  onChange={() => setManualTarget('document')}
                />
                {t('This document', 'Ce document')}
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  checked={manualTarget === 'project'}
                  onChange={() => setManualTarget('project')}
                />
                {t('Project', 'Projet')}
              </label>
            </div>
          )}
          {/* The analytic question: AQA's, not other methods'. */}
          {features.questions && (
            <>
              <input
                className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                placeholder={t('Analytic question (optional — AQA-style)', 'Question analytique (facultative — façon AQA)')}
                list="canevas-questions"
                title={t("Pick one of your canevas's questions (AQA), or type a new one", 'Choisissez une des questions de votre canevas (AQA), ou tapez-en une nouvelle')}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <datalist id="canevas-questions">
                {clusters
                  .filter((c) => c.kind === 'question')
                  .map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
              </datalist>
              {question.trim() && data && clusters.some((c) => c.kind === 'question') && (
                <p className="text-[11px] text-slate-500">
                  {matchingQuestion(data, question)
                    ? t('→ Filed under this question of the canevas.', '→ Classée sous cette question du canevas.')
                    : t(
                        'Not a question of the canevas: it will wait in Analysis › AQA › Answers to file.',
                        'Pas une question du canevas : elle attendra dans Analyse › AQA › Réponses à ranger.'
                      )}
                </p>
              )}
            </>
          )}
          <textarea
            className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
            rows={3}
            placeholder={t('Answer / memo…', 'Réponse / mémo…')}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
          />
          <div className="flex gap-2">
            <select
              className="min-w-0 flex-shrink rounded border border-slate-300 px-1 py-1 text-xs"
              value={noteCategoryId ?? ''}
              onChange={(e) => setNoteCategoryId(e.target.value || null)}
            >
              <option value="">{t('No category', 'Sans type')}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <input
              className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
              placeholder={t('tags, comma, separated', 'étiquettes, séparées, par des virgules')}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <button
              className="flex-1 rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
              onClick={handleAdd}
            >
              {t('Add note', 'Ajouter la note')}
            </button>
            <button
              className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100"
              onClick={() => setOpenForm(null)}
            >
              {t('Cancel', 'Annuler')}
            </button>
          </div>
        </div>
      )}

      {/* Filtering lives on one row: the text filter, which notes (this
          document's or all), and the note category. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-2 py-1.5 text-xs text-slate-500">
        <input
          className="min-w-[6rem] flex-1 rounded border border-slate-300 px-2 py-0.5 text-xs"
          placeholder={t('Filter notes/clusters…', 'Filtrer notes et clusters…')}
          title={t(
            "Matches a note's question, text and tags, and cluster names — accents and case ignored",
            'Cherche dans la question, le texte et les étiquettes des notes, et le nom des clusters — sans tenir compte des accents ni de la casse'
          )}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setSearchQuery('')}
        />
        <span className="flex overflow-hidden rounded border border-slate-300">
          <button
            className={`px-1.5 py-0.5 ${filterMode === 'document' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'} disabled:opacity-40`}
            disabled={!selectedDocumentId}
            title={t('Notes on the open document and its passages', 'Notes sur le document ouvert et ses passages')}
            onClick={() => setFilterMode('document')}
          >
            {t('This doc', 'Ce doc')}
          </button>
          <button
            className={`px-1.5 py-0.5 ${filterMode === 'all' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'}`}
            title={t('Every note in the project', 'Toutes les notes du projet')}
            onClick={() => setFilterMode('all')}
          >
            {t('All', 'Tous')}
          </button>
        </span>
        {categories.length > 0 && (
          <select
            className="w-[5.5rem] rounded border border-slate-300 px-1 py-0.5 text-[11px]"
            title={t('Note category', 'Type de note')}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">{t('All categories', 'Tous les types')}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        )}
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
        {mergedRoots.length === 0 && looseExploratory.length === 0 && (
          <p className="p-3 text-center text-sm text-slate-400">
            {normalizedQuery
              ? t('Nothing matches that filter.', 'Rien ne correspond à ce filtre.')
              : t('No notes or clusters yet.', 'Aucune note ni aucun cluster pour l’instant.')}
          </p>
        )}
        {(mergedRoots.length > 0 || looseExploratory.length > 0) && !normalizedQuery && (
          <p className="mb-1 px-1 text-[10px] text-slate-400">
            {t(
              'Drag a note onto a cluster to file it there, or drop here to move it back out.',
              'Glissez une note sur un cluster pour l’y classer, ou déposez-la ici pour l’en sortir.'
            )}
          </p>
        )}
        {mergedRoots.map((entry) =>
          entry.kind === 'note' ? (
            <NoteCard key={entry.id} note={entry.note} />
          ) : (
            <NoteClusterRow
              key={entry.id}
              node={entry.node}
              depth={0}
              visibleNotes={visibleNotes}
              matchingNotes={matchingNotes}
              query={normalizedQuery}
            />
          )
        )}
        {looseExploratory.length > 0 && (
          <div className="mt-2 border-t border-slate-200 pt-1">
            <button
              className="flex w-full items-center gap-1 rounded px-1 py-1 text-left text-xs font-medium text-slate-600 hover:bg-slate-100"
              aria-expanded={exploratoryOpen}
              title={t(
                'Exploratory notes not yet drawn into a statement or filed under a cluster',
                'Notes exploratoires pas encore reprises dans un énoncé ni classées sous un cluster'
              )}
              onClick={() => setExploratoryOpen((o) => !o)}
            >
              <span className="w-3 text-slate-400">{exploratoryOpen ? '▾' : '▸'}</span>
              {t('Exploratory notes', 'Notes exploratoires')} ({looseExploratory.length})
            </button>
            {exploratoryOpen && looseExploratory.map((n) => <NoteCard key={n.id} note={n} />)}
          </div>
        )}
      </div>
    </div>
  )
}

function NoteCategoryManager(): JSX.Element {
  const t = useT()
  const data = useProjectStore((s) => s.data)
  const addNoteCategory = useProjectStore((s) => s.addNoteCategory)

  const [newName, setNewName] = useState('')

  const categories = data?.noteCategories ?? []

  function handleAdd(): void {
    const name = newName.trim()
    if (!name) return
    addNoteCategory(name, nextColor(categories.length))
    setNewName('')
  }

  return (
    <div className="space-y-1 border-b border-slate-200 px-3 py-2 text-xs">
      {categories.length === 0 && <p className="text-slate-400">{t('No categories yet.', 'Aucun type pour l’instant.')}</p>}
      {categories.map((cat) => (
        <NoteCategoryRow key={cat.id} category={cat} />
      ))}
      <div className="flex gap-1 pt-1">
        <input
          className="flex-1 rounded border border-slate-300 px-1.5 py-1"
          placeholder={t('New category (e.g. Note Descriptive)…', 'Nouveau type (p. ex. Note descriptive)…')}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
        />
        <button className="rounded bg-slate-900 px-2 text-white" onClick={handleAdd}>
          {t('Add', 'Ajouter')}
        </button>
      </div>
    </div>
  )
}

function NoteCategoryRow({ category }: { category: NoteCategoryDef }): JSX.Element {
  const t = useT()
  const renameNoteCategory = useProjectStore((s) => s.renameNoteCategory)
  const setNoteCategoryColor = useProjectStore((s) => s.setNoteCategoryColor)
  const deleteNoteCategory = useProjectStore((s) => s.deleteNoteCategory)

  const [isEditing, setIsEditing] = useState(false)
  // An inline confirm bar rather than window.confirm() — see BoardView's
  // confirmingDeleteBoard for why: a native dialog's Windows/Electron
  // focus-restoration quirk is the leading suspect for a reported "delete
  // something, then every text field is unresponsive for a minute or so"
  // freeze.
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          className="h-3.5 w-3.5 flex-shrink-0 cursor-pointer border-0 bg-transparent p-0"
          value={category.color}
          onChange={(e) => setNoteCategoryColor(category.id, e.target.value)}
          title={t('Change color', 'Changer la couleur')}
        />
        <button
          className="flex-1 truncate text-left"
          onDoubleClick={() => setIsEditing(true)}
          title={`${category.name} ${t('(double-click to rename)', '(double-clic pour renommer)')}`}
        >
          {category.name}
        </button>
        {isEditing && (
          <RenameDialog
            title={t('Rename note category', 'Renommer le type de note')}
            initialName={category.name}
            onSave={(name) => renameNoteCategory(category.id, name)}
            onClose={() => setIsEditing(false)}
          />
        )}
        <button
          className="flex-shrink-0 text-red-500 hover:underline"
          title={t('Delete category', 'Supprimer le type')}
          onClick={() => setIsConfirmingDelete(true)}
        >
          ×
        </button>
      </div>

      {isConfirmingDelete && (
        <div className="mt-1 flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-1.5 py-1">
          <span className="flex-1 text-slate-700">
            {t(
              `Delete "${category.name}"? Notes using it become uncategorized.`,
              `Supprimer « ${category.name} » ? Les notes de ce type n’en auront plus.`
            )}
          </span>
          <button
            className="flex-shrink-0 rounded bg-red-600 px-1.5 py-0.5 font-medium text-white hover:bg-red-500"
            onClick={() => {
              deleteNoteCategory(category.id)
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
    </div>
  )
}

interface NoteClusterRowProps {
  node: ClusterTreeNode
  depth: number
  /** The current filtered note list (document/category filters already
   * applied) — a cluster's members are shown only if they pass the same
   * filter the root-level list does, so switching "This document"/"All
   * notes" behaves consistently whether a note happens to be filed under a
   * cluster or not. */
  visibleNotes: NoteRecord[]
  /** visibleNotes narrowed by the filter box's `query`. A cluster whose own
   * name matches shows all its visibleNotes; any other shows only these. */
  matchingNotes: NoteRecord[]
  query: string
}

/** A cluster, shown as a row in the same tree as notes — this is the same
 * CategoryRecord the board draws as a cluster frame and the codebook tab
 * also renders, so filing a note here (drag it onto this row) is exactly
 * what dragging on the board or in Analysis > Clusters does. Same data
 * either way — there's nothing separate to keep in sync. The row chrome
 * itself (color swatch, name edit, drag/drop) is shared with the
 * codebook tab's equivalent row via ClusterRowShell — this wrapper's job
 * is just computing which notes belong here. */
function NoteClusterRow({ node, depth, visibleNotes, matchingNotes, query }: NoteClusterRowProps): JSX.Element {
  const t = useT()
  const addNoteToCategory = useProjectStore((s) => s.addNoteToCategoryAndReflowBoard)
  const removeNoteFromCategory = useProjectStore((s) => s.removeNoteFromCategoryAndReflowBoard)

  // A match on this cluster's name lifts the filter for everything inside it.
  const selfMatches = clusterNameMatches(node, query)
  const shownNotes = selfMatches ? visibleNotes : matchingNotes
  const childQuery = selfMatches ? '' : query
  const memberNotes = useMemo(() => {
    const byId = new Map(shownNotes.map((n) => [n.id, n]))
    return node.noteIds.map((id) => byId.get(id)).filter((n): n is NoteRecord => Boolean(n))
  }, [node.noteIds, shownNotes])
  const otherMemberCount = node.codeIds.length + node.segmentIds.length

  return (
    <ClusterRowShell
      node={node}
      depth={depth}
      memberKind="note"
      isEmpty={memberNotes.length === 0 && node.children.length === 0}
      emptyPlaceholder={t('Drag a note onto this row to file it here.', 'Glissez une note sur cette ligne pour l’y classer.')}
      otherMemberCount={otherMemberCount}
      otherMemberTooltip={t(
        'Codes/quotes filed here — manage in Analysis > Clusters',
        'Codes et extraits classés ici — à gérer dans Analyse > Clusters'
      )}
      onAddMember={addNoteToCategory}
      onRemoveMember={removeNoteFromCategory}
    >
      {node.children.map((child) => (
        <NoteClusterRow
          key={child.id}
          node={child}
          depth={depth + 1}
          visibleNotes={visibleNotes}
          matchingNotes={selfMatches ? visibleNotes : matchingNotes}
          query={childQuery}
        />
      ))}
      {memberNotes.map((note) => (
        <NoteCard key={note.id} note={note} sourceClusterId={node.id} depth={depth + 1} />
      ))}
    </ClusterRowShell>
  )
}

interface NoteCardProps {
  note: NoteRecord
  /** Set when this card is rendered as a cluster's member rather than at
   * the plain root — lets a drop target elsewhere know which cluster to
   * remove it from, and shows an "Unfile" shortcut on the card itself. */
  sourceClusterId?: string
  depth?: number
  /** Leaves out where the note is attached — shown already around it (an interpretive sheet). */
  hideAttachment?: boolean
}

export function NoteCard({ note, sourceClusterId, depth = 0, hideAttachment = false }: NoteCardProps): JSX.Element {
  const t = useT()
  const language = useLanguage()
  // Promote to a code or a question only where the method has them.
  const cardFeatures = useFeatures()
  const data = useProjectStore((s) => s.data)
  const updateNote = useProjectStore((s) => s.updateNote)
  const deleteNote = useProjectStore((s) => s.deleteNote)
  const removeNoteFromCategory = useProjectStore((s) => s.removeNoteFromCategoryAndReflowBoard)
  const createCategory = useProjectStore((s) => s.createCategory)
  const addNoteToCategory = useProjectStore((s) => s.addNoteToCategoryAndReflowBoard)
  const withBatch = useProjectStore((s) => s.withBatch)
  const goToPassage = useWorkspaceUiStore((s) => s.goToPassage)
  const setSuggestedCodeName = useWorkspaceUiStore((s) => s.setSuggestedCodeName)
  const setInspectedNoteId = useWorkspaceUiStore((s) => s.setInspectedNoteId)

  const [isEditing, setIsEditing] = useState(false)
  const [questionDraft, setQuestionDraft] = useState(note.question ?? '')
  const [answerDraft, setAnswerDraft] = useState(note.answer)
  const [tagsDraft, setTagsDraft] = useState(note.tags.join(', '))
  const [categoryDraft, setCategoryDraft] = useState(note.noteCategoryId ?? '')

  const categories = data?.noteCategories ?? []
  const category = categories.find((c) => c.id === note.noteCategoryId)
  const description = useMemo(() => (data ? describeNoteAttachment(data, note, language) : { label: '' }), [data, note, language])

  function commitEdit(): void {
    updateNote(note.id, {
      question: questionDraft.trim() || null,
      answer: answerDraft,
      tags: parseTags(tagsDraft),
      noteCategoryId: categoryDraft || null
    })
    setIsEditing(false)
  }

  function handlePromote(): void {
    const attachedTo = note.attachedTo
    if (attachedTo.kind !== 'segment' || !data) return
    const segment = data.segments.find((s) => s.id === attachedTo.segmentId)
    if (!segment) return
    goToPassage({ documentId: segment.documentId, start: segment.start, end: segment.end, text: segment.text })
    setSuggestedCodeName(note.question?.trim() || note.answer.slice(0, 40))
  }

  // Same idea as "Promote to code", for the other half of AQA: turns this
  // note's own question into a formal question-Category (an analytic
  // question that organizes evidence under it, not just one note's memo)
  // and files this note under it as its first piece of evidence. Doesn't
  // need a segment attachment the way "Promote to code" does — a
  // project/document-level note can pose an analytic question too.
  function handlePromoteToQuestionCluster(): void {
    if (!data) return
    const name = note.question?.trim() || note.answer.slice(0, 40)
    if (!name) return
    withBatch(() => {
      const categoryId = createCategory(name, 'question', nextClusterColor(data.categories.length))
      if (categoryId) addNoteToCategory(categoryId, note.id)
    })
  }

  return (
    <div
      className="mb-2 rounded border border-slate-200 p-2 text-xs"
      style={{ marginLeft: depth * 14 }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', note.id)
        e.dataTransfer.setData(DRAG_KIND_MIME, 'note')
        e.dataTransfer.setData(SOURCE_CLUSTER_MIME, sourceClusterId ?? '')
      }}
      onDoubleClick={() => {
        // Not while actively editing — a double-click there is normal text
        // selection inside the textarea, not "open the info window".
        if (!isEditing) setInspectedNoteId(note.id)
      }}
    >
      <div className="mb-1 flex items-center justify-between gap-2 text-slate-400">
        <span className="flex min-w-0 items-center gap-1.5">
          {!hideAttachment && <span className="truncate font-medium text-slate-500">{description.label}</span>}
          {category && (
            <span
              className="flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-white"
              style={{ backgroundColor: category.color }}
            >
              {category.name}
            </span>
          )}
        </span>
        <span className="flex-shrink-0">{new Date(note.createdAt).toLocaleString(dateLocale(language))}</span>
      </div>
      {description.quote && <p className="mb-1 italic text-slate-500">&ldquo;{description.quote}&rdquo;</p>}

      {isEditing ? (
        <div className="space-y-1">
          <input
            className="w-full rounded border border-slate-300 px-1 py-0.5"
            placeholder={t('Analytic question (optional)', 'Question analytique (facultative)')}
            value={questionDraft}
            onChange={(e) => setQuestionDraft(e.target.value)}
          />
          <textarea
            className="w-full rounded border border-slate-300 px-1 py-0.5"
            rows={3}
            value={answerDraft}
            onChange={(e) => setAnswerDraft(e.target.value)}
          />
          <input
            className="w-full rounded border border-slate-300 px-1 py-0.5"
            placeholder={t('tags, comma, separated', 'étiquettes, séparées, par des virgules')}
            value={tagsDraft}
            onChange={(e) => setTagsDraft(e.target.value)}
          />
          <select
            className="w-full rounded border border-slate-300 px-1 py-0.5"
            value={categoryDraft}
            onChange={(e) => setCategoryDraft(e.target.value)}
          >
            <option value="">{t('No category', 'Sans type')}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button className="text-slate-500 hover:underline" onClick={() => setIsEditing(false)}>
              {t('Cancel', 'Annuler')}
            </button>
            <button className="font-medium text-slate-900 hover:underline" onClick={commitEdit}>
              {t('Save', 'Enregistrer')}
            </button>
          </div>
        </div>
      ) : (
        <>
          {note.question && <p className="mb-1 font-medium text-slate-700">{t('Q:', 'Q :')} {note.question}</p>}
          <p className="whitespace-pre-wrap text-slate-700">{note.answer}</p>
          {note.tags.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {note.tags.map((tag) => (
                <span key={tag} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                  {tag}
                </span>
              ))}
            </div>
          )}
          <div className="mt-1.5 flex gap-2 text-[11px]">
            <button
              className="text-slate-500 hover:underline"
              onClick={() => {
                setCategoryDraft(note.noteCategoryId ?? '')
                setIsEditing(true)
              }}
            >
              {t('Edit', 'Modifier')}
            </button>
            {cardFeatures.codes && note.attachedTo.kind === 'segment' && (
              <button className="text-slate-500 hover:underline" onClick={handlePromote}>
                {t('Promote to code', 'Transformer en code')}
              </button>
            )}
            {cardFeatures.questions && (note.question?.trim() || note.answer.trim()) && (
              <button
                className="text-slate-500 hover:underline"
                title={t(
                  "Create a question-cluster from this note's question (or its answer, if it has none) and file this note under it as evidence",
                  'Créer un cluster-question à partir de la question de cette note (ou de sa réponse, à défaut) et y classer cette note comme élément de réponse'
                )}
                onClick={handlePromoteToQuestionCluster}
              >
                {t('Promote to question-cluster', 'Transformer en question')}
              </button>
            )}
            {sourceClusterId && (
              <button
                className="text-slate-500 hover:underline"
                title={t('Remove from this cluster', 'Retirer de ce cluster')}
                onClick={() => removeNoteFromCategory(sourceClusterId, note.id)}
              >
                {t('Unfile', 'Déclasser')}
              </button>
            )}
            <button className="text-red-500 hover:underline" onClick={() => deleteNote(note.id)}>
              {t('Delete', 'Supprimer')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default NotesPanel
