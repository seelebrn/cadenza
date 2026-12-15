import { useProjectStore } from '../store/projectStore'
import { useEffect, useRef } from 'react'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { NARROW_WINDOW, useWindowWidth } from '../lib/useWindowWidth'
import { useT } from '../lib/i18n'

function DocumentList(): JSX.Element {
  const t = useT()
  const documents = useProjectStore((s) => s.data?.documents ?? [])
  const isImporting = useProjectStore((s) => s.isImporting)
  const importDocument = useProjectStore((s) => s.importDocument)
  const selectedId = useWorkspaceUiStore((s) => s.selectedDocumentId)
  const setSelectedId = useWorkspaceUiStore((s) => s.setSelectedDocumentId)
  const hidden = useWorkspaceUiStore((s) => s.documentListHidden)
  const setHidden = useWorkspaceUiStore((s) => s.setDocumentListHidden)

  // Folds itself away when the window becomes narrow (half a laptop screen,
  // next to a Word document): only on the way down, so it can still be
  // opened again by hand in a narrow window.
  const windowWidth = useWindowWidth()
  const isNarrow = windowWidth < NARROW_WINDOW
  const wasNarrow = useRef<boolean | null>(null)
  useEffect(() => {
    if (isNarrow && wasNarrow.current !== true) setHidden(true)
    wasNarrow.current = isNarrow
  }, [isNarrow, setHidden])

  if (hidden) {
    const current = documents.find((d) => d.id === selectedId)
    return (
      <aside className="flex w-8 flex-shrink-0 flex-col items-center border-r border-slate-200 bg-white">
        <button
          className="flex w-full flex-1 flex-col items-center gap-2 pt-3 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          onClick={() => setHidden(false)}
          title={
            current
              ? t(
                  `Show the interviews (now reading: ${current.title})`,
                  `Afficher les entretiens (en lecture : ${current.title})`
                )
              : t('Show the interviews', 'Afficher les entretiens')
          }
        >
          <span className="text-sm">»</span>
          <span className="text-xs font-medium [writing-mode:vertical-rl]">{t('Interviews', 'Entretiens')} ({documents.length})</span>
        </button>
      </aside>
    )
  }

  return (
    <aside className="flex w-72 flex-shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-start gap-2 border-b border-slate-200 p-3">
        <div className="min-w-0 flex-1">
        <button
          className="w-full rounded bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          onClick={() => void importDocument()}
          disabled={isImporting}
        >
          {isImporting ? t('Importing…', 'Importation…') : t('Import document…', 'Importer un document…')}
        </button>
        <p className="mt-1 text-center text-[11px] text-slate-400">.docx · .odt · .txt · .pdf</p>
        </div>
        <button
          className="flex-shrink-0 rounded px-1.5 py-2 text-sm text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          onClick={() => setHidden(true)}
          title={t('Hide the interviews, to give the text more room', 'Masquer les entretiens, pour laisser plus de place au texte')}
        >
          «
        </button>
      </div>

      <ul className="flex-1 overflow-auto">
        {documents.length === 0 && (
          <li className="px-3 py-6 text-center text-sm text-slate-400">{t('No documents yet.', 'Aucun document pour l’instant.')}</li>
        )}
        {documents.map((doc) => (
          <li key={doc.id}>
            <button
              className={`block w-full truncate px-3 py-2 text-left text-sm hover:bg-slate-50 ${
                doc.id === selectedId ? 'bg-slate-100 font-medium' : ''
              }`}
              onClick={() => setSelectedId(doc.id)}
              title={doc.title}
            >
              {doc.title}
              <span className="ml-1 text-xs text-slate-400">({doc.paragraphs.length})</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}

export default DocumentList
