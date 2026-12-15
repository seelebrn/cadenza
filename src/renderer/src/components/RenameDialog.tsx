import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../lib/i18n'

interface RenameDialogProps {
  /** What is being renamed, for the heading: "Rename code", "Rename cluster"… */
  title: string
  initialName: string
  onSave: (name: string) => void
  onClose: () => void
}

/** A small window to rename something with its whole name in view. Renaming
 * used to happen in place, in a field as narrow as the row, so a long name
 * (an AQA question, a descriptive code) was cut off while being edited. The
 * field wraps and grows with the text; a name stays on one line, so Enter
 * saves rather than adding a line break. */
function RenameDialog({ title, initialName, onSave, onClose }: RenameDialogProps): JSX.Element {
  const t = useT()
  const [draft, setDraft] = useState(initialName)
  const fieldRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const field = fieldRef.current
    if (!field) return
    field.focus()
    field.select()
  }, [])

  // Grows with the text (wrapped), up to the dialog's limit.
  useEffect(() => {
    const field = fieldRef.current
    if (!field) return
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`
  }, [draft])

  const trimmed = draft.trim()

  function save(): void {
    if (trimmed && trimmed !== initialName) onSave(trimmed)
    onClose()
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-6"
      onMouseDown={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) onClose()
      }}
      onMouseUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-xl rounded-lg bg-white p-4 shadow-xl">
        <h2 className="mb-2 text-sm font-semibold text-slate-800">{title}</h2>
        <textarea
          ref={fieldRef}
          rows={1}
          className="block max-h-[50vh] w-full resize-none overflow-auto rounded border border-slate-300 px-2 py-1.5 text-sm leading-snug text-slate-900 focus:border-slate-500 focus:outline-none"
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[\r\n]+/g, ' '))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              save()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              onClose()
            }
          }}
        />
        <div className="mt-3 flex items-center justify-end gap-2">
          <span className="mr-auto text-[11px] text-slate-400">
            {t('Enter to rename, Esc to cancel', 'Entrée pour renommer, Échap pour annuler')}
          </span>
          <button className="rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100" onClick={onClose}>
            {t('Cancel', 'Annuler')}
          </button>
          <button
            className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
            onClick={save}
            disabled={!trimmed}
          >
            {t('Rename', 'Renommer')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default RenameDialog
