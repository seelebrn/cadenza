import { useEffect, useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import AnalysisView from './AnalysisView'
import BoardView from './BoardView'
import CodeInfoModal from './CodeInfoModal'
import DocumentList from './DocumentList'
import DocumentReader from './DocumentReader'
import ExportView from './ExportView'
import NoteInfoModal from './NoteInfoModal'
import RightSidebar from './RightSidebar'
import VersionHistoryModal from './VersionHistoryModal'
import LanguageSwitch from './LanguageSwitch'
import { METHODS, projectMethod, type Method } from '@shared/methods'
import { methodHint, methodLabel, methodShortLabel } from '../lib/methods'
import { useT } from '../lib/i18n'

function ProjectShell(): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const filePath = useProjectStore((s) => s.filePath)
  const isDirty = useProjectStore((s) => s.isDirty)
  const isSaving = useProjectStore((s) => s.isSaving)
  const error = useProjectStore((s) => s.error)
  const save = useProjectStore((s) => s.save)
  const saveAs = useProjectStore((s) => s.saveAs)
  const closeProject = useProjectStore((s) => s.closeProject)
  const canUndo = useProjectStore((s) => s.past.length > 0)
  const canRedo = useProjectStore((s) => s.future.length > 0)
  const undo = useProjectStore((s) => s.undo)
  const redo = useProjectStore((s) => s.redo)
  const renameProject = useProjectStore((s) => s.renameProject)
  const mainView = useWorkspaceUiStore((s) => s.mainView)
  const setMainView = useWorkspaceUiStore((s) => s.setMainView)
  const setVersionHistoryOpen = useWorkspaceUiStore((s) => s.setVersionHistoryOpen)
  const setMethod = useProjectStore((s) => s.setMethod)
  const t = useT()

  const [isEditingName, setIsEditingName] = useState(false)
  // A project made before methods existed: offered a method once. Choosing
  // one (or keeping "free") records it in the project, so it isn't asked
  // again; "Later" only hides it until the project is opened again.
  const [methodLaterFor, setMethodLaterFor] = useState<string | null>(null)
  const [nameDraft, setNameDraft] = useState('')

  // Ctrl/Cmd+Z to undo, Ctrl/Cmd+Shift+Z (and Ctrl+Y, the common Windows
  // alternate binding) to redo — skipped while focus is inside a text
  // input/textarea/contentEditable, so the browser's own native undo for
  // whatever the user is actively typing takes priority over the
  // project-wide history.
  useEffect(() => {
    function isEditableTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false
      const tag = target.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
    }
    function handleKeyDown(e: KeyboardEvent): void {
      if (!(e.ctrlKey || e.metaKey) || isEditableTarget(e.target)) return
      if (e.key.toLowerCase() === 'z' && e.shiftKey) {
        e.preventDefault()
        redo()
      } else if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
      } else if (e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [undo, redo])

  if (!data) return null
  const project = data // a stable local const narrows reliably; the nested handler below can't rely on the outer null-check

  function commitNameRename(): void {
    const trimmed = nameDraft.trim()
    if (trimmed && trimmed !== project.name) renameProject(trimmed)
    setIsEditingName(false)
  }

  return (
    <div className="flex h-full flex-col">
      {/* The name and status give way (cut with "…") when space runs out;
          the navigation and buttons on the right never do — they used to
          wrap onto two lines when "unsaved changes" appeared in a window of
          the default size. Only in a narrow window (half a laptop screen)
          do they go onto a second row, whole, rather than off the edge. */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-3">
        <div className="min-w-[10rem] flex-1">
          {isEditingName ? (
            <input
              autoFocus
              className="rounded border border-slate-300 px-1 text-lg font-semibold"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitNameRename}
              onKeyDown={(e) => e.key === 'Enter' && commitNameRename()}
            />
          ) : (
            <h1
              className="truncate text-lg font-semibold"
              onDoubleClick={() => {
                setNameDraft(data.name)
                setIsEditingName(true)
              }}
              title={t('Double-click to rename', 'Double-cliquer pour renommer')}
            >
              {data.name}
            </h1>
          )}
          {/* Wraps rather than overflows: in a narrow window the method goes
              under the file's name instead of over the buttons beside. */}
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-400">
            {/* The file's name, not its whole path (on hover): a long path
                is what crowded the header. */}
            <span className="min-w-0 max-w-full truncate" title={filePath ?? undefined}>
              {filePath ? filePath.split(/[\\/]/).pop() : t('Not saved yet', 'Pas encore enregistré')}
            </span>
            {/* The method: which tools show. Changing it hides and shows, never deletes. */}
            <select
              className="min-w-0 max-w-full rounded border border-slate-200 bg-transparent px-1 py-0 text-xs text-slate-500"
              title={`${methodLabel(projectMethod(data), t)} — ${methodHint(projectMethod(data), t)} ${t(
                '(changing it only changes which tools show)',
                '(la changer ne change que les outils affichés)'
              )}`}
              value={projectMethod(data)}
              onChange={(e) => setMethod(e.target.value as Method)}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {t('Method', 'Méthode')} : {methodShortLabel(m, t)}
                </option>
              ))}
            </select>
            {isSaving ? (
              <span className="flex-shrink-0 text-slate-500">• {t('saving…', 'enregistrement…')}</span>
            ) : (
              isDirty && <span className="flex-shrink-0 text-amber-600">• {t('unsaved changes', 'modifications non enregistrées')}</span>
            )}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 whitespace-nowrap">
          <div className="flex rounded border border-slate-300 text-sm">
            <button
              className={`px-3 py-1 ${mainView === 'workspace' ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}
              onClick={() => setMainView('workspace')}
            >
              {t('Workspace', 'Espace de travail')}
            </button>
            <button
              className={`px-3 py-1 ${mainView === 'analysis' ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}
              onClick={() => setMainView('analysis')}
            >
              {t('Analysis', 'Analyse')}
            </button>
            <button
              className={`px-3 py-1 ${mainView === 'board' ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}
              onClick={() => setMainView('board')}
            >
              {t('Board', 'Tableau')}
            </button>
            <button
              className={`px-3 py-1 ${mainView === 'export' ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}
              onClick={() => setMainView('export')}
            >
              {t('Export', 'Export')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
              onClick={undo}
              disabled={!canUndo}
              title={t('Undo (Ctrl/Cmd+Z)', 'Annuler (Ctrl/Cmd+Z)')}
            >
              ↶ {t('Undo', 'Annuler')}
            </button>
            <button
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
              onClick={redo}
              disabled={!canRedo}
              title={t('Redo (Ctrl/Cmd+Shift+Z)', 'Rétablir (Ctrl/Cmd+Maj+Z)')}
            >
              ↷ {t('Redo', 'Rétablir')}
            </button>
            <button
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
              onClick={() => void save()}
              disabled={!isDirty || isSaving}
            >
              {t('Save', 'Enregistrer')}
            </button>
            <button
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100"
              onClick={() => void saveAs()}
            >
              {t('Save As…', 'Enregistrer sous…')}
            </button>
            <button
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100"
              onClick={() => setVersionHistoryOpen(true)}
              title={t('Restore an earlier automatic backup', 'Restaurer une sauvegarde automatique antérieure')}
            >
              {t('History', 'Historique')}
            </button>
            <button
              className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100"
              onClick={closeProject}
            >
              {t('Close', 'Fermer')}
            </button>
            <LanguageSwitch />
          </div>
        </div>
      </header>

      {data.method === undefined && methodLaterFor !== data.id && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900">
          <span>
            {t(
              'This project has no method yet: every tool shows. Choose its method to see only the tools it uses —',
              "Ce projet n'a pas encore de méthode : tous les outils s'affichent. Choisissez sa méthode pour ne voir que les siens —"
            )}
          </span>
          {(['thematic', 'ipa', 'aqa'] as Method[]).map((m) => (
            <button
              key={m}
              className="rounded border border-sky-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-sky-100"
              title={methodHint(m, t)}
              onClick={() => setMethod(m)}
            >
              {methodShortLabel(m, t)}
            </button>
          ))}
          <button
            className="rounded border border-sky-300 bg-white px-2 py-0.5 text-xs hover:bg-sky-100"
            title={methodHint('free', t)}
            onClick={() => setMethod('free')}
          >
            {t('Keep every tool (free)', 'Garder tous les outils (Libre)')}
          </button>
          <button className="ml-auto text-xs text-sky-700 hover:underline" onClick={() => setMethodLaterFor(data.id)}>
            {t('Later', 'Plus tard')}
          </button>
        </div>
      )}

      {error && (
        <div className="border-b border-red-300 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {mainView === 'workspace' && (
        <div className="flex flex-1 overflow-hidden">
          <DocumentList />
          <main className="flex-1 overflow-auto">
            <DocumentReader />
          </main>
          <RightSidebar />
        </div>
      )}
      {mainView === 'analysis' && (
        <div className="flex-1 overflow-hidden">
          <AnalysisView />
        </div>
      )}
      {mainView === 'board' && (
        <div className="flex-1 overflow-hidden">
          <BoardView />
        </div>
      )}
      {mainView === 'export' && (
        <div className="flex-1 overflow-hidden">
          <ExportView />
        </div>
      )}

      <CodeInfoModal />
      <NoteInfoModal />
      <VersionHistoryModal />
    </div>
  )
}

export default ProjectShell
