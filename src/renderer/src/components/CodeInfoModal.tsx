import { useEffect, useMemo, useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { getCodeUsageDetail, CODE_USAGE_CONTEXT_WORDS } from '@shared/retrieval'
import { useLanguage, useT } from '../lib/i18n'

/** The code-info window: double-click a code anywhere it appears (a coded
 * passage in the source text, or a row in the Workspace codebook tree) —
 * or *right*-click it on the board (see BoardItemCard.tsx: a board
 * double-click is ambiguous with two independent single clicks close
 * together in time, since a card's own mousedown always starts a
 * drag-and-possibly-snap gesture; even with a few pixels of deadzone
 * before a snap can trigger (see MIN_DRAG_DISTANCE_FOR_SNAP in
 * BoardView.tsx), the first click of an attempted double-click can easily
 * carry enough incidental mouse movement to itself complete a snap-link
 * to a neighboring card before the second click arrives) — to see its
 * name, how many times it's been used, and every verbatim instance,
 * optionally with surrounding context. Mounted once at the app level (see
 * ProjectShell.tsx) so it works the same regardless of which trigger
 * opened it, and survives switching views while open. */
function CodeInfoModal(): JSX.Element | null {
  const t = useT()
  const language = useLanguage()
  const inspectedCodeId = useWorkspaceUiStore((s) => s.inspectedCodeId)
  const setInspectedCodeId = useWorkspaceUiStore((s) => s.setInspectedCodeId)
  const data = useProjectStore((s) => s.data)
  const [showContext, setShowContext] = useState(false)

  const code = useMemo(
    () => data?.codes.find((c) => c.id === inspectedCodeId) ?? null,
    [data, inspectedCodeId]
  )
  const usage = useMemo(
    () => (data && inspectedCodeId ? getCodeUsageDetail(data, inspectedCodeId) : null),
    [data, inspectedCodeId]
  )

  // Escape is the universal "close this overlay" convention — wire it up
  // whenever the window is actually open, not just via the visible × / the
  // backdrop click, which were the only ways to close it before.
  useEffect(() => {
    if (!inspectedCodeId) return
    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') setInspectedCodeId(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [inspectedCodeId, setInspectedCodeId])

  if (!inspectedCodeId) return null

  function close(): void {
    setInspectedCodeId(null)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          {code && <span className="h-3 w-3 flex-shrink-0 rounded-full" style={{ backgroundColor: code.color }} />}
          <h2 className="flex-1 truncate text-sm font-semibold text-slate-800">
            {code ? code.name : t('(code no longer exists)', "(ce code n'existe plus)")}
          </h2>
          {code && (
            <span className="flex-shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
              {code.kind}
            </span>
          )}
          <button
            className="flex-shrink-0 rounded px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={close}
            title={t('Close', 'Fermer')}
          >
            ×
          </button>
        </div>

        {code?.definition && (
          <p className="border-b border-slate-200 px-4 py-2 text-xs italic text-slate-500">{code.definition}</p>
        )}

        {code && usage && (
          <>
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2 text-xs text-slate-500">
              <span>
                {t('Used', 'Utilisé')} <span className="font-semibold text-slate-800">{usage.count}</span>{' '}
                {language === 'fr' ? 'fois' : `time${usage.count === 1 ? '' : 's'}`}
              </span>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={showContext}
                  onChange={(e) => setShowContext(e.target.checked)}
                />
                {t(
                  `Show ${CODE_USAGE_CONTEXT_WORDS} words of context`,
                  `Afficher ${CODE_USAGE_CONTEXT_WORDS} mots de contexte`
                )}
              </label>
            </div>

            <div className="flex-1 overflow-auto p-4">
              {usage.instances.length === 0 && (
                <p className="text-center text-sm text-slate-400">
                  {t('Never applied to any text yet.', "Appliqué à aucun texte pour l'instant.")}
                </p>
              )}
              <ul className="space-y-3">
                {usage.instances.map((instance) => (
                  <li key={instance.codingId} className="rounded border border-slate-200 p-2.5 text-sm">
                    <p className="mb-1 text-[11px] font-medium text-slate-400">{instance.documentTitle}</p>
                    <p className="leading-relaxed text-slate-700">
                      {showContext && instance.contextBefore && (
                        <span className="text-slate-400">…{instance.contextBefore} </span>
                      )}
                      <span className="bg-amber-100">{instance.segment.text}</span>
                      {showContext && instance.contextAfter && (
                        <span className="text-slate-400"> {instance.contextAfter}…</span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {!code && (
          <p className="p-4 text-sm text-slate-400">
            {t(
              'This code was deleted while its info window was open.',
              'Ce code a été supprimé pendant que sa fenêtre était ouverte.'
            )}
          </p>
        )}
      </div>
    </div>
  )
}

export default CodeInfoModal
