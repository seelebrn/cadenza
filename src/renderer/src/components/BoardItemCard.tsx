import { useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { describeBoardItem, MEMBER_CARD_HEIGHT, MEMBER_CARD_WIDTH } from '@shared/boardOps'
import type { BoardItem } from '@shared/types'
import { useT } from '../lib/i18n'

// Single source of truth for a card's rendered size lives in boardOps.ts —
// the cluster auto-layout there needs to know it too, to stack member
// cards without overlapping.
const CARD_WIDTH = MEMBER_CARD_WIDTH
const CARD_HEIGHT = MEMBER_CARD_HEIGHT

interface BoardItemCardProps {
  item: BoardItem
  boardId: string
  x: number
  y: number
  isDragging: boolean
  isSnapping: boolean
  /** Zoomed out far enough that a card's text can't be read anyway: draw
   * it as a plain block in its code's (or note category's) color — the
   * clusters' shape and color then read at a glance instead of a field of
   * grey smudges, and the board renders far less. Dragging still works. */
  simplified?: boolean
  /** realId is passed when a virtual item just materialized, since item.id
   * (a "virtual:..." marker) won't exist in boardItems yet. */
  onStartDrag: (e: React.MouseEvent, realId?: string) => void
}

function BoardItemCard({
  item,
  boardId,
  x,
  y,
  isDragging,
  isSnapping,
  simplified = false,
  onStartDrag
}: BoardItemCardProps): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const removeItemFromBoard = useProjectStore((s) => s.removeItemFromBoard)
  const addItemToBoard = useProjectStore((s) => s.addItemToBoard)
  const deleteCode = useProjectStore((s) => s.deleteCode)
  const deleteNote = useProjectStore((s) => s.deleteNote)
  const setInspectedCodeId = useWorkspaceUiStore((s) => s.setInspectedCodeId)
  const setInspectedNoteId = useWorkspaceUiStore((s) => s.setInspectedNoteId)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)
  const t = useT()

  if (!data) return null
  const description = describeBoardItem(data, item)
  if (!description) return null

  const isVirtual = item.id.startsWith('virtual:')
  // On the default board every code/note always shows (see
  // getVisibleBoardItems) — "remove from board" can't mean anything there
  // (a materialized item's × would just delete its own explicit position,
  // which falls right back to the same auto-placed default spot rather
  // than actually disappearing). So there, × means something more useful
  // instead: delete the code/note from the whole project. A raw quote
  // (segment) has no such whole-project delete to offer, so it keeps the
  // plain "remove from board" behavior even on the default board — which
  // works correctly there since segments are never auto-shown/virtual
  // (see getVisibleBoardItems).
  const isDefaultBoard = data.boards.find((b) => b.id === boardId)?.isDefault ?? false
  const isDeleteFromProject = isDefaultBoard && item.refType !== 'segment'

  if (simplified) {
    const tint = description.color ?? '#94a3b8'
    return (
      <div
        className="absolute cursor-move select-none rounded"
        style={{ left: x, top: y, width: CARD_WIDTH, height: CARD_HEIGHT, backgroundColor: `${tint}66`, border: `2px solid ${tint}` }}
        title={description.label}
        onMouseDown={(e) => {
          if (e.button !== 0) return
          if (isVirtual) onStartDrag(e, addItemToBoard(boardId, item.refType, item.refId, item.x, item.y) ?? undefined)
          else onStartDrag(e)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          if (item.refType === 'code') setInspectedCodeId(item.refId)
          else if (item.refType === 'note') setInspectedNoteId(item.refId)
        }}
        onDragStart={(e) => e.preventDefault()}
      />
    )
  }

  return (
    <div
      className={`group absolute cursor-move select-none rounded border bg-white p-2 text-xs shadow-sm transition-shadow ${
        isSnapping ? 'border-blue-400 ring-2 ring-blue-300' : 'border-slate-300'
      } ${isDragging ? 'shadow-md' : ''}`}
      style={{ left: x, top: y, width: CARD_WIDTH, minHeight: CARD_HEIGHT }}
      onMouseDown={(e) => {
        // Left button only. onMouseDown fires for every button by
        // default — without this check, a right-click (meant only to open
        // the info window below) would *also* start this same drag
        // gesture, which is exactly how right-click could still trigger
        // an accidental link/move: it's not enough for the info window to
        // move to onContextMenu if onMouseDown keeps reacting to every
        // button underneath it.
        if (e.button !== 0) return
        // A virtual (not-yet-persisted) item materializes into a real
        // BoardItem the moment it's touched, so the drag has something
        // real to move.
        if (isVirtual) {
          const realId = addItemToBoard(boardId, item.refType, item.refId, item.x, item.y)
          onStartDrag(e, realId ?? undefined)
        } else {
          onStartDrag(e)
        }
      }}
      // Right-click, not double-click: two cards sitting close together
      // (a common outcome of the auto-layout, or just a tightly-packed
      // cluster) make a double-click ambiguous with two independent single
      // clicks close together in time — since onMouseDown always starts a
      // drag-and-possibly-snap gesture, and even with a few pixels of
      // deadzone before a snap can trigger (see MIN_DRAG_DISTANCE_FOR_SNAP
      // in BoardView.tsx), the first click of an attempted double-click can
      // easily carry enough incidental mouse movement to itself register
      // as a completed drag that lands within snap range of a neighboring
      // card and links the two, before the second click ever arrives.
      // Right-click, now that onMouseDown ignores it (above), never enters
      // that mousedown/drag/snap path at all, so it can't conflict with it.
      onContextMenu={(e) => {
        e.preventDefault()
        if (item.refType === 'code') setInspectedCodeId(item.refId)
        else if (item.refType === 'note') setInspectedNoteId(item.refId)
      }}
      // See ClusterFrame.tsx's identical guard — select-none (above) stops
      // a mousedown-on-text gesture from starting a native text-drag, and
      // this is the backstop in case a selection already existed.
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="mb-1 flex items-center justify-between gap-1">
        <span className="flex items-center gap-1 truncate text-[10px] uppercase text-slate-400">
          {description.color && (
            <span
              className="inline-block h-2 w-2 flex-shrink-0 rounded-full"
              style={{ backgroundColor: description.color }}
            />
          )}
          {description.sublabel === 'quote'
            ? t('quote', 'extrait')
            : description.sublabel === 'note'
              ? t('note', 'note')
              : description.sublabel}
        </span>
        <button
          className="board-export-hide hidden flex-shrink-0 text-slate-300 hover:text-red-500 group-hover:block"
          title={
            isDeleteFromProject
              ? t(
                  `Delete this ${item.refType} from the whole project`,
                  item.refType === 'note' ? 'Supprimer cette note de tout le projet' : 'Supprimer ce code de tout le projet'
                )
              : t('Remove from board', 'Retirer du tableau')
          }
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            if (isDeleteFromProject) setIsConfirmingDelete(true)
            else if (!isVirtual) removeItemFromBoard(item.id)
          }}
        >
          ×
        </button>
      </div>
      <p className="line-clamp-3 text-slate-700">{description.label}</p>

      {isConfirmingDelete && (
        <div
          className="board-export-hide absolute left-0 top-full z-10 mt-1 w-48 rounded border border-red-300 bg-red-50 p-2 text-[10px] text-red-900 shadow-lg"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <p className="mb-1.5">
            {t(
              `Delete "${description.label}" (${item.refType}) from the whole project? This also removes every place it's coded/filed, not just this board.`,
              `Supprimer « ${description.label} » (${item.refType}) de tout le projet ? Tous ses codages et classements disparaissent aussi, pas seulement sur ce tableau.`
            )}
          </p>
          <div className="flex justify-end gap-1.5">
            <button
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
              onClick={() => setIsConfirmingDelete(false)}
            >
              {t('Cancel', 'Annuler')}
            </button>
            <button
              className="rounded bg-red-600 px-1.5 py-0.5 font-medium text-white hover:bg-red-500"
              onClick={() => {
                if (item.refType === 'code') deleteCode(item.refId)
                else if (item.refType === 'note') deleteNote(item.refId)
                setIsConfirmingDelete(false)
              }}
            >
              {t('Delete', 'Supprimer')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default BoardItemCard
