import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { useProjectStore } from '../store/projectStore'
import { useFeatures } from '../lib/methods'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { computeParagraphRuns, type CodingWithSegment } from '@shared/highlightRuns'
import { getParagraphStartOffsets, joinParagraphs } from '@shared/text'
import { resolveSelectionOffsets } from '../lib/selection'
import CaseAttributes from './CaseAttributes'
import { buildCodingMargin, MAX_LANES, type MarginEntry } from '../lib/codingMargin'
import PassageMenu, { type MenuPassage } from './PassageMenu'
import type { NoteCategoryDef } from '@shared/types'
import { wrapParagraph } from '@shared/citation'
import { splitRunsIntoLines } from '../lib/lineRuns'
import { dateLocale, plural, useLanguage, useT } from '../lib/i18n'


// A synthetic id standing in for "the current active span" wherever a real
// Coding/Segment id is expected, so it can ride through the same
// run-splitting logic as real codings and get its own highlight treatment.
const ACTIVE_MARKER = '__active-span__'

// The coding margin's on/off choice is a reading preference, kept on this
// computer like the sidebar width rather than in the project file.
const MARGIN_KEY = 'cadenza.codingMargin'
function readMarginPref(): boolean {
  try {
    return localStorage.getItem(MARGIN_KEY) !== 'off'
  } catch {
    return true
  }
}

// Each margin bar is 3px wide with a 1px gap.
const LANE_WIDTH = 4

// The label column's width, dragged by the handle beside it.
const MARGIN_WIDTH_KEY = 'cadenza.codingMarginWidth'
const MARGIN_WIDTH_DEFAULT = 176
const MARGIN_WIDTH_MIN = 100
const MARGIN_WIDTH_MAX = 420
function clampMarginWidth(width: number): number {
  return Math.round(Math.min(MARGIN_WIDTH_MAX, Math.max(MARGIN_WIDTH_MIN, width)))
}
function readMarginWidth(): number {
  try {
    const raw = Number(localStorage.getItem(MARGIN_WIDTH_KEY))
    return raw > 0 ? clampMarginWidth(raw) : MARGIN_WIDTH_DEFAULT
  } catch {
    return MARGIN_WIDTH_DEFAULT
  }
}
// "Notes in full": each note in the margin with its whole text and its type,
// beside the passage — how an IPA student reads the descriptive, linguistic
// and conceptual comments written on the transcript. A wider margin of its
// own, kept apart from the one-line margin's width.
const NOTES_FULL_KEY = 'cadenza.codingMarginNotesInFull'
const FULL_WIDTH_KEY = 'cadenza.codingMarginFullWidth'
const FULL_WIDTH_DEFAULT = 300
const FULL_WIDTH_MAX = 560
function readNotesInFull(): boolean {
  try {
    return localStorage.getItem(NOTES_FULL_KEY) === 'on'
  } catch {
    return false
  }
}
function readFullMarginWidth(): number {
  try {
    const raw = Number(localStorage.getItem(FULL_WIDTH_KEY))
    return raw > 0 ? Math.round(Math.min(FULL_WIDTH_MAX, Math.max(MARGIN_WIDTH_MIN, raw))) : FULL_WIDTH_DEFAULT
  } catch {
    return FULL_WIDTH_DEFAULT
  }
}
const EMPTY_NOTE_CATEGORIES: NoteCategoryDef[] = []
// The reader's width without the margin (Tailwind max-w-3xl), and what the
// margin adds: labels, bars, and the two 8px gaps.
const READER_WIDTH = 768

/** The vertical extent, in viewport pixels, of characters start..end of a
 * rendered paragraph — its runs' text concatenated is exactly the
 * paragraph's text, so offsets map straight onto the text nodes. */
function textExtent(p: HTMLElement, start: number, end: number): { top: number; bottom: number } | null {
  const walker = window.document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
  let pos = 0
  let startNode: Text | null = null
  let startOffset = 0
  let node: Node | null
  while ((node = walker.nextNode())) {
    const text = node as Text
    const length = text.length
    if (!startNode && start < pos + length) {
      startNode = text
      startOffset = start - pos
    }
    if (startNode && end <= pos + length) {
      const range = window.document.createRange()
      range.setStart(startNode, startOffset)
      range.setEnd(text, end - pos)
      const rects = [...range.getClientRects()].filter((r) => r.width > 0)
      if (rects.length === 0) return null
      return { top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) }
    }
    pos += length
  }
  return null
}

function DocumentReader(): JSX.Element {
  const t = useT()
  const language = useLanguage()
  const documentId = useWorkspaceUiStore((s) => s.selectedDocumentId)
  const document = useProjectStore(
    (s) => s.data?.documents.find((d) => d.id === documentId) ?? null
  )
  const codings = useProjectStore((s) => s.data?.codings ?? [])
  const segments = useProjectStore((s) => s.data?.segments ?? [])
  const codes = useProjectStore((s) => s.data?.codes ?? [])
  const notes = useProjectStore((s) => s.data?.notes ?? [])
  const noteCategories = useProjectStore((s) => s.data?.noteCategories ?? EMPTY_NOTE_CATEGORIES)
  const editParagraph = useProjectStore((s) => s.editParagraph)
  const renameDocument = useProjectStore((s) => s.renameDocument)
  const moveSegment = useProjectStore((s) => s.moveSegment)
  const activeSpan = useWorkspaceUiStore((s) => s.activeSpan)
  const setActiveSpan = useWorkspaceUiStore((s) => s.setActiveSpan)
  const clearActiveSpan = useWorkspaceUiStore((s) => s.clear)
  const setInspectedCodeId = useWorkspaceUiStore((s) => s.setInspectedCodeId)
  const setInspectedNoteId = useWorkspaceUiStore((s) => s.setInspectedNoteId)
  const pendingReveal = useWorkspaceUiStore((s) => s.pendingReveal)
  const consumeReveal = useWorkspaceUiStore((s) => s.consumeReveal)
  const containerRef = useRef<HTMLDivElement>(null)

  const [editingParagraphIndex, setEditingParagraphIndex] = useState<number | null>(null)
  const [draftText, setDraftText] = useState('')
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [showMargin, setShowMargin] = useState(readMarginPref)
  const [lineMarginWidth, setLineMarginWidth] = useState(readMarginWidth)
  const [notesInFull, setNotesInFull] = useState(readNotesInFull)
  const [fullMarginWidth, setFullMarginWidth] = useState(readFullMarginWidth)
  // The width being used and dragged: the one of the current mode.
  const marginWidth = notesInFull ? fullMarginWidth : lineMarginWidth
  const setMarginWidth = (width: number): void =>
    notesInFull
      ? setFullMarginWidth(Math.round(Math.min(FULL_WIDTH_MAX, Math.max(MARGIN_WIDTH_MIN, width))))
      : setLineMarginWidth(clampMarginWidth(width))
  const marginWidthKey = notesInFull ? FULL_WIDTH_KEY : MARGIN_WIDTH_KEY
  // The reader's own width: in a narrow window (half a laptop screen) the
  // margin gives way, never taking more than about a third of the room, so
  // the text isn't squeezed into a column of single words.
  const [readerWidth, setReaderWidth] = useState(0)
  const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null)
  /** Codings/notes under the pointer, in the text or in the margin: their
   * label, bar and passage are emphasized together. */
  const [hovered, setHovered] = useState<string[]>([])
  /** Margin bars' positions, keyed "paragraph:entry", in px from the top
   * of their paragraph's bar column — measured from the rendered text. */
  const [barBoxes, setBarBoxes] = useState<Map<string, { top: number; height: number }>>(new Map())
  const [layoutTick, setLayoutTick] = useState(0)
  /** The passage menu, where it was opened (window coordinates). */
  const [menu, setMenu] = useState<{ passage: MenuPassage; codingIds: string[]; x: number; y: number } | null>(null)
  /** The "Code…" button beside a fresh selection, in px within the reader. */
  const [selectionButton, setSelectionButton] = useState<{ x: number; y: number } | null>(null)
  /** "Adjust the passage": the segment waiting for its new extent. */
  const [adjusting, setAdjusting] = useState<string | null>(null)

  const numbering = useProjectStore((s) => s.data?.numbering ?? 'none')
  const features = useFeatures()
  const setNumbering = useProjectStore((s) => s.setNumbering)
  // Line view: each paragraph's line starts, and the number of its first line.
  const lineStarts = useMemo(() => (document ? document.paragraphs.map((p) => wrapParagraph(p)) : []), [document])
  const lineNumbers = useMemo(() => {
    let next = 1
    return lineStarts.map((starts) => {
      const first = next
      next += starts.length
      return first
    })
  }, [lineStarts])

  const paragraphStartOffsets = useMemo(
    () => (document ? getParagraphStartOffsets(document.paragraphs) : []),
    [document]
  )

  // Real codings on this document, plus (if any) the active span as a fake
  // "coding" so it renders as a highlight too — that's what keeps a fresh
  // selection visually marked after the native browser selection is
  // cleared, and also puts a "you're working on this" outline on an
  // existing coded passage the user clicked to inspect/extend.
  const codingsWithSegments = useMemo<CodingWithSegment[]>(() => {
    if (!document) return []
    const segmentById = new Map(segments.map((s) => [s.id, s]))
    const result: CodingWithSegment[] = []
    for (const coding of codings) {
      const segment = segmentById.get(coding.segmentId)
      if (segment && segment.documentId === document.id) result.push({ coding, segment })
    }
    if (activeSpan && activeSpan.documentId === document.id) {
      result.push({
        coding: { id: ACTIVE_MARKER, segmentId: ACTIVE_MARKER, codeId: ACTIVE_MARKER, createdAt: '' },
        segment: {
          id: ACTIVE_MARKER,
          documentId: document.id,
          start: activeSpan.start,
          end: activeSpan.end,
          text: activeSpan.text
        }
      })
    }
    return result
  }, [codings, segments, document, activeSpan])

  const codeById = useMemo(() => new Map(codes.map((c) => [c.id, c])), [codes])

  const runsByParagraph = useMemo(
    () =>
      document
        ? document.paragraphs.map((paragraph, i) =>
            computeParagraphRuns(paragraph, paragraphStartOffsets[i], codingsWithSegments)
          )
        : [],
    [document, paragraphStartOffsets, codingsWithSegments]
  )

  const margin = useMemo(
    () =>
      document && showMargin
        ? buildCodingMargin(
            document.id,
            paragraphStartOffsets,
            document.paragraphs.map((p) => p.length),
            { codings, segments, codes, notes, noteCategories }
          )
        : [],
    [document, showMargin, paragraphStartOffsets, codings, segments, codes, notes, noteCategories]
  )

  function toggleNotesInFull(): void {
    const next = !notesInFull
    setNotesInFull(next)
    try {
      localStorage.setItem(NOTES_FULL_KEY, next ? 'on' : 'off')
    } catch {
      // Kept for this session only.
    }
  }

  function toggleMargin(): void {
    const next = !showMargin
    setShowMargin(next)
    try {
      localStorage.setItem(MARGIN_KEY, next ? 'on' : 'off')
    } catch {
      // A preference that can't be saved just lasts for this session.
    }
  }

  // Re-measure the bars when the reader's width (so the text's wrapping)
  // changes.
  const hasDocument = document !== null
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver((entries) => {
      setLayoutTick((t) => t + 1)
      const width = entries[entries.length - 1]?.contentRect.width
      if (width) setReaderWidth(width)
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [hasDocument])

  useLayoutEffect(() => {
    const container = containerRef.current
    const boxes = new Map<string, { top: number; height: number }>()
    if (container && showMargin) {
      margin.forEach((paragraphMargin, i) => {
        if (paragraphMargin.bars.length === 0) return
        const p = container.querySelector<HTMLElement>(`[data-paragraph-index="${i}"]`)
        const column = container.querySelector<HTMLElement>(`[data-bars-index="${i}"]`)
        if (!p || !column) return
        const columnTop = column.getBoundingClientRect().top
        for (const bar of paragraphMargin.bars) {
          const extent = textExtent(p, bar.start, bar.end)
          if (extent) boxes.set(`${i}:${bar.key}`, { top: extent.top - columnTop, height: extent.bottom - extent.top })
        }
      })
    }
    setBarBoxes((previous) => {
      if (previous.size === boxes.size) {
        let same = true
        for (const [key, box] of boxes) {
          const old = previous.get(key)
          if (!old || Math.abs(old.top - box.top) > 0.5 || Math.abs(old.height - box.height) > 0.5) {
            same = false
            break
          }
        }
        if (same) return previous
      }
      return boxes
    })
  }, [margin, showMargin, layoutTick, editingParagraphIndex, runsByParagraph])

  const shownMarginWidth =
    readerWidth > 0
      ? Math.min(
          marginWidth,
          Math.max(90, Math.floor((readerWidth - MAX_LANES * LANE_WIDTH - 16) * (notesInFull ? 0.5 : 0.35)))
        )
      : marginWidth

  function startResize(e: ReactPointerEvent<HTMLDivElement>): void {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    resizeRef.current = { startX: e.clientX, startWidth: shownMarginWidth }
  }
  function moveResize(e: ReactPointerEvent<HTMLDivElement>): void {
    const drag = resizeRef.current
    if (drag) setMarginWidth(drag.startWidth + e.clientX - drag.startX)
  }
  function endResize(): void {
    if (!resizeRef.current) return
    resizeRef.current = null
    try {
      localStorage.setItem(marginWidthKey, String(marginWidth))
    } catch {
      // Kept for this session only.
    }
  }

  function selectEntry(entry: MarginEntry): void {
    const { segment } = entry
    setActiveSpan({ documentId: segment.documentId, start: segment.start, end: segment.end, text: segment.text })
  }

  // "Go to passage" from elsewhere: once the document is rendered, bring
  // the passage to the middle of the view — its first highlighted run, or
  // its paragraph if it isn't rendered as highlights (being edited).
  useEffect(() => {
    if (!pendingReveal || !document || !activeSpan || activeSpan.documentId !== document.id) return
    const frame = requestAnimationFrame(() => {
      const container = containerRef.current
      if (!container) return
      let paragraphIndex = 0
      paragraphStartOffsets.forEach((offset, i) => {
        if (offset <= activeSpan.start) paragraphIndex = i
      })
      const target =
        container.querySelector('[data-active-span]') ??
        container.querySelector(`[data-paragraph-index="${paragraphIndex}"]`)
      target?.scrollIntoView({ block: 'center' })
      consumeReveal()
    })
    return () => cancelAnimationFrame(frame)
  }, [pendingReveal, document, activeSpan, paragraphStartOffsets, consumeReveal])

  function handleMouseUp(e: ReactMouseEvent<HTMLDivElement>): void {
    if (!document || editingParagraphIndex !== null) return
    // The second click of a double-click on a coded passage selects a word
    // natively; the double-click opens the passage menu instead.
    if (e.detail > 1 && (e.target as HTMLElement).closest('mark[data-coded]')) {
      window.getSelection()?.removeAllRanges()
      return
    }
    const resolved = resolveSelectionOffsets(paragraphStartOffsets)
    if (!resolved) return
    const text = joinParagraphs(document.paragraphs).slice(resolved.start, resolved.end)
    if (!text.trim()) return
    const span = { documentId: document.id, start: resolved.start, end: resolved.end, text }
    if (adjusting) {
      moveSegment(adjusting, span.documentId, span.start, span.end, span.text)
      setAdjusting(null)
      setActiveSpan(span)
      window.getSelection()?.removeAllRanges()
      return
    }
    // The "Code…" button goes where the selection ends.
    const rects = window.getSelection()?.getRangeAt(0).getClientRects()
    const last = rects && rects.length > 0 ? rects[rects.length - 1] : null
    const box = containerRef.current?.getBoundingClientRect()
    setSelectionButton(last && box ? { x: last.right - box.left, y: last.bottom - box.top } : null)
    setActiveSpan(span)
    // Clear the native browser selection — our own rendered highlight (below)
    // takes over as the persistent visual marker for the active span.
    window.getSelection()?.removeAllRanges()
  }

  function openMenu(passage: MenuPassage, codingIds: string[], x: number, y: number): void {
    window.getSelection()?.removeAllRanges()
    setSelectionButton(null)
    setActiveSpan(passage)
    setMenu({ passage, codingIds, x, y })
  }

  // The selection's button goes once that selection is no longer the one
  // being worked on; Escape cancels an adjustment.
  useEffect(() => {
    if (!activeSpan) setSelectionButton(null)
  }, [activeSpan])
  useEffect(() => {
    if (!adjusting) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setAdjusting(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [adjusting])

  function startEditingParagraph(index: number): void {
    if (!document) return
    setDraftText(document.paragraphs[index])
    setEditingParagraphIndex(index)
  }

  function commitParagraphEdit(): void {
    if (!document || editingParagraphIndex === null) return
    editParagraph(document.id, editingParagraphIndex, draftText)
    setEditingParagraphIndex(null)
  }

  function commitTitle(): void {
    if (!document) return
    const trimmed = titleDraft.trim()
    if (trimmed && trimmed !== document.title) renameDocument(document.id, trimmed)
    setIsEditingTitle(false)
  }

  if (!document) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-400">
        {t('Select a document, or import one to get started.', 'Sélectionnez un document, ou importez-en un pour commencer.')}
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="relative mx-auto px-4 py-8 lg:px-8"
      style={{ maxWidth: showMargin ? READER_WIDTH + shownMarginWidth + MAX_LANES * LANE_WIDTH + 16 : READER_WIDTH }}
      onMouseUp={handleMouseUp}
    >
      {adjusting && (
        <div className="sticky top-2 z-20 mb-3 flex items-center justify-between gap-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-sm">
          <span>{t("Select the passage's new extent in the text — its codes and notes will follow.", 'Sélectionnez la nouvelle étendue du passage dans le texte — ses codes et ses notes suivront.')}</span>
          <button className="shrink-0 font-medium hover:underline" onMouseUp={(e) => e.stopPropagation()} onClick={() => setAdjusting(null)}>
            {t('Cancel (Esc)', 'Annuler (Échap)')}
          </button>
        </div>
      )}
      {selectionButton && activeSpan && !menu && !adjusting && (
        <button
          className="absolute z-20 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 shadow hover:bg-slate-50"
          style={{ left: selectionButton.x, top: selectionButton.y + 4 }}
          title={t('Code this selection, add a note, copy it…', 'Coder cette sélection, ajouter une note, la copier…')}
          onMouseUp={(e) => e.stopPropagation()}
          onClick={(e) => openMenu(activeSpan, [], e.clientX, e.clientY)}
        >
          {features.codes ? t('Code…', 'Coder…') : t('Annotate…', 'Annoter…')}
        </button>
      )}
      {menu && (
        <PassageMenu
          passage={menu.passage}
          codingIds={menu.codingIds}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          onAdjust={(segmentId) => {
            setMenu(null)
            setAdjusting(segmentId)
          }}
        />
      )}
      {isEditingTitle ? (
        <input
          autoFocus
          className="mb-1 w-full rounded border border-slate-300 px-1 text-xl font-semibold"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && commitTitle()}
        />
      ) : (
        <h2
          className="mb-1 text-xl font-semibold"
          onDoubleClick={() => {
            setTitleDraft(document.title)
            setIsEditingTitle(true)
          }}
          title={t('Double-click to rename', 'Double-cliquez pour renommer')}
        >
          {document.title}
        </h2>
      )}
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <p className="text-xs uppercase tracking-wide text-slate-400">
          {document.sourceFormat === 'manual' ? t('typed in', 'saisi') : document.sourceFormat} ·{' '}
          {plural(language, document.paragraphs.length, t('paragraph', 'paragraphe'), t('paragraphs', 'paragraphes'))}{' '}
          · {t('imported', 'importé le')}{' '}
          {new Date(document.importedAt).toLocaleString(dateLocale(language))}
        </p>
        <span className="flex shrink-0 items-center gap-3">
          <select
            className="rounded border border-slate-200 bg-transparent px-1 py-0.5 text-xs text-slate-500"
            title={t(
              'Number the paragraphs or the lines — quotes are then cited that way in copies and exports',
              'Numéroter les paragraphes ou les lignes — les extraits sont alors cités ainsi dans les copies et les exports'
            )}
            value={numbering}
            onChange={(e) => setNumbering(e.target.value as 'none' | 'paragraph' | 'line')}
          >
            <option value="none">{t('No numbers', 'Sans numéros')}</option>
            <option value="paragraph">{t('¶ numbers', 'Numéros de §')}</option>
            <option value="line">{t('Line numbers', 'Numéros de ligne')}</option>
          </select>
          {showMargin && (
            <button
              className="text-xs text-slate-500 hover:text-slate-800 hover:underline"
              onClick={toggleNotesInFull}
              title={
                notesInFull
                  ? t('Show each note on one line again', 'Afficher de nouveau chaque note sur une ligne')
                  : t(
                      'Show each note in full in the margin, with its type — to read your exploratory comments beside the text',
                      'Afficher chaque note en entier dans la marge, avec son type — pour lire vos commentaires exploratoires à côté du texte'
                    )
              }
            >
              {notesInFull ? t('Notes on one line', 'Notes sur une ligne') : t('Notes in full', 'Notes en entier')}
            </button>
          )}
          <button
            className="text-xs text-slate-500 hover:text-slate-800 hover:underline"
            onClick={toggleMargin}
            title={t(
              'The codes and notes on each paragraph, in a column beside the text',
              'Les codes et les notes de chaque paragraphe, dans une colonne à côté du texte'
            )}
          >
            {showMargin
              ? t('Hide coding margin', 'Masquer la marge de codage')
              : t('Show coding margin', 'Afficher la marge de codage')}
          </button>
        </span>
      </div>
      <CaseAttributes documentId={document.id} />
      <div className="relative space-y-4 text-sm leading-relaxed text-slate-800">
        {showMargin && (
          <div
            className="group/resize absolute bottom-0 top-0 z-10 w-2 cursor-col-resize"
            style={{ left: shownMarginWidth }}
            title={t('Drag to widen or narrow the margin', 'Faites glisser pour élargir ou rétrécir la marge')}
            onPointerDown={startResize}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            onMouseUp={(e) => e.stopPropagation()}
            onDoubleClick={() => {
              setMarginWidth(notesInFull ? FULL_WIDTH_DEFAULT : MARGIN_WIDTH_DEFAULT)
              try {
                localStorage.removeItem(marginWidthKey)
              } catch {
                // Nothing saved to clear.
              }
            }}
          >
            <div className="mx-auto h-full w-px bg-transparent group-hover/resize:bg-slate-300" />
          </div>
        )}
        {document.paragraphs.map((paragraph, i) => {
          if (editingParagraphIndex === i) {
            const paragraphStart = paragraphStartOffsets[i]
            const paragraphEnd = paragraphStart + paragraph.length
            const hasCodedContent = segments.some(
              (s) => s.documentId === document.id && s.start < paragraphEnd && s.end > paragraphStart
            )
            return (
              <div key={i} className="rounded border border-slate-300 bg-slate-50 p-2">
                {hasCodedContent && (
                  <p className="mb-1 text-xs text-amber-700">
                    {t(
                      'This paragraph has coded/annotated passages — their verbatim quotes are kept, but edits here may shift where they highlight.',
                      'Ce paragraphe contient des passages codés ou annotés — leurs extraits verbatim sont conservés, mais vos modifications peuvent décaler leur surlignage.'
                    )}
                  </p>
                )}
                <textarea
                  autoFocus
                  className="w-full rounded border border-slate-300 p-2 text-sm leading-relaxed"
                  rows={Math.max(3, Math.ceil(draftText.length / 80))}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                />
                <div className="mt-1 flex justify-end gap-2 text-xs">
                  <button className="text-slate-500 hover:underline" onClick={() => setEditingParagraphIndex(null)}>
                    {t('Cancel', 'Annuler')}
                  </button>
                  <button className="font-medium text-slate-900 hover:underline" onClick={commitParagraphEdit}>
                    {t('Save', 'Enregistrer')}
                  </button>
                </div>
              </div>
            )
          }

          const runs = runsByParagraph[i]
          const paragraphMargin = margin[i]
          const renderRun = (run: (typeof runs)[number], runIndex: string | number): JSX.Element => {
            const isActive = run.codingIds.includes(ACTIVE_MARKER)
            const realCodingIds = run.codingIds.filter((id) => id !== ACTIVE_MARKER)

            if (realCodingIds.length === 0 && !isActive) {
              return <span key={runIndex}>{run.text}</span>
            }

            const primaryEntry =
              realCodingIds.length > 0
                ? codingsWithSegments.find((c) => c.coding.id === realCodingIds[0])
                : undefined
            const color = primaryEntry ? codeById.get(primaryEntry.coding.codeId)?.color : undefined
            const hoveredId = realCodingIds.find((id) => hovered.includes(id))
            const hoveredColor = hoveredId
              ? codeById.get(codingsWithSegments.find((c) => c.coding.id === hoveredId)?.coding.codeId ?? '')?.color
              : undefined
            const title =
              realCodingIds.length > 0
                ? realCodingIds
                    .map((id) => {
                      const c = codingsWithSegments.find((cs) => cs.coding.id === id)
                      return c ? codeById.get(c.coding.codeId)?.name : undefined
                    })
                    .filter(Boolean)
                    .join(', ') +
                  t(
                    ' — double-click for the menu (add, remove, note…), right-click to open the code',
                    ' — double-clic pour le menu (ajouter, retirer, note…), clic droit pour ouvrir le code'
                  )
                : t('Click to add codes/items/notes — click again to cancel', 'Cliquez pour ajouter des codes, items ou notes — cliquez à nouveau pour annuler')

            return (
              <mark
                key={runIndex}
                data-active-span={isActive || undefined}
                data-coded={primaryEntry ? true : undefined}
                style={{
                  backgroundColor: color ? `${color}55` : isActive ? '#fde68a80' : undefined,
                  ...(hoveredColor && !isActive ? { outline: `2px solid ${hoveredColor}`, outlineOffset: 1 } : {})
                }}
                onMouseEnter={() => realCodingIds.length > 0 && setHovered(realCodingIds)}
                onMouseLeave={() => realCodingIds.length > 0 && setHovered([])}
                className={`cursor-pointer rounded-sm ${
                  isActive ? 'outline-dashed outline-2 outline-amber-500 outline-offset-1' : ''
                }`}
                title={title}
                onClick={(e) => {
                  e.stopPropagation()
                  setSelectionButton(null)
                  if (primaryEntry) {
                    // Re-activate this exact segment: shows what's already
                    // on it (via the codebook/notes panels) *and* re-arms
                    // Apply/note actions so more can be added to it.
                    const { segment } = primaryEntry
                    setActiveSpan({
                      documentId: segment.documentId,
                      start: segment.start,
                      end: segment.end,
                      text: segment.text
                    })
                  } else if (isActive) {
                    clearActiveSpan()
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  // The menu acts on the run's first passage (the one
                  // whose color shows) and lists every code on the spot.
                  if (primaryEntry) openMenu(primaryEntry.segment, realCodingIds, e.clientX, e.clientY)
                }}
                // Right-click opens the code, as on the board.
                onContextMenu={(e) => {
                  if (!primaryEntry) return
                  e.preventDefault()
                  e.stopPropagation()
                  setInspectedCodeId(primaryEntry.coding.codeId)
                }}
              >
                {run.text}
              </mark>
            )
          }
          return (
            <div key={i} className={`group relative pr-6 ${showMargin ? 'flex gap-2' : ''}`}>
              {showMargin && paragraphMargin && (
                <>
                  <div
                    data-margin-labels
                    className="shrink-0 space-y-0.5 pt-0.5"
                    style={{ width: shownMarginWidth }}
                    onMouseUp={(e) => e.stopPropagation()}
                  >
                    {paragraphMargin.labels.map((entry) => {
                      const isHovered = hovered.includes(entry.key)
                      return (
                        <button
                          key={entry.key}
                          className={`flex w-full gap-1 rounded-sm px-0.5 text-left text-[11px] leading-snug ${
                            notesInFull && entry.note ? 'mb-1 items-start' : 'items-center'
                          } ${
                            isHovered ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-600'
                          } ${entry.kind === 'note' ? 'italic' : ''}`}
                          title={
                            entry.kind === 'code'
                              ? t(
                                  `${entry.label} — click to select the passage, double-click for its menu, right-click to open the code`,
                                  `${entry.label} — cliquez pour sélectionner le passage, double-cliquez pour son menu, clic droit pour ouvrir le code`
                                )
                              : t(
                                  `Note: ${entry.label} — click to select its passage, double-click for the passage's menu (experiential statement, answer, code…), right-click to open the note`,
                                  `Note : ${entry.label} — cliquez pour sélectionner son passage, double-cliquez pour le menu du passage (énoncé expérientiel, réponse, code…), clic droit pour ouvrir la note`
                                )
                          }
                          onMouseEnter={() => setHovered([entry.key])}
                          onMouseLeave={() => setHovered([])}
                          // A note's name works as a code's: a passage with only
                          // notes on it (IPA's exploratory notes) isn't highlighted
                          // in the text, so its menu — where an experiential
                          // statement is drawn from those notes — opens from here.
                          onClick={() => selectEntry(entry)}
                          onDoubleClick={(e) =>
                            openMenu(entry.segment, entry.kind === 'code' ? [entry.key] : [], e.clientX, e.clientY)
                          }
                          // Right-click opens the code or note, as on the board.
                          onContextMenu={(e) => {
                            e.preventDefault()
                            if (entry.kind === 'code') setInspectedCodeId(entry.refId)
                            else setInspectedNoteId(entry.refId)
                          }}
                        >
                          {entry.kind === 'code' ? (
                            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: entry.color }} />
                          ) : notesInFull && entry.note ? null : (
                            <span className="shrink-0 not-italic" style={{ color: entry.color }}>
                              ✎
                            </span>
                          )}
                          {notesInFull && entry.note ? (
                            <span className="block min-w-0 flex-1 border-l-2 py-0.5 pl-1.5 not-italic" style={{ borderColor: entry.color }}>
                              {entry.note.categoryName && (
                                <span className="block text-[10px] font-semibold uppercase tracking-wide" style={{ color: entry.color }}>
                                  {entry.note.categoryName}
                                </span>
                              )}
                              {entry.note.question && (
                                <span className="block whitespace-pre-wrap font-medium text-slate-800">{entry.note.question}</span>
                              )}
                              <span className="block whitespace-pre-wrap text-slate-700">{entry.note.text}</span>
                              {entry.note.sources && entry.note.sources.length > 0 && (
                                <span className="block text-[10px] text-slate-400">
                                  ← {t('from', 'tiré de')} {entry.note.sources.join(', ')}
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="truncate">{entry.label}</span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                  <div data-bars-index={i} className="relative shrink-0" style={{ width: MAX_LANES * LANE_WIDTH }}>
                    {paragraphMargin.bars.map((bar) => {
                      const box = barBoxes.get(`${i}:${bar.key}`)
                      if (!box) return null
                      const isHovered = hovered.includes(bar.key)
                      return (
                        <div
                          key={bar.key}
                          className="absolute rounded-full"
                          style={{
                            top: box.top,
                            height: box.height,
                            left: bar.lane * LANE_WIDTH,
                            width: isHovered ? 4 : 3,
                            opacity: hovered.length === 0 || isHovered ? 0.9 : 0.35,
                            // A note's bar is dotted, a code's solid.
                            background:
                              bar.kind === 'note'
                                ? `repeating-linear-gradient(${bar.color} 0 4px, transparent 4px 7px)`
                                : bar.color
                          }}
                        />
                      )
                    })}
                  </div>
                </>
              )}
              <p
                data-paragraph-index={i}
                data-number={numbering === 'paragraph' ? `§${i + 1}` : undefined}
                className={`${showMargin ? 'min-w-0 flex-1' : ''} ${
                  numbering === 'none'
                    ? ''
                    : `relative pl-10 before:absolute before:left-0 before:top-0.5 before:text-[10px] before:text-slate-400 before:content-[attr(data-number)] ${
                        // Room for a whole numbered line (LINE_WIDTH characters).
                        numbering === 'line' ? 'min-w-[30rem]' : ''
                      }`
                }`}
              >
                {numbering === 'line'
                  ? splitRunsIntoLines(runs, lineStarts[i]).map((line, lineIndex) => (
                      <span
                        key={lineIndex}
                        data-line={lineNumbers[i] + lineIndex}
                        className="relative block before:absolute before:-left-10 before:top-0.5 before:w-8 before:text-right before:text-[10px] before:text-slate-400 before:content-[attr(data-line)]"
                      >
                        {line.map((run, k) => renderRun(run, `${lineIndex}-${k}`))}
                      </span>
                    ))
                  : runs.map((run, runIndex) => renderRun(run, runIndex))}
              </p>
              <button
                className="absolute right-0 top-0 hidden text-xs text-slate-300 hover:text-slate-600 group-hover:block"
                title={t("Edit this paragraph's text", 'Modifier le texte de ce paragraphe')}
                onClick={() => startEditingParagraph(i)}
              >
                ✎
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default DocumentReader
