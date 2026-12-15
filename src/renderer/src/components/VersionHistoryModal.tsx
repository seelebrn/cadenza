import { useEffect, useState } from 'react'
import type { BackupEntry } from '@shared/types'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { dateLocale, t as tr, useLanguageStore, useT } from '../lib/i18n'

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${tr('B', 'o')}`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(0)} ${tr('KB', 'Ko')}`
  return `${(kb / 1024).toFixed(1)} ${tr('MB', 'Mo')}`
}

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString(dateLocale(useLanguageStore.getState().language), {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
}

/**
 * "History" panel — lists the automatic backups Cadenza has silently taken
 * of the current project (see main/backups.ts: one before every save, at
 * most every 5 minutes, capped at 20) and lets the user recover one. A
 * restore loads that snapshot as a copy: it comes back dirty/unsaved (see
 * projectStore.restoreBackup), so the file the backup was made *from* is
 * never silently overwritten — the user reviews it and explicitly Saves As
 * if they want to keep it. Mounted once at the app level, same as
 * CodeInfoModal/NoteInfoModal.
 */
function VersionHistoryModal(): JSX.Element | null {
  const t = useT()
  const isOpen = useWorkspaceUiStore((s) => s.isVersionHistoryOpen)
  const setOpen = useWorkspaceUiStore((s) => s.setVersionHistoryOpen)
  const listBackups = useProjectStore((s) => s.listBackups)
  const restoreBackup = useProjectStore((s) => s.restoreBackup)
  const isDirty = useProjectStore((s) => s.isDirty)

  const [backups, setBackups] = useState<BackupEntry[] | null>(null)
  const [pendingRestore, setPendingRestore] = useState<string | null>(null)
  const [isRestoring, setIsRestoring] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setBackups(null)
    setPendingRestore(null)
    listBackups().then(setBackups)
  }, [isOpen, listBackups])

  useEffect(() => {
    if (!isOpen) return
    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, setOpen])

  if (!isOpen) return null

  function close(): void {
    setOpen(false)
  }

  async function confirmRestore(fileName: string): Promise<void> {
    setIsRestoring(true)
    try {
      await restoreBackup(fileName)
      close()
    } finally {
      setIsRestoring(false)
    }
  }

  const newestFirst = backups ? [...backups].reverse() : null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-lg bg-white shadow-xl">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <h2 className="flex-1 text-sm font-semibold text-slate-800">{t('History', 'Historique')}</h2>
          <button
            className="flex-shrink-0 rounded px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={close}
            title={t('Close', 'Fermer')}
          >
            ×
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 text-sm">
          <p className="mb-3 text-[11px] text-slate-400">
            {t(
              "Cadenza silently keeps a few recent backups of this project as you save it. Restoring one loads it as a copy — it won't touch your current file until you explicitly save it.",
              "Cadenza conserve discrètement quelques sauvegardes récentes de ce projet à chaque enregistrement. En restaurer une l'ouvre comme une copie — votre fichier actuel n'est pas modifié tant que vous ne l'enregistrez pas vous-même."
            )}
          </p>

          {backups === null && <p className="text-slate-400">{t('Loading…', 'Chargement…')}</p>}

          {backups !== null && backups.length === 0 && (
            <p className="text-slate-400">
              {t(
                'No backups yet — one will be made the next time you save.',
                'Aucune sauvegarde pour le moment — une sera faite au prochain enregistrement.'
              )}
            </p>
          )}

          {newestFirst && newestFirst.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {newestFirst.map((backup) => (
                <li
                  key={backup.fileName}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-slate-700">{formatTimestamp(backup.createdAt)}</p>
                    <p className="text-[10px] text-slate-400">{formatSize(backup.sizeBytes)}</p>
                  </div>
                  {pendingRestore === backup.fileName ? (
                    <div className="flex flex-shrink-0 items-center gap-1.5">
                      <span className="text-[10px] text-slate-500">
                        {isDirty
                          ? t('Discard unsaved changes and restore?', 'Abandonner les modifications non enregistrées et restaurer ?')
                          : t('Restore this version?', 'Restaurer cette version ?')}
                      </span>
                      <button
                        className="rounded border border-red-200 px-1.5 py-0.5 text-[10px] text-red-600 hover:bg-red-50 disabled:opacity-50"
                        disabled={isRestoring}
                        onClick={() => confirmRestore(backup.fileName)}
                      >
                        {isRestoring ? t('Restoring…', 'Restauration…') : t('Yes, restore', 'Oui, restaurer')}
                      </button>
                      <button
                        className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-50"
                        disabled={isRestoring}
                        onClick={() => setPendingRestore(null)}
                      >
                        {t('Cancel', 'Annuler')}
                      </button>
                    </div>
                  ) : (
                    <button
                      className="flex-shrink-0 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50"
                      onClick={() => setPendingRestore(backup.fileName)}
                    >
                      {t('Restore', 'Restaurer')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

export default VersionHistoryModal
