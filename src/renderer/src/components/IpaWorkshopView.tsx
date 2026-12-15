import { useMemo, useState } from 'react'
import type { DragEvent } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { getClusterPassages } from '@shared/comparison'
import type { CategoryRecord, NoteRecord } from '@shared/types'
import { belowHalf, buildIpaWorkshop, WORKSHOP_MEMO_TAG, type WorkshopGet, type WorkshopPet } from '../lib/ipaWorkshop'
import RenameDialog from './RenameDialog'
import { plural, useLanguage, useT } from '../lib/i18n'
import { STATEMENT_CATEGORY_COLOR, STATEMENT_CATEGORY_NAME, statementCategory } from '@shared/ipaStatements'

// Analysis → PETs → GETs: step 7 of IPA (Smith, Flowers & Larkin, 2022).
// Each participant's personal experiential themes in a column of their own,
// as one lays the tables of PETs side by side; on the right, the group
// experiential themes being built, which PETs are dragged into. Each GET
// says who it gathers, flags one carried by fewer than half the
// participants, and keeps a working memo. What is a PET and what is a GET is
// read off the clusters (see ipaWorkshop.ts): gathering a PET nests its
// cluster in the GET's, so the board, the codebook and the exports follow.

const PET_MIME = 'application/x-cadenza-pet'
// Finer moves, from an unfolded PET: one of its sub-themes, or one statement.
const SUBTHEME_MIME = 'application/x-cadenza-ipa-subtheme'
const STATEMENT_MIME = 'application/x-cadenza-ipa-statement'
interface StatementDrag {
  noteId: string
  fromClusterId: string
  documentId: string
}
interface GetDrop {
  pet?: string
  subTheme?: string
  statement?: StatementDrag
}
const GET_PALETTE = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777', '#ca8a04', '#4f46e5']

function IpaWorkshopView(): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const createCategory = useProjectStore((s) => s.createCategory)
  const createFolder = useProjectStore((s) => s.createFolder)
  const setCategoryGroupTheme = useProjectStore((s) => s.setCategoryGroupTheme)
  const reparentCategory = useProjectStore((s) => s.reparentCategoryAndReflowBoard)
  const addNoteToCategory = useProjectStore((s) => s.addNoteToCategoryAndReflowBoard)
  const removeNoteFromCategory = useProjectStore((s) => s.removeNoteFromCategoryAndReflowBoard)
  const withBatch = useProjectStore((s) => s.withBatch)
  const addNoteCategory = useProjectStore((s) => s.addNoteCategory)
  const [newGetName, setNewGetName] = useState('')
  const [showGeneralMemo, setShowGeneralMemo] = useState(false)
  const t = useT()
  const language = useLanguage()

  const workshop = useMemo(() => (data ? buildIpaWorkshop(data) : null), [data])
  if (!data || !workshop) return null

  const participantCount = workshop.cases.length
  const petCount = workshop.cases.reduce((n, c) => n + c.pets.length, 0)
  const gatheredCount = workshop.cases.reduce((n, c) => n + c.pets.filter((p) => p.getId).length, 0)
  const nameOfCase = new Map(workshop.cases.map((c) => [c.documentId, c.shortName]))
  const getById = new Map(workshop.gets.map((g) => [g.cluster.id, g]))
  const folderOfCase = new Map(workshop.cases.map((c) => [c.documentId, c.folderId]))

  function gather(petId: string, getId: string): void {
    withBatch(() => {
      setCategoryGroupTheme(getId, true)
      reparentCategory(petId, getId)
    })
  }
  /** A sub-theme dropped on a GET leaves its PET: it becomes a PET of its
   * own, gathered there (the rest of the PET stays where it was). */
  function moveSubTheme(subThemeId: string, getId: string): void {
    withBatch(() => {
      setCategoryGroupTheme(getId, true)
      reparentCategory(subThemeId, getId)
    })
  }
  /** A statement dropped on a GET joins this participant's PET there, or
   * a new PET named after it if the GET has none of theirs yet. */
  function moveStatement(drag: StatementDrag, getId: string): void {
    const note = data!.notes.find((n) => n.id === drag.noteId)
    if (!note) return
    withBatch(() => {
      setCategoryGroupTheme(getId, true)
      const theirs = getById.get(getId)?.pets.find((p) => p.documentId === drag.documentId)
      const name = (note.question?.trim() || note.answer.trim()).replace(/\s+/g, ' ')
      const targetId =
        theirs?.cluster.id ??
        createCategory(name.length > 60 ? `${name.slice(0, 59)}…` : name, 'theme', '#8b5cf6', getId)
      if (!targetId || targetId === drag.fromClusterId) return
      removeNoteFromCategory(drag.fromClusterId, drag.noteId)
      addNoteToCategory(targetId, drag.noteId)
    })
  }
  function dropOnGet(drop: GetDrop, getId: string): void {
    if (drop.pet) gather(drop.pet, getId)
    else if (drop.subTheme) moveSubTheme(drop.subTheme, getId)
    else if (drop.statement) moveStatement(drop.statement, getId)
  }
  function release(pet: WorkshopPet): void {
    reparentCategory(pet.cluster.id, folderOfCase.get(pet.documentId) ?? null)
  }
  function createGet(): void {
    const name = newGetName.trim()
    if (!name) return
    withBatch(() => {
      const id = createCategory(name, 'theme', GET_PALETTE[workshop!.gets.length % GET_PALETTE.length])
      if (id) setCategoryGroupTheme(id, true)
    })
    setNewGetName('')
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-1 border-b border-slate-200 px-4 py-2 text-xs text-slate-500">
        <p className="max-w-3xl">
          {t(
            "Step 7 of IPA (Smith, Flowers & Larkin, 2022): look across each participant's personal experiential themes (PETs) and gather the ones that echo each other into group experiential themes (GETs) — drag a PET onto a GET. A PET is a cluster whose passages all come from one interview; unfold it to look at its statements again — and, to refine, drag one of its sub-themes or a single statement onto a GET.",
            "Étape 7 de l'IPA (Smith, Flowers & Larkin, 2022) : parcourez les thèmes expérientiels personnels (TEP) de chaque participant et rassemblez ceux qui se font écho en thèmes expérientiels de groupe (TEG) — glissez un TEP sur un TEG. Un TEP est un cluster dont tous les passages viennent d'un même entretien ; dépliez-le pour revoir ses énoncés — et, pour affiner, glissez sur un TEG l'un de ses sous-thèmes ou un énoncé seul."
          )}
        </p>
        <span className="ml-auto whitespace-nowrap">
          {language === 'fr'
            ? `${plural(language, petCount, 'TEP', 'TEP')} · ${plural(language, gatheredCount, 'rassemblé', 'rassemblés')} · ${plural(language, workshop.gets.length, 'TEG', 'TEG')}`
            : `${petCount} PET${petCount === 1 ? '' : 's'} · ${gatheredCount} gathered · ${workshop.gets.length} GET${workshop.gets.length === 1 ? '' : 's'}`}
        </span>
        {!statementCategory(data) && (
          <button
            className="whitespace-nowrap text-slate-600 hover:underline"
            title={t(
              'A note type for experiential statements: double-click a passage › Write an experiential statement, drawn from its exploratory notes',
              'Un type de note pour les énoncés expérientiels : double-cliquez sur un passage › Écrire un énoncé expérientiel, tiré de ses notes exploratoires'
            )}
            onClick={() => addNoteCategory(STATEMENT_CATEGORY_NAME, STATEMENT_CATEGORY_COLOR)}
          >
            {t(`Add the “${STATEMENT_CATEGORY_NAME}” note type`, `Ajouter le type de note « ${STATEMENT_CATEGORY_NAME} »`)}
          </button>
        )}
        <button className="whitespace-nowrap text-slate-600 hover:underline" onClick={() => setShowGeneralMemo((v) => !v)}>
          {showGeneralMemo
            ? t('Hide the workshop memo', "Masquer le mémo de l'atelier")
            : t('Workshop memo', "Mémo de l'atelier")}
        </button>
      </div>
      {showGeneralMemo && (
        <div className="border-b border-slate-200 bg-amber-50/50 px-4 py-2">
          <MemoField
            target={{ kind: 'project' }}
            placeholder={t(
              'How the cross-case analysis went: what you gathered and why, what you left apart, what surprised you…',
              "Comment s'est déroulée l'analyse entre les cas : ce que vous avez rassemblé et pourquoi, ce que vous avez laissé de côté, ce qui vous a surpris…"
            )}
          />
        </div>
      )}

      {participantCount === 0 ? (
        <p className="p-6 text-center text-sm text-slate-400">{t('Import the interviews first.', "Importez d'abord les entretiens.")}</p>
      ) : (
        <div className="flex flex-1 overflow-hidden">
          <div className="flex flex-1 gap-3 overflow-auto p-3">
            {workshop.cases.map((c) => (
              <CaseColumn
                key={c.documentId}
                shortName={c.shortName}
                title={c.title}
                pets={c.pets}
                folderName={c.folderId ? data.categories.find((x) => x.id === c.folderId)?.name ?? null : null}
                onCreateFolder={() => {
                  // A cluster named after the participant, holding their PETs not
                  // yet gathered into a group theme.
                  withBatch(() => {
                    const folderId = createFolder(c.documentId, c.shortName, '#64748b')
                    if (!folderId) return
                    for (const pet of c.pets) if (!pet.getId && !pet.cluster.parentCategoryId) reparentCategory(pet.cluster.id, folderId)
                  })
                }}
                getName={(id) => getById.get(id)?.cluster.name ?? ''}
                onDropPet={(petId) => {
                  const pet = c.pets.find((p) => p.cluster.id === petId)
                  if (pet?.getId) release(pet)
                }}
              />
            ))}
          </div>

          <div className="flex w-96 flex-shrink-0 flex-col border-l border-slate-200 bg-slate-50">
            <div className="flex gap-2 border-b border-slate-200 p-3">
              <input
                className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                placeholder={t('New group theme…', 'Nouveau thème de groupe…')}
                value={newGetName}
                onChange={(e) => setNewGetName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && createGet()}
              />
              <button
                className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                disabled={!newGetName.trim()}
                onClick={createGet}
              >
                {t('Add', 'Ajouter')}
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-3">
              {workshop.gets.length === 0 && (
                <p className="text-center text-xs text-slate-400">
                  {t(
                    'Name a first group theme above, then drag onto it the PETs that belong together.',
                    'Nommez un premier thème de groupe ci-dessus, puis glissez-y les TEP qui vont ensemble.'
                  )}
                </p>
              )}
              {workshop.gets.map((get) => (
                <GetCard
                  key={get.cluster.id}
                  get={get}
                  cases={workshop.cases.map((c) => ({ documentId: c.documentId, shortName: c.shortName }))}
                  nameOfCase={nameOfCase}
                  onDrop={(drop) => dropOnGet(drop, get.cluster.id)}
                  onRelease={release}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function acceptsPet(e: DragEvent): boolean {
  return e.dataTransfer.types.includes(PET_MIME)
}

function acceptsGetDrop(e: DragEvent): boolean {
  const types = e.dataTransfer.types
  return types.includes(PET_MIME) || types.includes(SUBTHEME_MIME) || types.includes(STATEMENT_MIME)
}

function readGetDrop(e: DragEvent): GetDrop {
  const pet = e.dataTransfer.getData(PET_MIME)
  if (pet) return { pet }
  const subTheme = e.dataTransfer.getData(SUBTHEME_MIME)
  if (subTheme) return { subTheme }
  const statement = e.dataTransfer.getData(STATEMENT_MIME)
  if (statement) {
    try {
      return { statement: JSON.parse(statement) as StatementDrag }
    } catch {
      return {}
    }
  }
  return {}
}

function CaseColumn({
  shortName,
  title,
  pets,
  folderName,
  onCreateFolder,
  getName,
  onDropPet
}: {
  shortName: string
  title: string
  pets: WorkshopPet[]
  folderName: string | null
  onCreateFolder: () => void
  getName: (getId: string) => string
  onDropPet: (petId: string) => void
}): JSX.Element {
  const [isOver, setIsOver] = useState(false)
  const t = useT()
  const language = useLanguage()
  const loose = pets.filter((p) => !p.getId).length
  return (
    <div
      className={`flex w-64 flex-shrink-0 flex-col rounded border bg-white ${isOver ? 'border-blue-400 ring-1 ring-blue-300' : 'border-slate-200'}`}
      onDragOver={(e) => {
        if (!acceptsPet(e)) return
        e.preventDefault()
        setIsOver(true)
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => {
        setIsOver(false)
        const id = e.dataTransfer.getData(PET_MIME)
        if (id) onDropPet(id)
      }}
    >
      <div className="border-b border-slate-200 px-3 py-2" title={title}>
        <p className="font-semibold text-slate-800">{shortName}</p>
        <p className="text-[11px] text-slate-400">
          {language === 'fr' ? plural(language, pets.length, 'TEP', 'TEP') : `${pets.length} PET${pets.length === 1 ? '' : 's'}`}
          {pets.length > 0 &&
            (language === 'fr'
              ? ` · ${plural(language, loose, 'pas encore rassemblé', 'pas encore rassemblés')}`
              : ` · ${loose} not gathered yet`)}
        </p>
        {folderName ? (
          <p className="text-[11px] text-slate-400" title={t("This participant's folder cluster", 'Le cluster-dossier de ce participant')}>
            {t('Folder', 'Dossier')} : {folderName}
          </p>
        ) : (
          <button
            className="text-[11px] text-slate-500 hover:text-slate-800 hover:underline"
            title={t(
              `A cluster named “${shortName}”, holding this participant's personal themes not yet gathered — to keep them together in the Codes and Notes trees and on the board`,
              `Un cluster nommé « ${shortName} », qui range les thèmes personnels de ce participant pas encore rassemblés — pour les garder ensemble dans les arbres Codes et Notes et sur le tableau`
            )}
            onClick={onCreateFolder}
          >
            + {t('Create their folder', 'Créer son dossier')}
          </button>
        )}
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-2">
        {pets.length === 0 && (
          <p className="p-2 text-xs text-slate-400">
            {t(
              "No PET yet: cluster this participant's statements (codes or notes) into themes first.",
              "Pas encore de TEP : regroupez d'abord en thèmes les énoncés (codes ou notes) de ce participant."
            )}
          </p>
        )}
        {pets.map((pet) => (
          <PetCard key={pet.cluster.id} pet={pet} getName={pet.getId ? getName(pet.getId) : null} />
        ))}
      </div>
    </div>
  )
}

function PetCard({ pet, getName }: { pet: WorkshopPet; getName: string | null }): JSX.Element {
  const [open, setOpen] = useState(false)
  const t = useT()
  const language = useLanguage()
  return (
    <div
      className={`rounded border bg-white text-xs shadow-sm ${getName ? 'border-slate-200 opacity-60' : 'border-slate-300'}`}
      style={{ borderLeftColor: pet.cluster.color, borderLeftWidth: 3 }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(PET_MIME, pet.cluster.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      title={t('Drag onto a group theme', 'Glissez sur un thème de groupe')}
    >
      <button className="flex w-full items-start gap-1 px-2 py-1.5 text-left" onClick={() => setOpen((v) => !v)}>
        <span className="mt-0.5 text-slate-400">{open ? '▾' : '▸'}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-slate-800">{pet.cluster.name}</span>
          <span className="block text-[11px] text-slate-400">
            {language === 'fr'
              ? `${plural(language, pet.statementCount, 'énoncé', 'énoncés')} · ${plural(language, pet.passageCount, 'passage', 'passages')}`
              : `${pet.statementCount} statement${pet.statementCount === 1 ? '' : 's'} · ${pet.passageCount} passage${pet.passageCount === 1 ? '' : 's'}`}
          </span>
          {getName && <span className="mt-0.5 block text-[11px] font-medium text-slate-500">→ {getName}</span>}
        </span>
      </button>
      {open && <PetDetail cluster={pet.cluster} />}
    </div>
  )
}

/** A PET unfolded: its sub-themes and statements with their passages — to
 * zoom back in on the material, as the authors advise, before deciding. */
function PetDetail({ cluster }: { cluster: CategoryRecord }): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const goToPassage = useWorkspaceUiStore((s) => s.goToPassage)
  const t = useT()
  if (!data) return null
  const codeName = new Map(data.codes.map((c) => [c.id, c.name]))
  const noteText = new Map(data.notes.map((n) => [n.id, (n.question?.trim() || n.answer.trim()).replace(/\s+/g, ' ')]))
  const sections: Array<{ name: string | null; cluster: CategoryRecord }> = [{ name: null, cluster }]
  const walk = (parentId: string, path: string[]): void => {
    for (const child of data.categories.filter((c) => c.parentCategoryId === parentId)) {
      sections.push({ name: [...path, child.name].join(' › '), cluster: child })
      walk(child.id, [...path, child.name])
    }
  }
  walk(cluster.id, [])
  return (
    <div className="space-y-2 border-t border-slate-100 px-2 py-1.5">
      {sections.map((section) => {
        const passages = getClusterPassages(data, section.cluster.id, false)
        if (passages.length === 0 && section.name === null) return null
        return (
          <div key={section.cluster.id}>
            {section.name && (
              <p
                className="cursor-grab font-semibold text-slate-600"
                draggable
                onDragStart={(e) => {
                  e.stopPropagation()
                  e.dataTransfer.setData(SUBTHEME_MIME, section.cluster.id)
                  e.dataTransfer.effectAllowed = 'move'
                }}
                title={t(
                  'Drag onto a group theme: this sub-theme leaves the PET and becomes a PET of its own there',
                  'Glissez sur un thème de groupe : ce sous-thème quitte le TEP et y devient un TEP à part entière'
                )}
              >
                {section.name}
              </p>
            )}
            <ul className="space-y-1">
              {passages.map((p) => {
                const codes = p.codeIds.map((id) => codeName.get(id) ?? '').filter(Boolean)
                // Only statements filed right here can be dragged out of here.
                const own = new Set(section.cluster.noteIds)
                const notes = p.noteIds.filter((id) => noteText.get(id))
                return (
                  <li key={p.segment.id}>
                    <button
                      className="block w-full rounded px-1 text-left hover:bg-slate-50"
                      title={t('Go to the passage', 'Aller au passage')}
                      onClick={() =>
                        goToPassage({
                          documentId: p.documentId,
                          start: p.segment.start,
                          end: p.segment.end,
                          text: p.segment.text
                        })
                      }
                    >
                      {codes.length > 0 && <span className="block text-slate-700">{codes.join(' · ')}</span>}
                      {notes.map((id) => (
                        <span
                          key={id}
                          className={`block text-slate-700 ${own.has(id) ? 'cursor-grab hover:bg-amber-50' : ''}`}
                          draggable={own.has(id)}
                          onDragStart={(e) => {
                            e.stopPropagation()
                            const drag: StatementDrag = { noteId: id, fromClusterId: section.cluster.id, documentId: p.documentId }
                            e.dataTransfer.setData(STATEMENT_MIME, JSON.stringify(drag))
                            e.dataTransfer.effectAllowed = 'move'
                          }}
                          title={
                            own.has(id)
                              ? t(
                                  "Drag onto a group theme: this statement joins the participant's PET there (or a new one)",
                                  'Glissez sur un thème de groupe : cet énoncé rejoint le TEP du participant qui s’y trouve (ou un nouveau)'
                                )
                              : undefined
                          }
                        >
                          {noteText.get(id)}
                        </span>
                      ))}
                      <span className="line-clamp-2 italic text-slate-400">&ldquo;{p.segment.text}&rdquo;</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

function GetCard({
  get,
  cases,
  nameOfCase,
  onDrop,
  onRelease
}: {
  get: WorkshopGet
  cases: Array<{ documentId: string; shortName: string }>
  nameOfCase: Map<string, string>
  onDrop: (drop: GetDrop) => void
  onRelease: (pet: WorkshopPet) => void
}): JSX.Element {
  const renameCategory = useProjectStore((s) => s.renameCategory)
  const [isOver, setIsOver] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const [showMemo, setShowMemo] = useState(false)
  const t = useT()
  const contributors = get.documentIds.length
  const few = belowHalf(contributors, cases.length)
  return (
    <div
      className={`rounded border bg-white p-2 text-xs shadow-sm ${isOver ? 'border-blue-400 ring-2 ring-blue-200' : 'border-slate-200'}`}
      style={{ borderTopColor: get.cluster.color, borderTopWidth: 3 }}
      onDragOver={(e) => {
        if (!acceptsGetDrop(e)) return
        e.preventDefault()
        setIsOver(true)
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => {
        setIsOver(false)
        onDrop(readGetDrop(e))
      }}
    >
      <div className="flex items-start gap-2">
        <button
          className="min-w-0 flex-1 text-left text-sm font-semibold text-slate-800"
          title={t('Double-click to rename', 'Double-cliquez pour renommer')}
          onDoubleClick={() => setIsRenaming(true)}
        >
          {get.cluster.name}
        </button>
        <span className="whitespace-nowrap text-slate-500" title={t('Participants with passages in this theme', 'Participants ayant des passages dans ce thème')}>
          {contributors}/{cases.length}
        </span>
      </div>
      {isRenaming && (
        <RenameDialog
          title={t('Rename group theme', 'Renommer le thème de groupe')}
          initialName={get.cluster.name}
          onSave={(name) => renameCategory(get.cluster.id, name)}
          onClose={() => setIsRenaming(false)}
        />
      )}
      <div className="mt-1 flex flex-wrap gap-1">
        {cases.map((c) => {
          const present = get.documentIds.includes(c.documentId)
          return (
            <span
              key={c.documentId}
              className={`rounded px-1.5 py-0.5 text-[10px] ${present ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-400 line-through'}`}
            >
              {c.shortName}
            </span>
          )
        })}
      </div>
      {few && contributors > 0 && (
        <p className="mt-1 text-[11px] text-amber-700">
          {t(
            'Fewer than half the participants. Smith et al. suggest at least half for a GET in larger samples, as a rule of thumb, not a rule: keep it if it matters.',
            "Moins de la moitié des participants. Smith et al. suggèrent au moins la moitié pour un TEG dans les échantillons plus larges, à titre indicatif et non comme une règle : gardez-le s'il compte."
          )}
        </p>
      )}
      <ul className="mt-2 space-y-1">
        {get.pets.length === 0 && (
          <li className="rounded border border-dashed border-slate-300 px-2 py-2 text-center text-slate-400">
            {t('Drop PETs here', 'Déposez des TEP ici')}
          </li>
        )}
        {get.pets.map((pet) => (
          <li key={pet.cluster.id} className="flex items-start gap-1 rounded bg-slate-50 px-1.5 py-1">
            <span className="min-w-0 flex-1">
              <span className="font-medium text-slate-500">{nameOfCase.get(pet.documentId)}</span>
              <span className="text-slate-700"> — {pet.cluster.name}</span>
            </span>
            <button
              className="flex-shrink-0 text-slate-400 hover:text-red-600"
              title={t('Take this PET out of the group theme', 'Retirer ce TEP du thème de groupe')}
              onClick={() => onRelease(pet)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button className="mt-1.5 text-[11px] text-slate-500 hover:underline" onClick={() => setShowMemo((v) => !v)}>
        {showMemo ? t('Hide memo', 'Masquer le mémo') : t('Memo', 'Mémo')}
      </button>
      {showMemo && (
        <MemoField
          target={{ kind: 'category', categoryId: get.cluster.id }}
          placeholder={t(
            'Why these PETs belong together; where the participants converge, and where each one differs…',
            'Pourquoi ces TEP vont ensemble ; où les participants convergent, et où chacun diffère…'
          )}
        />
      )}
    </div>
  )
}

/** A working memo kept as a note (tagged "IPA workshop"), on a GET or on
 * the project: it stays with the analysis, in the Notes tab and exports. */
function MemoField({
  target,
  placeholder
}: {
  target: { kind: 'project' } | { kind: 'category'; categoryId: string }
  placeholder: string
}): JSX.Element {
  const notes = useProjectStore((s) => s.data?.notes)
  const addNote = useProjectStore((s) => s.addNote)
  const updateNote = useProjectStore((s) => s.updateNote)
  const existing: NoteRecord | undefined = (notes ?? []).find(
    (n) =>
      n.tags.includes(WORKSHOP_MEMO_TAG) &&
      (target.kind === 'project'
        ? n.attachedTo.kind === 'project'
        : n.attachedTo.kind === 'category' && n.attachedTo.categoryId === target.categoryId)
  )
  const [draft, setDraft] = useState(existing?.answer ?? '')
  function save(): void {
    const text = draft.trim()
    if (existing) {
      if (text !== existing.answer) updateNote(existing.id, { answer: text })
    } else if (text) {
      addNote(target, null, text, [WORKSHOP_MEMO_TAG], null)
    }
  }
  return (
    <textarea
      className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
      rows={3}
      placeholder={placeholder}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
    />
  )
}

export default IpaWorkshopView
