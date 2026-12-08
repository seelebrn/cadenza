import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { filterCodes, hasExactName, quoteForClipboard } from '../lib/passageMenu'

const PALETTE = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899']
const MENU_WIDTH = 320

export interface MenuPassage {
  documentId: string
  start: number
  end: number
  text: string
}

/** The reader's menu for one passage — opened by double-clicking a coded
 * passage (or its name in the margin), or with the "Code…" button after
 * selecting text — so that coding, uncoding and annotating happen where
 * one is reading, not in a side panel. */
function PassageMenu({
  passage,
  codingIds,
  x,
  y,
  onClose,
  onAdjust
}: {
  passage: MenuPassage
  /** Codings to list besides those on the passage itself — the others
   * overlapping the spot that was double-clicked. */
  codingIds: string[]
  /** Where it was opened, in window coordinates. */
  x: number
  y: number
  onClose: () => void
  /** "Adjust the passage": the reader waits for a new selection. */
  onAdjust: (segmentId: string) => void
}): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const addCode = useProjectStore((s) => s.addCode)
  const applyCodeToSelection = useProjectStore((s) => s.applyCodeToSelection)
  const removeCoding = useProjectStore((s) => s.removeCoding)
  const addNoteToSelection = useProjectStore((s) => s.addNoteToSelection)
  const withBatch = useProjectStore((s) => s.withBatch)
  const setInspectedCodeId = useWorkspaceUiStore((s) => s.setInspectedCodeId)

  const [query, setQuery] = useState('')
  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y + 8 })

  const segment = useMemo(
    () =>
      data?.segments.find(
        (s) => s.documentId === passage.documentId && s.start === passage.start && s.end === passage.end
      ) ?? null,
    [data, passage]
  )

  // Live: a code just applied or removed shows at once.
  const applied = useMemo(() => {
    if (!data) return []
    const wanted = new Set(codingIds)
    return data.codings
      .filter((c) => c.segmentId === segment?.id || wanted.has(c.id))
      .map((coding) => ({
        coding,
        code: data.codes.find((c) => c.id === coding.codeId),
        elsewhere: coding.segmentId !== segment?.id ? data.segments.find((s) => s.id === coding.segmentId) : undefined
      }))
  }, [data, codingIds, segment])

  const appliedHere = new Set(applied.filter((a) => !a.elsewhere).map((a) => a.coding.codeId))
  const choices = useMemo(() => (data ? filterCodes(data.codes, query) : []), [data, query])
  const canCreate = query.trim() !== '' && data !== null && !hasExactName(data.codes, query)

  // Keep the whole menu on screen.
  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const height = menu.offsetHeight
    setPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8)),
      top: y + 8 + height > window.innerHeight - 8 ? Math.max(8, y - height - 8) : y + 8
    })
  }, [x, y, noteDraft !== null])

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onClose()
    }
    function onDown(e: MouseEvent): void {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  if (!data) return null

  function say(message: string): void {
    setFlash(message)
    window.setTimeout(() => setFlash(null), 1500)
  }

  function apply(codeId: string): void {
    applyCodeToSelection(passage.documentId, passage.start, passage.end, passage.text, codeId)
    setQuery('')
  }

  function create(kind: 'code' | 'item'): void {
    const name = query.trim()
    if (!name || !data) return
    withBatch(() => {
      const codeId = addCode({ name, kind, color: PALETTE[data.codes.length % PALETTE.length] })
      if (codeId) applyCodeToSelection(passage.documentId, passage.start, passage.end, passage.text, codeId)
    })
    setQuery('')
  }

  function onFilterKey(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const first = choices.find((c) => !appliedHere.has(c.code.id))
    if (first) apply(first.code.id)
    else if (canCreate) create('code')
  }

  async function copyQuote(): Promise<void> {
    if (!data) return
    const french = /^fr\b/i.test(navigator.language || '')
    await navigator.clipboard.writeText(quoteForClipboard(data, passage, french))
    say('Quote copied')
  }

  function saveNote(): void {
    const answer = noteDraft?.trim()
    if (!answer) return
    addNoteToSelection(passage.documentId, passage.start, passage.end, passage.text, null, answer, [], null)
    setNoteDraft(null)
    say('Note added')
  }

  const excerpt = passage.text.length > 140 ? `${passage.text.slice(0, 140)}…` : passage.text

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-50 rounded-md border border-slate-200 bg-white text-sm shadow-lg"
      style={{ left: position.left, top: position.top, width: MENU_WIDTH }}
      onMouseUp={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="Passage menu"
    >
      <p className="border-b border-slate-100 px-3 py-2 text-xs italic text-slate-500">&ldquo;{excerpt}&rdquo;</p>

      {applied.length > 0 && (
        <div className="border-b border-slate-100 px-3 py-2">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">On this passage</p>
          <ul className="space-y-1">
            {applied.map(({ coding, code, elsewhere }) => (
              <li key={coding.id} className="flex items-center gap-2 text-xs">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: code?.color ?? '#999' }} />
                <span className="min-w-0 flex-1 break-words" title={elsewhere ? `On an overlapping passage: “${elsewhere.text}”` : undefined}>
                  {code?.name ?? '(deleted code)'}
                  {elsewhere && <span className="text-slate-400"> (overlapping)</span>}
                </span>
                {code && (
                  <button className="shrink-0 text-slate-500 hover:underline" onClick={() => setInspectedCodeId(code.id)}>
                    Open
                  </button>
                )}
                <button
                  className="shrink-0 text-red-600 hover:underline"
                  title="Remove this code from this passage (the code itself is kept)"
                  onClick={() => removeCoding(coding.id)}
                >
                  Remove from passage
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border-b border-slate-100 px-3 py-2">
        <input
          autoFocus
          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
          placeholder="Add a code: type to filter, or a new name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onFilterKey}
        />
        <ul className="mt-1 max-h-48 overflow-y-auto">
          {choices.map(({ code, depth, path }) => {
            const done = appliedHere.has(code.id)
            return (
              <li key={code.id}>
                <button
                  className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs hover:bg-slate-100 disabled:cursor-default disabled:text-slate-400 disabled:hover:bg-transparent"
                  style={{ paddingLeft: 4 + depth * 12 }}
                  disabled={done}
                  title={done ? 'Already on this passage' : path}
                  onClick={() => apply(code.id)}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: code.color }} />
                  <span className="truncate">{code.name}</span>
                  {code.kind === 'item' && <span className="shrink-0 text-[10px] uppercase text-slate-400">item</span>}
                  {done && <span className="ml-auto shrink-0">✓</span>}
                </button>
              </li>
            )
          })}
          {choices.length === 0 && !canCreate && <li className="px-1 py-0.5 text-xs text-slate-400">No codes yet.</li>}
        </ul>
        {canCreate && (
          <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
            <button className="text-blue-700 hover:underline" onClick={() => create('code')}>
              Create code &ldquo;{query.trim()}&rdquo;
            </button>
            <button className="text-blue-700 hover:underline" onClick={() => create('item')}>
              Create item &ldquo;{query.trim()}&rdquo;
            </button>
          </div>
        )}
      </div>

      {noteDraft !== null ? (
        <div className="border-b border-slate-100 px-3 py-2">
          <textarea
            autoFocus
            rows={3}
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder="Your analytic note on this passage"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveNote()
            }}
          />
          <div className="mt-1 flex justify-end gap-3 text-xs">
            <button className="text-slate-500 hover:underline" onClick={() => setNoteDraft(null)}>
              Cancel
            </button>
            <button className="font-medium text-slate-900 hover:underline disabled:text-slate-300" disabled={!noteDraft.trim()} onClick={saveNote}>
              Save note
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col py-1 text-xs">
        {noteDraft === null && (
          <button className="px-3 py-1 text-left hover:bg-slate-100" onClick={() => setNoteDraft('')}>
            Add a note…
          </button>
        )}
        <button className="px-3 py-1 text-left hover:bg-slate-100" onClick={() => void copyQuote()}>
          Copy the quote, with who said it
        </button>
        {segment && (
          <button
            className="px-3 py-1 text-left hover:bg-slate-100"
            title="Then select the passage's new extent in the text; its codes and notes follow"
            onClick={() => onAdjust(segment.id)}
          >
            Adjust the passage…
          </button>
        )}
      </div>
      {flash && <p className="border-t border-slate-100 px-3 py-1 text-xs text-green-700">{flash}</p>}
    </div>,
    window.document.body
  )
}

export default PassageMenu
