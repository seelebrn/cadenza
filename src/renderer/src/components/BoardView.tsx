import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import {
  boxExitPoint,
  CLUSTER_HEADER_HEIGHT,
  CLUSTER_NEST_PADDING,
  computeAccommodatingSize,
  computeClusterLinkPath,
  computeGridPosition,
  describeBoardItem,
  findAlignmentSnap,
  findDistributionSnap,
  findNestTarget,
  findPointerSnapTarget,
  getClusterMemberItems,
  getDefaultBoardId,
  getLinkedGroup,
  getVisibleBoardClusters,
  getVisibleBoardItems,
  getStructuralNestingEdges,
  getVisibleClusterLinks,
  MEMBER_CARD_HEIGHT,
  MEMBER_CARD_WIDTH,
  resolveGroupClusterReassignment,
  resolveResizeEnclosure,
  resolveResizeExclusion
} from '@shared/boardOps'
import type { AlignmentGuide, DistributionGuide } from '@shared/boardOps'
import { getCategoryDepth, getDescendantCategoryIds } from '@shared/categoryOps'
import type { BoardCluster, BoardItem, CategoryKind } from '@shared/types'
import BoardItemCard from './BoardItemCard'
import type { DragState, Position } from './boardDragTypes'
import { MAP_ZOOM, MIN_CLUSTER_HEIGHT, MIN_CLUSTER_WIDTH, OVERVIEW_LABEL_ZOOM, SIMPLIFIED_CARD_ZOOM } from './boardLayoutConstants'
import BoardPlanView from './BoardPlanView'
import ClusterFrame from './ClusterFrame'
import { normalizeForFilter } from '../lib/noteFilter'
import { layoutOverviewLabels, OVERVIEW_LINE_HEIGHT, OVERVIEW_PAD_X, OVERVIEW_PAD_Y } from '../lib/overviewLabels'
import { plural, useLanguage, useT } from '../lib/i18n'
import { useFeatures } from '../lib/methods'
import { isStatementCategory } from '@shared/ipaStatements'

// On by default: in IPA, the board is where statements become themes.
const STATEMENTS_ONLY_KEY = 'cadenza.boardStatementsOnly'
function readStatementsOnly(): boolean {
  try {
    return localStorage.getItem(STATEMENTS_ONLY_KEY) !== 'off'
  } catch {
    return true
  }
}
import type { UiLanguage } from '../lib/i18n'

/** On-screen width of a string in the board's overview-name font, cached:
 * the names are re-laid out on every zoom step. */
const measureCache = new Map<string, number>()
let measureContext: CanvasRenderingContext2D | null = null
function measureOverviewText(text: string, fontPx: number): number {
  const key = `${fontPx}|${text}`
  const cached = measureCache.get(key)
  if (cached !== undefined) return cached
  if (!measureContext) measureContext = document.createElement('canvas').getContext('2d')
  let width = text.length * fontPx * 0.6
  if (measureContext) {
    measureContext.font = `600 ${fontPx}px ${getComputedStyle(document.body).fontFamily}`
    width = measureContext.measureText(text).width
  }
  if (measureCache.size > 20000) measureCache.clear()
  measureCache.set(key, width)
  return width
}

function countLabel(language: UiLanguage, count: number, noun: string): string {
  return count ? plural(language, count, noun, `${noun}s`) : ''
}

// Single source of truth for a card's rendered size lives in boardOps.ts —
// the cluster auto-layout there needs to know it too, to stack member
// cards without overlapping.
const CARD_WIDTH = MEMBER_CARD_WIDTH
const CARD_HEIGHT = MEMBER_CARD_HEIGHT
const DEFAULT_CLUSTER_WIDTH = 280
const DEFAULT_CLUSTER_HEIGHT = 200
const CANVAS_WIDTH = 2400
const CANVAS_HEIGHT = 1600
const PALETTE = ['#8b5cf6', '#3b82f6', '#22c55e', '#f97316', '#ef4444', '#14b8a6', '#eab308', '#ec4899']

// Low enough for Fit view to show a board of a thousand cards whole; below
// SIMPLIFIED_CARD_ZOOM and OVERVIEW_LABEL_ZOOM the board switches to a
// readable overview (colored blocks, large cluster names).
const MIN_ZOOM = 0.05
const MAX_ZOOM = 2.5
const ZOOM_WHEEL_SENSITIVITY = 0.0015
// Empty margin left around everything when "Fit view" zooms to show it all.
const FIT_VIEW_PADDING = 60
// Linking is an explicit gesture: hold Shift while dragging a card (live —
// pressing it partway through a drag works) and the card under the pointer,
// or the nearest one within this many *screen* pixels of it, is the link
// target (findPointerSnapTarget); release Shift and the drop is a plain
// move. Snapping used to be automatic for any drag ending near another
// card, which linked as a side effect of placement. It also used to pick
// the target by center-to-center distance (70px), which with wide, short
// cards could reach the card below but never the one beside.
const SNAP_POINTER_REACH = 16
// How far an already-linked pair must be dragged apart to sever automatically.
const UNLINK_DISTANCE = 200
// The snap lookup itself has no minimum drag distance — without this, a
// card picked up with the pointer already over a neighbor (common in the
// default board's auto-packed grid layout) snaps to it the instant
// it's grabbed, before the mouse has moved at all: it visibly jumps on a
// plain (Shift+)click, and — since handleMouseUp runs the exact same check
// against the final (here, zero) delta — a click with no drag at all could
// commit that snap as a real position change and a new link the user never
// meant to create. Gating both the live preview and the commit on having
// moved at least this many canvas pixels since mousedown keeps snapping for
// an actual drag gesture while treating a plain click as a no-op.
const MIN_DRAG_DISTANCE_FOR_SNAP = 4
// Smart-guide accent — deliberately not any cluster's own color (which
// already means something else, e.g. a nest-target highlight) and not the
// enclosed-by-resize blue, so an alignment/distribution guide always reads
// the same regardless of which clusters happen to be involved.
const GUIDE_COLOR = '#ec4899'

function nextColor(count: number): string {
  return PALETTE[count % PALETTE.length]
}

interface ClusterMoveSnap {
  dx: number
  dy: number
  alignmentGuides: AlignmentGuide[]
  distributionGuides: DistributionGuide[]
}

/**
 * PowerPoint/Figma-style smart guides for dragging a cluster: snaps the
 * tentative (dx, dy) to line up with another cluster's edge/center first
 * (findAlignmentSnap), then — only for whichever axis alignment didn't
 * already claim — to sit exactly midway between two others that already
 * roughly straddle it (findDistributionSnap). A plain function rather than
 * a hook so it can be called identically from the live-drag preview
 * (fed the in-progress liveDelta) and from handleMouseUp (fed the final
 * delta) — the same "recompute fresh at drop time against the same logic
 * that drove the live highlight" pattern already used for nest-targets and
 * resize-enclosure elsewhere in this file, so what you see while dragging
 * is exactly what you get on release.
 */
function computeClusterMoveSnap(
  state: { startX: number; startY: number; startWidth: number; startHeight: number; groupClusterIds: string[] },
  dx: number,
  dy: number,
  allClusters: BoardCluster[]
): ClusterMoveSnap {
  const size = { width: state.startWidth, height: state.startHeight }
  const others = allClusters.filter((c) => !state.groupClusterIds.includes(c.id))
  const aligned = findAlignmentSnap(state.startX + dx, state.startY + dy, size, others)
  let x = aligned.x
  let y = aligned.y
  const hasX = aligned.guides.some((g) => g.axis === 'x')
  const hasY = aligned.guides.some((g) => g.axis === 'y')

  const distributionGuides: DistributionGuide[] = []
  if (!hasX || !hasY) {
    const distributed = findDistributionSnap(x, y, size, others)
    if (!hasX) {
      const xGuide = distributed.guides.find((g) => g.axis === 'x')
      if (xGuide) {
        x = distributed.x
        distributionGuides.push(xGuide)
      }
    }
    if (!hasY) {
      const yGuide = distributed.guides.find((g) => g.axis === 'y')
      if (yGuide) {
        y = distributed.y
        distributionGuides.push(yGuide)
      }
    }
  }

  return { dx: x - state.startX, dy: y - state.startY, alignmentGuides: aligned.guides, distributionGuides }
}

function BoardView(): JSX.Element {
  const features = useFeatures()
  const [statementsOnlyChoice, setStatementsOnlyChoice] = useState(readStatementsOnly)
  const data = useProjectStore((s) => s.data)
  const createBoard = useProjectStore((s) => s.createBoard)
  const deleteBoard = useProjectStore((s) => s.deleteBoard)
  const createClusterForCategory = useProjectStore((s) => s.createClusterForCategory)
  const createClusterWithNewCategory = useProjectStore((s) => s.createClusterWithNewCategory)
  const createCategory = useProjectStore((s) => s.createCategory)
  const addItemToBoard = useProjectStore((s) => s.addItemToBoard)
  const addAllCodesToBoard = useProjectStore((s) => s.addAllCodesToBoard)
  const addAllNotesToBoard = useProjectStore((s) => s.addAllNotesToBoard)
  const addAllClustersToBoard = useProjectStore((s) => s.addAllClustersToBoard)
  const setClusterLinkStyle = useProjectStore((s) => s.setClusterLinkStyle)
  const setClusterFrameSize = useProjectStore((s) => s.setClusterFrameSize)
  const moveItem = useProjectStore((s) => s.moveItem)
  const moveCluster = useProjectStore((s) => s.moveCluster)
  const resizeCluster = useProjectStore((s) => s.resizeCluster)
  const ensureClusterShape = useProjectStore((s) => s.ensureClusterShape)
  const materializeChildClusters = useProjectStore((s) => s.materializeChildClusters)
  const renestClustersCleanly = useProjectStore((s) => s.renestClustersCleanly)
  const resolveSiblingOverlaps = useProjectStore((s) => s.resolveSiblingOverlaps)
  const resolveItemOverlaps = useProjectStore((s) => s.resolveItemOverlaps)
  const detachClustersFrom = useProjectStore((s) => s.detachClustersFrom)
  const growClusterToFitOwnMembers = useProjectStore((s) => s.growClusterToFitOwnMembers)
  const growAncestorClustersToFit = useProjectStore((s) => s.growAncestorClustersToFit)
  const reassignRefCategoryMembership = useProjectStore((s) => s.reassignRefCategoryMembership)
  const reparentCategory = useProjectStore((s) => s.reparentCategory)
  const linkItemsAction = useProjectStore((s) => s.linkItems)
  const unlinkItemsAction = useProjectStore((s) => s.unlinkItems)
  const resetBoardLayout = useProjectStore((s) => s.resetBoardLayout)
  const withBatch = useProjectStore((s) => s.withBatch)
  const undo = useProjectStore((s) => s.undo)
  const showOnBoard = useProjectStore((s) => s.showOnBoard)
  const createClusterLink = useProjectStore((s) => s.createClusterLink)
  const deleteClusterLink = useProjectStore((s) => s.deleteClusterLink)
  const applyTreeLayout = useProjectStore((s) => s.applyTreeLayout)
  const applyRadialLayout = useProjectStore((s) => s.applyRadialLayout)
  const t = useT()
  const language = useLanguage()

  const selectedBoardId = useWorkspaceUiStore((s) => s.selectedBoardId)
  const setSelectedBoardId = useWorkspaceUiStore((s) => s.setSelectedBoardId)

  const [newBoardName, setNewBoardName] = useState('')
  // A plain inline confirmation bar rather than window.confirm() — the
  // exact same category of native-dialog issue already found with
  // window.prompt() (see the cluster-link labeling fix) is the leading
  // suspect for a reported "board delete, then the New board input won't
  // take focus for close to a minute" freeze: no timer in this codebase
  // accounts for that delay, and the layout computation this project's
  // size actually needs is sub-millisecond, so a native dialog's
  // known Windows/Electron focus-restoration quirks are the most likely
  // explanation even without being able to reproduce it interactively.
  const [confirmingDeleteBoard, setConfirmingDeleteBoard] = useState(false)
  const [codeToAdd, setCodeToAdd] = useState('')
  const [noteToAdd, setNoteToAdd] = useState('')
  const [categoryToPlace, setCategoryToPlace] = useState('')
  const [newClusterName, setNewClusterName] = useState('')
  const [newClusterKind, setNewClusterKind] = useState<CategoryKind>('theme')
  const [dragState, setDragState] = useState<DragState | null>(null)
  // shiftKey rides along with the pointer delta: snap-linking is an
  // explicit, held-modifier gesture (see SNAP_POINTER_REACH), and it's read
  // live from each pointer event rather than once at mousedown, so Shift
  // can be pressed (or released) partway through a drag and the snap
  // preview follows immediately.
  const [liveDelta, setLiveDelta] = useState({ dx: 0, dy: 0, shiftKey: false })
  const [zoom, setZoom] = useState(1)
  // Height, in canvas units, of the band around a cluster's header that
  // counts as "on the header" when aiming a dropped cluster at it — the
  // header's contents are counter-scaled when zoomed out (same factor as
  // ClusterFrame's labelScale), so the band grows with them.
  const headerReach = CLUSTER_HEADER_HEIGHT * Math.min(3.5, Math.max(1, 1 / zoom))
  // Thematic-map cluster links: link mode replaces the normal drag gesture
  // (see ClusterFrame's onPick) rather than racing it, since dragging one
  // cluster onto another already means "nest it". Directed defaults on
  // (an arrow) since a named relationship — "shapes", "contrasts with" —
  // usually reads one way; toggled off for a plain undirected line.
  const [linkMode, setLinkMode] = useState(false)
  const [linkDirected, setLinkDirected] = useState(true)
  const [linkFromCategoryId, setLinkFromCategoryId] = useState<string | null>(null)
  // Both endpoints picked, waiting on a label — a plain inline input rather
  // than window.prompt(), which Electron's renderer doesn't implement
  // (unlike alert()/confirm(), which do work): it returns null immediately
  // with no dialog ever shown, which is why the second click looked like it
  // did nothing at all.
  const [linkPendingTarget, setLinkPendingTarget] = useState<{ from: string; to: string } | null>(null)
  const [linkLabelDraft, setLinkLabelDraft] = useState('')
  // Thematic-map "focus" — hovering a cluster's header dims every other
  // cluster and cluster link, leaving just that one and whatever it's
  // directly connected to at full opacity. Purely a hover preview (no
  // click-to-pin yet): the header's mousedown already starts a move-drag,
  // and reliably telling a plain click from the start of a drag on the
  // same gesture would need its own tracking, so this stays hover-only for
  // now. Scoped to clusters and cluster links, not item cards underneath —
  // the busiest case (the default board, every code/note always visible)
  // is also the one where dimming hundreds of cards would fight the
  // existing containment-based readability rather than help it.
  const [focusedCategoryId, setFocusedCategoryId] = useState<string | null>(null)

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  // The actual content layer (holds every cluster/item, sized to the full
  // fixed canvas and zoom-transformed) — captured directly for "Export as
  // PDF" rather than trying to reconstruct the same DOM from React state a
  // second time, so the export can never visually drift from what's
  // actually on screen.
  const canvasRef = useRef<HTMLDivElement>(null)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  /** The zoom the overview decisions (simplified cards, large cluster names)
   * are made at: the real one, except while a PDF export renders the board
   * at full detail. */
  const detailZoom = isExportingPdf ? 1 : zoom
  const isMapMode = detailZoom < MAP_ZOOM
  // The board's how-to paragraph, folded away behind a "?" by default —
  // it took a few lines of every board view, zoomed in or out.
  const [isHelpOpen, setIsHelpOpen] = useState(false)
  // A dismissible inline banner rather than window.alert() — same native-
  // dialog focus-restoration quirk as confirmingDeleteBoard above, even
  // though this one doesn't gate anything: an alert() closing can leave
  // every text field unresponsive for a minute or so just the same.
  const [exportMessage, setExportMessage] = useState<string | null>(null)
  // "Find on board": the toolbar's search box, and the ring drawn for a
  // moment around whatever was just brought into view (found here, or
  // asked for from elsewhere via the store's boardFocus).
  // "Plan": the board's clusters alone, as a map (BoardPlanView).
  const [isPlanView, setIsPlanView] = useState(false)
  const requestBoardFocus = useWorkspaceUiStore((s) => s.requestBoardFocus)
  const [findQuery, setFindQuery] = useState('')
  const findInputRef = useRef<HTMLInputElement>(null)
  const [highlightBox, setHighlightBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const highlightTimerRef = useRef<number | null>(null)
  const boardFocus = useWorkspaceUiStore((s) => s.boardFocus)
  // On a board opened for one cluster, a card dropped outside every frame
  // leaves its cluster project-wide — the same rule as on the main board,
  // but here the branch's frame fills the view, so that's easy to do
  // without meaning to and impossible to see from this board. This notice
  // says so, with Undo and a jump to the card on the main board.
  const [unfiledNotice, setUnfiledNotice] = useState<Array<{ refType: 'code' | 'note'; refId: string; label: string }> | null>(null)
  useEffect(() => setUnfiledNotice(null), [selectedBoardId])
  const consumeBoardFocus = useWorkspaceUiStore((s) => s.consumeBoardFocus)
  // Same reasoning as confirmingDeleteBoard/exportMessage above.
  const [confirmingResetLayout, setConfirmingResetLayout] = useState(false)
  const pendingZoomAnchorRef = useRef<{
    contentX: number
    contentY: number
    offsetX: number
    offsetY: number
  } | null>(null)

  const boards = data?.boards ?? []
  const categories = data?.categories ?? []
  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  // Re-selects the default board whenever selectedBoardId is empty OR
  // doesn't match any board that actually exists in this project. That
  // second case matters: without it, a stale id (left over from a
  // different/earlier project, since nothing used to reset this on
  // project switch) would make currentBoard resolve to null while the
  // canvas kept rendering anyway — every "add" appeared to silently do
  // nothing, because nothing was ever going to match a nonexistent board.
  useEffect(() => {
    if (boards.length === 0) return
    const isValid = selectedBoardId !== null && boards.some((b) => b.id === selectedBoardId)
    if (!isValid) setSelectedBoardId(getDefaultBoardId(boards))
  }, [selectedBoardId, boards, setSelectedBoardId])

  // A cluster picked as a link's "from" end only makes sense on the board
  // it was picked on — switching boards (or leaving link mode) drops it,
  // rather than silently carrying a stale pick over to a different board's
  // clusters.
  useEffect(() => {
    setLinkFromCategoryId(null)
  }, [selectedBoardId, linkMode])

  // A pending "delete this board" confirmation only makes sense for the
  // board it was raised on.
  useEffect(() => {
    setConfirmingDeleteBoard(false)
  }, [selectedBoardId])

  const currentBoard = boards.find((b) => b.id === selectedBoardId) ?? null
  useEffect(() => setIsPlanView(false), [selectedBoardId])
  const explicitClusters = data?.boardClusters.filter((c) => c.boardId === selectedBoardId) ?? []
  const links = data?.boardLinks.filter((l) => l.boardId === selectedBoardId) ?? []
  const explicitItems = data?.boardItems.filter((i) => i.boardId === selectedBoardId) ?? []

  // A category created anywhere (the Workspace codebook tab, Analysis >
  // Clusters, or this board) has no board shape until something places one
  // — same reasoning as items below: on the default board, every category
  // shows as a cluster frame automatically, stacked so auto-placed clusters
  // never overlap each other, materializing into a real BoardCluster only
  // once actually touched (moved/resized/dropped into), so creating a
  // cluster in the Workspace is visible here immediately without an extra
  // "place it" step. Computed before `items` since a clustered code/note is
  // positioned relative to its cluster's resolved box.
  const clusters = useMemo<BoardCluster[]>(() => {
    if (!data || !currentBoard) return []
    const visible = getVisibleBoardClusters(currentBoard, explicitClusters, data.categories)
    // Painted ancestor-first (shallowest depth first) regardless of
    // creation order — plain DOM order otherwise decides which frame is
    // on top, so a superordinate cluster created *after* the one nested
    // into it would render over it and swallow every click on the shared
    // area, making the nested cluster's own controls unreachable.
    return [...visible].sort(
      (a, b) => getCategoryDepth(data.categories, a.categoryId) - getCategoryDepth(data.categories, b.categoryId)
    )
  }, [data, currentBoard, explicitClusters])

  // IPA: the board can show experiential statements alone, without the
  // exploratory notes they are drawn from (filtered before placing, so the
  // hidden notes leave no gaps).
  const statementTypeIds = useMemo(
    () => new Set((data?.noteCategories ?? []).filter(isStatementCategory).map((c) => c.id)),
    [data?.noteCategories]
  )
  const canShowStatementsOnly = features.ipa && statementTypeIds.size > 0
  const statementsOnly = canShowStatementsOnly && statementsOnlyChoice
  const items = useMemo<BoardItem[]>(() => {
    if (!data || !currentBoard) return []
    const isStatement = (noteId: string): boolean => {
      const type = data.notes.find((n) => n.id === noteId)?.noteCategoryId
      return type !== null && type !== undefined && statementTypeIds.has(type)
    }
    // "Statements only" means just that: no exploratory notes, and no codes
    // either (a project switched to IPA keeps its codes, hidden elsewhere).
    const notes = statementsOnly ? data.notes.filter((n) => isStatement(n.id)) : data.notes
    const codes = statementsOnly ? [] : data.codes
    const explicit = statementsOnly
      ? explicitItems.filter((i) => (i.refType === 'note' ? isStatement(i.refId) : i.refType !== 'code'))
      : explicitItems
    return getVisibleBoardItems(currentBoard, explicit, codes, notes, data.categories, clusters, links)
  }, [data, currentBoard, explicitItems, clusters, links, statementsOnly, statementTypeIds])

  // Map mode (below MAP_ZOOM): the cards filed in a cluster on this board
  // are not drawn — the cluster's fill and its name's counts stand for them.
  const clusteredItemIds = useMemo(() => {
    const ids = new Set<string>()
    if (!isMapMode) return ids
    for (const cluster of clusters) {
      const category = categoriesById.get(cluster.categoryId)
      if (category) for (const item of getClusterMemberItems(items, category)) ids.add(item.id)
    }
    return ids
  }, [isMapMode, clusters, items, categoriesById])

  // The large cluster names drawn when zoomed far out (see overviewLabels).
  const overviewLabels = useMemo(() => {
    if (!data || detailZoom >= OVERVIEW_LABEL_ZOOM) return []
    const categoryIdsOnBoard = new Set(clusters.map((c) => c.categoryId))
    const parentIds = new Set(
      data.categories.filter((c) => categoryIdsOnBoard.has(c.id) && c.parentCategoryId).map((c) => c.parentCategoryId!)
    )
    const inputs = []
    for (const cluster of clusters) {
      const category = categoriesById.get(cluster.categoryId)
      if (!category) continue
      // In map mode a cluster's cards are hidden: its name says what it
      // holds instead (the innermost clusters only — for an outer one, its
      // own few loose cards would read as its total).
      const detail =
        isMapMode && !parentIds.has(category.id)
          ? [countLabel(language, category.codeIds.length, 'code'), countLabel(language, category.noteIds.length, 'note')].filter(Boolean).join(' · ')
          : ''
      inputs.push({
        id: cluster.id,
        x: cluster.x,
        y: cluster.y,
        width: cluster.width,
        height: cluster.height,
        depth: getCategoryDepth(data.categories, category.id),
        text: `${category.kind === 'question' ? '❓ ' : ''}${category.name}`,
        detail: detail || undefined
      })
    }
    return layoutOverviewLabels(inputs, detailZoom, measureOverviewText)
  }, [data, detailZoom, isMapMode, clusters, categoriesById, language])

  /** The box of a code, note or cluster on this board, if it's here. */
  function boxOfRef(refType: 'code' | 'note' | 'cluster', refId: string): { x: number; y: number; width: number; height: number } | null {
    if (refType === 'cluster') {
      const cluster = clusters.find((c) => c.categoryId === refId)
      return cluster ? { x: cluster.x, y: cluster.y, width: cluster.width, height: cluster.height } : null
    }
    const item = items.find((i) => i.refType === refType && i.refId === refId)
    return item ? { x: item.x, y: item.y, width: CARD_WIDTH, height: CARD_HEIGHT } : null
  }

  /** Brings one element to the middle of the view — zooming in no further
   * than 100%, so a card doesn't fill the screen — and rings it briefly. */
  function revealRef(refType: 'code' | 'note' | 'cluster', refId: string): void {
    const box = boxOfRef(refType, refId)
    if (!box) return
    fitViewToBounds(box.x, box.y, box.x + box.width, box.y + box.height, 1)
    setHighlightBox(box)
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current)
    highlightTimerRef.current = window.setTimeout(() => setHighlightBox(null), 1800)
  }

  // A focus asked for from elsewhere ("Show on board", "Open on a board"),
  // honored once this board is showing with its layout computed.
  useEffect(() => {
    if (!boardFocus || !currentBoard || !scrollContainerRef.current) return
    if (boardFocus.kind === 'fit') handleFitToView()
    else revealRef(boardFocus.refType, boardFocus.refId)
    consumeBoardFocus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardFocus, currentBoard, clusters, items])

  // Ctrl/Cmd+F on the board goes to its find box, not the browser's.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        findInputRef.current?.focus()
        findInputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // What the find box offers: every cluster and card on this board whose
  // name contains the query (accents and case ignored), clusters first.
  const findMatches = useMemo(() => {
    const query = normalizeForFilter(findQuery.trim())
    if (!query || !data) return []
    const matches: Array<{ refType: 'code' | 'note' | 'cluster'; refId: string; label: string; color: string | null }> = []
    for (const cluster of clusters) {
      const category = data.categories.find((c) => c.id === cluster.categoryId)
      if (category && normalizeForFilter(category.name).includes(query)) {
        matches.push({ refType: 'cluster', refId: category.id, label: category.name, color: category.color })
      }
    }
    for (const item of items) {
      if (item.refType === 'segment') continue
      const description = describeBoardItem(data, item)
      if (description && normalizeForFilter(description.label).includes(query)) {
        matches.push({ refType: item.refType, refId: item.refId, label: description.label, color: description.color })
      }
    }
    return matches.slice(0, 12)
  }, [findQuery, data, clusters, items])

  function pickFindMatch(match: { refType: 'code' | 'note' | 'cluster'; refId: string }): void {
    revealRef(match.refType, match.refId)
    setFindQuery('')
    findInputRef.current?.blur()
  }

  /** The stored shape for a category on this board, created (at exactly
   * where it's shown, top-level group pinned first — see
   * ensureClusterShape) if it doesn't exist yet. Only ever called when a
   * drag actually commits: creating a shape on mousedown used to reflow the
   * auto-packed top level on a mere click. Reads the store directly since
   * the shape was just written in this same synchronous commit. */
  function storedClusterIdFor(categoryId: string): string | null {
    if (!selectedBoardId) return null
    ensureClusterShape(selectedBoardId, categoryId)
    return (
      useProjectStore
        .getState()
        .data?.boardClusters.find((c) => c.boardId === selectedBoardId && c.categoryId === categoryId)?.id ?? null
    )
  }

  // Wheel-to-zoom (Ctrl/Cmd+wheel only — plain wheel keeps scrolling/panning
  // natively). Attached as a native listener (not React's onWheel) because
  // React registers wheel listeners as passive by default, so
  // e.preventDefault() inside a JSX handler silently does nothing.
  useEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return

    function handleWheel(e: WheelEvent): void {
      if (!e.ctrlKey && !e.metaKey) return // let native scroll handle a plain wheel
      e.preventDefault()
      const rect = container!.getBoundingClientRect()
      const offsetX = e.clientX - rect.left
      const offsetY = e.clientY - rect.top

      setZoom((prevZoom) => {
        const contentX = (container!.scrollLeft + offsetX) / prevZoom
        const contentY = (container!.scrollTop + offsetY) / prevZoom
        const factor = Math.exp(-e.deltaY * ZOOM_WHEEL_SENSITIVITY)
        const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prevZoom * factor))
        pendingZoomAnchorRef.current = { contentX, contentY, offsetX, offsetY }
        return nextZoom
      })
    }

    container.addEventListener('wheel', handleWheel, { passive: false })
    return () => container.removeEventListener('wheel', handleWheel)
    // currentBoard, not []: the scrollable container only exists in the DOM
    // once currentBoard is non-null (see the `!currentBoard ? ... : <div
    // ref={scrollContainerRef}>` branch below), and on a fresh mount
    // currentBoard is still null on the very first render (the effect a
    // few lines up that resolves a valid selectedBoardId hasn't run yet).
    // With an empty dependency array this effect fired once against a
    // still-null ref and never got a second chance — Ctrl/Cmd+wheel zoom
    // would silently do nothing until something else happened to remount
    // this component. Depending on currentBoard re-attaches once the
    // container actually exists.
  }, [currentBoard])

  // After zoom changes and the new transform has painted, correct the
  // scroll position so the point that was under the cursor stays there.
  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current
    const container = scrollContainerRef.current
    if (!anchor || !container) return
    container.scrollLeft = anchor.contentX * zoom - anchor.offsetX
    container.scrollTop = anchor.contentY * zoom - anchor.offsetY
    pendingZoomAnchorRef.current = null
  }, [zoom])

  // "Fit view": zooms and scrolls so every cluster/item currently on the
  // board is visible at once — handy after the auto-layout stacks a lot of
  // clusters into a tall single column, or just to get oriented on a
  // board you haven't looked at in a while, without hunting around
  // manually. Reuses the same zoom-anchor mechanism as wheel-zoom (center
  // the content's bounding-box midpoint in the viewport) when the zoom
  // level actually needs to change; when it doesn't, corrects scroll
  // immediately since there's no re-render to wait on.
  function handleFitToView(): void {
    const boxes = [
      ...clusters.map((c) => ({ x: c.x, y: c.y, width: c.width, height: c.height })),
      ...items.map((i) => ({ x: i.x, y: i.y, width: CARD_WIDTH, height: CARD_HEIGHT }))
    ]
    if (boxes.length === 0) return
    fitViewToBounds(
      Math.min(...boxes.map((b) => b.x)),
      Math.min(...boxes.map((b) => b.y)),
      Math.max(...boxes.map((b) => b.x + b.width)),
      Math.max(...boxes.map((b) => b.y + b.height))
    )
  }

  // Zooms and scrolls so the given canvas rectangle fills the viewport
  // (with FIT_VIEW_PADDING around it) — the whole board for "Fit view",
  // one cluster for a double-click on it, so a zoomed-out overview of a
  // large board is something to navigate *from* rather than work *at*.
  function fitViewToBounds(minX: number, minY: number, maxX: number, maxY: number, maxZoom: number = MAX_ZOOM): void {
    const container = scrollContainerRef.current
    if (!container) return
    const boxWidth = maxX - minX
    const boxHeight = maxY - minY
    const viewportWidth = container.clientWidth
    const viewportHeight = container.clientHeight

    const zoomX = viewportWidth / (boxWidth + FIT_VIEW_PADDING * 2)
    const zoomY = viewportHeight / (boxHeight + FIT_VIEW_PADDING * 2)
    const nextZoom = Math.min(maxZoom, Math.max(MIN_ZOOM, Math.min(zoomX, zoomY)))
    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2
    const offsetX = viewportWidth / 2
    const offsetY = viewportHeight / 2

    if (nextZoom === zoom) {
      container.scrollLeft = centerX * zoom - offsetX
      container.scrollTop = centerY * zoom - offsetY
    } else {
      pendingZoomAnchorRef.current = { contentX: centerX, contentY: centerY, offsetX, offsetY }
      setZoom(nextZoom)
    }
  }

  // "Export as PDF": captures the *live* canvas DOM (clusters + item cards,
  // however they're actually rendered right now) rather than rebuilding an
  // equivalent HTML tree from scratch — the export can never visually
  // drift from what the board actually looks like. Always exports the
  // full content at 100% zoom (ignoring whatever zoom the user happens to
  // be viewing at) so the PDF is the whole board, not just whatever's
  // currently in the viewport.
  async function handleExportBoardPdf(): Promise<void> {
    if (!currentBoard || !canvasRef.current) return
    const boxes = [
      ...clusters.map((c) => ({ x: c.x, y: c.y, width: c.width, height: c.height })),
      ...items.map((i) => ({ x: i.x, y: i.y, width: CARD_WIDTH, height: CARD_HEIGHT }))
    ]
    if (boxes.length === 0) {
      setExportMessage(t('Nothing on this board yet to export.', 'Rien à exporter sur ce tableau pour l’instant.'))
      return
    }
    const pageWidth = Math.max(...boxes.map((b) => b.x + b.width)) + FIT_VIEW_PADDING
    const pageHeight = Math.max(...boxes.map((b) => b.y + b.height)) + FIT_VIEW_PADDING

    setIsExportingPdf(true)
    // Render at full detail first (cards with their text, regular cluster
    // headers): the overview drawing used when zoomed out must not end up
    // in the PDF. detailZoom below switches as soon as isExportingPdf is set.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    try {
      // The app's own compiled styles (Tailwind utility classes and
      // everything else) — read straight from the live page's already-
      // parsed stylesheets rather than trying to locate the CSS bundle
      // file on disk, so this works identically in dev and in a packaged
      // build. A stylesheet that throws on .cssRules (a cross-origin one,
      // not expected here but cheap to guard) is just skipped.
      const css = Array.from(document.styleSheets)
        .map((sheet) => {
          try {
            return Array.from(sheet.cssRules)
              .map((rule) => rule.cssText)
              .join('\n')
          } catch {
            return ''
          }
        })
        .join('\n')

      const snapshot = canvasRef.current.cloneNode(true) as HTMLElement
      snapshot.style.transform = 'none'
      snapshot.style.width = `${pageWidth}px`
      snapshot.style.height = `${pageHeight}px`
      // Cluster headers are counter-scaled against the live zoom so they
      // stay readable zoomed out (see ClusterFrame's labelScale); the
      // export is always at 100%, so undo that here or a PDF taken while
      // zoomed out would have giant headers.
      for (const label of Array.from(snapshot.querySelectorAll<HTMLElement>('[data-board-zoom-label]'))) {
        label.style.transform = 'translateY(-50%)'
        label.style.width = `${label.dataset.frameWidth}px`
      }

      // The live canvas is cloned as-is, interactive chrome included — a
      // delete "×", a color-swatch input, a resize handle read as noise on
      // an exported figure meant to be read/printed, not clicked. Elements
      // carrying no informational content of their own (see each one's own
      // board-export-hide class) are hidden here, in the *exported* HTML
      // only — nothing about the live, interactive board changes.
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}\nhtml,body{margin:0;padding:0;}\n.board-export-hide{display:none !important;}</style></head><body>${snapshot.outerHTML}</body></html>`

      const savedPath = await window.api.export.boardPdf(html, pageWidth, pageHeight, currentBoard.name)
      if (savedPath) setExportMessage(t(`Exported to ${savedPath}`, `Exporté vers ${savedPath}`))
    } finally {
      setIsExportingPdf(false)
    }
  }

  useEffect(() => {
    if (!dragState || !data) return
    const state = dragState // a stable local const narrows reliably; re-reading dragState! repeatedly does not
    const currentData = data // same reasoning — nested functions below can't rely on the outer null-check

    function handleMouseMove(e: MouseEvent): void {
      setLiveDelta({
        dx: (e.clientX - state.startMouseX) / zoom,
        dy: (e.clientY - state.startMouseY) / zoom,
        shiftKey: e.shiftKey
      })
    }

    function handleMouseUp(e: MouseEvent): void {
      const dx = (e.clientX - state.startMouseX) / zoom
      const dy = (e.clientY - state.startMouseY) / zoom

      // A plain click commits nothing. Without this, releasing with no
      // real movement still ran the whole drop pipeline with a zero delta
      // — for a cluster: re-evaluate its parent, pin its group, grow
      // ancestors, resolve overlaps — and any of that reflowing a neighbor
      // showed up as "I just clicked a cluster and others moved."
      if (Math.hypot(dx, dy) < MIN_DRAG_DISTANCE_FOR_SNAP) {
        setDragState(null)
        setLiveDelta({ dx: 0, dy: 0, shiftKey: false })
        return
      }

      // One drag gesture can call several store actions in a row (moving a
      // whole linked group, re-evaluating cluster membership, nesting +
      // resizing a destination cluster…) — batched so it undoes as the one
      // gesture the user actually performed, not action-by-action.
      withBatch(() => {
        if (state.kind === 'item') {
          const grabbedStart = state.startPositions[state.id]
          const rawX = grabbedStart.x + dx
          const rawY = grabbedStart.y + dy
          const candidates = items.filter((i) => !state.groupItemIds.includes(i.id))
          const snap =
            e.shiftKey && Math.hypot(dx, dy) >= MIN_DRAG_DISTANCE_FOR_SNAP
              ? findPointerSnapTarget(
                  candidates,
                  state.id,
                  rawX + state.grabOffsetX,
                  rawY + state.grabOffsetY,
                  CARD_WIDTH,
                  CARD_HEIGHT,
                  SNAP_POINTER_REACH / zoom
                )
              : null
          const adjustX = snap ? snap.snappedX - rawX : 0
          const adjustY = snap ? snap.snappedY - rawY : 0

          // Never past the canvas's top/left edge: negative coordinates are
          // unreachable (the canvas only grows right/down). The whole group
          // shifts together so it stays rigid.
          const groupStarts = state.groupItemIds.map((id) => state.startPositions[id]).filter(Boolean)
          const clampX = Math.max(0, -Math.min(...groupStarts.map((s) => s.x + dx + adjustX)))
          const clampY = Math.max(0, -Math.min(...groupStarts.map((s) => s.y + dy + adjustY)))
          const finalPositions = new Map<string, Position>()
          for (const memberId of state.groupItemIds) {
            const start = state.startPositions[memberId]
            if (!start) continue
            const finalX = start.x + dx + adjustX + clampX
            const finalY = start.y + dy + adjustY + clampY
            finalPositions.set(memberId, { x: finalX, y: finalY })
            moveItem(memberId, finalX, finalY)
          }

          // A fresh snap forms a brand-new link to a target below — that
          // target isn't part of state.groupItemIds (getLinkedGroup only
          // sees links that already existed at drag-start), so it has to
          // be resolved *before* the cluster-membership decision, not
          // after, or a code snapped straight onto an existing cluster
          // member wouldn't itself be recognized as belonging to that
          // cluster until some later, separate drag happened to move the
          // pair together again (reported: a linked code that overflowed
          // its cluster stayed "outside" it even through Reset Placement,
          // since it was never actually added as a member — only visually
          // sitting next to one).
          let targetId: string | null = null
          let targetRef: { refType: BoardItem['refType']; refId: string } | null = null
          let targetPos: Position | null = null
          if (snap && selectedBoardId) {
            const targetItem = items.find((i) => i.id === snap.targetId)
            if (targetItem) {
              targetRef = { refType: targetItem.refType, refId: targetItem.refId }
              targetPos = { x: targetItem.x, y: targetItem.y }
              targetId = snap.targetId
              // The snap target can be a still-virtual item (never
              // individually touched) — the snap lookup's candidates are
              // every *visible* item, virtual ones included. A BoardLink
              // storing that virtual id directly would be fragile in two
              // ways: until the target is ever touched, its rendered
              // position comes from the cluster's own auto-grid slot, not
              // from "stay next to what it's linked to" — so the link
              // visibly stretches to wherever the grid happens to place
              // it, not a snapped-together pair. And the moment that item
              // IS later dragged on its own, it materializes under a
              // brand-new real id, silently orphaning the old link (it
              // can no longer resolve either endpoint, so the line and
              // its unlink control both just vanish). Materializing it
              // right here, at its current position, before linking
              // closes both gaps: a freshly created link always has two
              // real, stable endpoints.
              if (targetId.startsWith('virtual:')) {
                const realId = addItemToBoard(selectedBoardId, targetItem.refType, targetItem.refId, targetItem.x, targetItem.y)
                targetId = realId ?? targetId
              }
            }
          }

          // Cluster membership is decided for the WHOLE linked group at
          // once (see resolveGroupClusterReassignment) — the freshly
          // snapped target included — rather than each member
          // independently checking its own final position against
          // cluster bounds. A snapped-together list of linked items can
          // be tall/wide enough that its trailing members straddle a
          // cluster's edge even while the group visually reads as
          // "inside" it, which used to split a linked group across two
          // different clusters mid-drag.
          const groupMemberIds = state.groupItemIds.filter((id) => state.startPositions[id])
          const refByMemberId = new Map(groupMemberIds.map((id) => [id, items.find((i) => i.id === id)]))
          // The decision is made from the members that actually MOVED —
          // the freshly snapped target didn't (its start and final
          // position are the same spot), so it can never be the one that
          // signals a cluster change. It used to be included as a
          // reference candidate: whenever it happened to sit above the
          // dragged card (snapping onto it from below), it became the
          // "topmost" reference, read as "old cluster = new cluster", and
          // the whole reassignment was skipped — the dragged code stayed a
          // member of the cluster it came from while sitting inside the
          // one it was dropped in. It still *receives* the group's
          // decision below, same as every other member.
          const reassignment = resolveGroupClusterReassignment(
            clusters,
            state.startPositions,
            finalPositions,
            groupMemberIds,
            CARD_WIDTH,
            CARD_HEIGHT
          )
          const reassignmentGroupIds = [...groupMemberIds]
          if (targetId && targetRef && !reassignmentGroupIds.includes(targetId)) {
            reassignmentGroupIds.push(targetId)
          }
          if (reassignment && reassignment.oldCluster?.id !== reassignment.newCluster?.id && selectedBoardId) {
            const unfiled: Array<{ refType: 'code' | 'note'; refId: string; label: string }> = []
            for (const memberId of reassignmentGroupIds) {
              const ref = memberId === targetId ? targetRef : refByMemberId.get(memberId)
              if (!ref) continue
              if (!reassignment.newCluster && reassignment.oldCluster && currentBoard && !currentBoard.isDefault && data && ref.refType !== 'segment') {
                const label = describeBoardItem(data, { id: '', boardId: '', refType: ref.refType, refId: ref.refId, x: 0, y: 0 })?.label ?? ''
                unfiled.push({ refType: ref.refType, refId: ref.refId, label })
              }
              // Reconciled against every category this ref is *actually*
              // a member of right now, not just the reference member's
              // own old cluster: a group can easily contain members that
              // weren't previously in the same cluster as the reference
              // member at all (freshly linked from outside any cluster, or
              // already a member of a *different* one) — unassigning only
              // from the reference member's old cluster left those members
              // still listed under their real previous category too,
              // silently a member of two categories at once. Reset
              // Placement (and any other view driven by category
              // membership, not visual position) would then pick whichever
              // one happens to come first in category order — not
              // necessarily the one it visually sits in — reported as
              // linked codes landing outside their cluster, or in the
              // wrong one entirely, after Reset Placement.
              reassignRefCategoryMembership(
                selectedBoardId,
                ref.refType,
                ref.refId,
                reassignment.newCluster?.categoryId ?? null
              )
            }
            if (unfiled.length > 0) setUnfiledNotice(unfiled)
          }
          // The dropped cards stay where they were released; anything
          // they now cover moves over instead (see resolveItemOverlaps) —
          // in particular the card that was already sitting in the only
          // spot left in a full cluster. The freshly snapped target is
          // part of the dropped pair, so it stays put too.
          if (selectedBoardId) {
            resolveItemOverlaps(selectedBoardId, targetId ? [...groupMemberIds, targetId] : groupMemberIds)
          }
          // A cluster's own box used to stay frozen at whatever size it
          // already had, even once a newly-added member's card no longer
          // fit inside it — reported as "existing items in the cluster
          // spill out of it" when an item is dropped into an already-
          // placed cluster. Also keep the whole ancestor chain (if nested)
          // still containing it after that growth. Runs for a drop inside
          // the cluster the group was already in too, not just on a
          // membership change: a card released against the bottom/right
          // edge hangs out past it just the same either way.
          if (reassignment?.newCluster && selectedBoardId) {
            growClusterToFitOwnMembers(selectedBoardId, reassignment.newCluster.categoryId)
            growAncestorClustersToFit(selectedBoardId, reassignment.newCluster.categoryId)
          }

          if (snap && selectedBoardId && targetId) {
            linkItemsAction(selectedBoardId, state.id, targetId)
          }

          for (const link of links) {
            const aInGroup = state.groupItemIds.includes(link.itemAId)
            const bInGroup = state.groupItemIds.includes(link.itemBId)
            if (aInGroup === bInGroup) continue
            const insideId = aInGroup ? link.itemAId : link.itemBId
            const outsideId = aInGroup ? link.itemBId : link.itemAId
            const insidePos = finalPositions.get(insideId)
            const outsideItem = items.find((i) => i.id === outsideId)
            if (!insidePos || !outsideItem) continue
            const dist = Math.hypot(
              insidePos.x + CARD_WIDTH / 2 - (outsideItem.x + CARD_WIDTH / 2),
              insidePos.y + CARD_HEIGHT / 2 - (outsideItem.y + CARD_HEIGHT / 2)
            )
            if (dist > UNLINK_DISTANCE) unlinkItemsAction(link.id)
          }
        } else if (state.kind === 'cluster-move') {
          // Recomputed fresh against the final delta — same "what the live
          // preview showed is exactly what commits" pattern already used
          // for the nest-target/resize-enclosure highlights below, so a
          // smart-guide snap shown mid-drag is never subtly different from
          // where the cluster (and everything nested/clustered under it)
          // actually ends up.
          const snap = computeClusterMoveSnap(state, dx, dy, clusters)
          // Never past the canvas's top/left edge (unreachable there).
          const finalX = Math.max(0, state.startX + snap.dx)
          const finalY = Math.max(0, state.startY + snap.dy)
          // Only the dragged cluster's own position is stored: its nested
          // sub-clusters and its cards all sit on its grid and follow it on
          // their own. Its shape is created here, at commit, with the
          // top-level group pinned first (storedClusterIdFor), never on
          // mousedown.
          const movedClusterId = storedClusterIdFor(state.categoryId)
          if (movedClusterId) moveCluster(movedClusterId, finalX, finalY)

          // Re-evaluate (or explicitly break, if shift) this cluster's parent.
          const category = currentData.categories.find((c) => c.id === state.categoryId)
          const currentParentId = category?.parentCategoryId ?? null
          let newParentId: string | null = currentParentId
          if (state.shiftKey) {
            newParentId = null
          } else {
            const excluded = new Set([
              state.categoryId,
              ...getDescendantCategoryIds(currentData.categories, state.categoryId)
            ])
            const candidateClusters = clusters.filter((c) => !excluded.has(c.categoryId))
            const target = findNestTarget(
              candidateClusters,
              { x: finalX + state.startWidth / 2, y: finalY + state.startHeight / 2 },
              { x: finalX + state.grabOffsetX, y: finalY + state.grabOffsetY },
              headerReach
            )
            newParentId = target?.categoryId ?? null
          }
          if (newParentId !== currentParentId) {
            // Whatever this cluster is about to join — another cluster's
            // existing children, or the board's own root-level group if
            // un-nested (shift-drag, or dropped on empty space) — pin
            // every still-virtual member already there *before* it joins
            // (see materializeChildClusters: a group's packed positions
            // depend on its whole membership, so pinning after the join
            // would freeze them at already-shifted spots). Has to run for
            // un-nesting too, not just nesting into something — leaving a
            // superordinate rejoins the board's root-level packing group
            // just as much as nesting into a new parent joins that
            // parent's own children group, and either one can reflow
            // whatever was already there. Missing this for the un-nest
            // case specifically is what let a plain "move this cluster out
            // of its superordinate" reflow unrelated root clusters into
            // each other, and made a structural nesting edge (see
            // getStructuralNestingEdges) appear out of nowhere for some
            // other, uninvolved parent/child pair whose spatial
            // containment that same reflow broke.
            if (selectedBoardId) materializeChildClusters(selectedBoardId, newParentId)
            reparentCategory(state.categoryId, newParentId)
          }
          // Grow the whole ancestor chain (a no-op for a root, or when it
          // already fits) to actually contain the cluster where it was
          // dropped, matching the live ghost preview shown during the
          // drag. Not only on a parent change: nudging a nested cluster
          // partway past its own parent's edge (center still inside, so
          // it stays nested) is just as much a "no longer contained"
          // situation, and leaving it that way is exactly when
          // getStructuralNestingEdges draws a stray connector for it.
          // Then push any sibling the dropped frame now covers (center
          // outside it, so not a nest target) to free space, so a drop
          // never silently hides a neighbor.
          if (selectedBoardId) {
            growAncestorClustersToFit(selectedBoardId, state.categoryId)
            resolveSiblingOverlaps(selectedBoardId, state.categoryId)
          }
        } else {
          const width = Math.max(MIN_CLUSTER_WIDTH, state.startWidth + dx)
          const height = Math.max(MIN_CLUSTER_HEIGHT, state.startHeight + dy)
          // Shape created here, at commit, top-level group pinned first
          // (see storedClusterIdFor) — so this resize can't reflow any
          // other top-level cluster.
          const resizedClusterId = storedClusterIdFor(state.categoryId)
          if (resizedClusterId) resizeCluster(resizedClusterId, width, height)

          // Resizing to enclose other existing clusters "draws a box
          // around" them — nest whichever ones ended up entirely inside
          // the grown frame. Same containment check the live highlight
          // during the drag used (resizeEnclosedCategoryIds below), just
          // against the final size, so what got highlighted is exactly
          // what nests.
          const resizingCluster = clusters.find((c) => c.id === state.id)
          if (resizingCluster) {
            const box = { x: resizingCluster.x, y: resizingCluster.y, width, height }
            // Shrinking so a nested cluster no longer fits inside the drawn
            // box takes it out (detachClustersFrom) — same containment
            // check the live highlight used, against the final box.
            // Decided first, from where the children were shown *before*
            // this resize, so a cluster the box is about to newly enclose
            // below can't be judged against a box its own arrival then
            // reshapes.
            const excluded = resolveResizeExclusion(clusters, currentData.categories, box, state.categoryId)
            if (excluded.length > 0 && selectedBoardId) {
              detachClustersFrom(selectedBoardId, state.categoryId, excluded)
            }
            const newlyEnclosed = resolveResizeEnclosure(clusters, currentData.categories, box, state.categoryId)
            // Children this cluster already had stay exactly where they
            // are — pinned before anything joins them, so that holds for
            // still-virtual ones too (see materializeChildClusters); the
            // newcomers pack into the free space around them.
            if (newlyEnclosed.length > 0 && selectedBoardId) {
              materializeChildClusters(selectedBoardId, state.categoryId)
            }
            for (const categoryId of newlyEnclosed) {
              reparentCategory(categoryId, state.categoryId)
            }
            // Nesting several clusters into the resizing one at once needs
            // more than just reparenting: each of them kept whatever
            // absolute position it had before, unrelated to the resizing
            // cluster's own children grid — if even one is already
            // explicit (likely, since it had to already exist somewhere
            // on the board to get enclosed), it stays frozen there while
            // the layout packs everyone else fresh around it, landing
            // them overlapping instead of tiled cleanly. Reported as:
            // resizing a cluster to enclose several others left them
            // overlapping and some pushed out past its edge.
            if (newlyEnclosed.length > 0 && selectedBoardId) {
              renestClustersCleanly(selectedBoardId, state.categoryId, newlyEnclosed)
            }
          }

          // A superordinate cluster used to stay frozen at whatever size
          // it already had, even once this resize made one of its own
          // nested children no longer fit inside it — reported as "on
          // resizing a cluster, the superordinate cluster size is fixed."
          // Walks the whole ancestor chain, not just the immediate parent.
          // Then push any neighbor the resized frame now partly covers
          // (not enclosed, so not nested — just overlapped) to free
          // space, so a resize never hides an uninvolved cluster.
          if (selectedBoardId) {
            growAncestorClustersToFit(selectedBoardId, state.categoryId)
            resolveSiblingOverlaps(selectedBoardId, state.categoryId)
          }
        }
      })
      setDragState(null)
      setLiveDelta({ dx: 0, dy: 0, shiftKey: false })
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragState, clusters, items, links, zoom, selectedBoardId, data])

  // Smart-guide snap for the cluster currently being dragged (null unless
  // dragState.kind === 'cluster-move') — see computeClusterMoveSnap's own
  // comment. clusterMoveDelta is what every cluster-move-driven position
  // below should actually move by: the snapped delta while a snap applies,
  // the raw liveDelta otherwise (including for item drags and cluster
  // resize, which this feature doesn't touch).
  const clusterMoveSnap = useMemo<ClusterMoveSnap | null>(() => {
    if (dragState?.kind !== 'cluster-move') return null
    return computeClusterMoveSnap(dragState, liveDelta.dx, liveDelta.dy, clusters)
  }, [dragState, liveDelta, clusters])
  const clusterMoveDelta = clusterMoveSnap ?? liveDelta

  // Live position (and snap-preview) for every item, shared by the cards
  // themselves and the link lines so both agree on where things are mid-drag.
  const displayPositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number; isSnapping: boolean }>()

    if (dragState?.kind === 'item') {
      const grabbedStart = dragState.startPositions[dragState.id]
      let adjustX = 0
      let adjustY = 0
      let isGrabbedSnapping = false
      // The card the drop would link to gets the same ring as the card being
      // held, so it's clear *which* neighbor a Shift-drop will link with
      // before releasing — with cards packed in a grid, the nearest one
      // isn't always the one the user is looking at.
      let snapTargetId: string | null = null
      if (grabbedStart && liveDelta.shiftKey && Math.hypot(liveDelta.dx, liveDelta.dy) >= MIN_DRAG_DISTANCE_FOR_SNAP) {
        const rawX = grabbedStart.x + liveDelta.dx
        const rawY = grabbedStart.y + liveDelta.dy
        const candidates = items.filter((i) => !dragState.groupItemIds.includes(i.id))
        const snap = findPointerSnapTarget(
          candidates,
          dragState.id,
          rawX + dragState.grabOffsetX,
          rawY + dragState.grabOffsetY,
          CARD_WIDTH,
          CARD_HEIGHT,
          SNAP_POINTER_REACH / zoom
        )
        if (snap) {
          adjustX = snap.snappedX - rawX
          adjustY = snap.snappedY - rawY
          isGrabbedSnapping = true
          snapTargetId = snap.targetId
        }
      }
      for (const item of items) {
        if (dragState.groupItemIds.includes(item.id)) {
          const start = dragState.startPositions[item.id] ?? { x: item.x, y: item.y }
          map.set(item.id, {
            x: start.x + liveDelta.dx + adjustX,
            y: start.y + liveDelta.dy + adjustY,
            isSnapping: item.id === dragState.id && isGrabbedSnapping
          })
        } else {
          map.set(item.id, { x: item.x, y: item.y, isSnapping: item.id === snapTargetId })
        }
      }
    } else if (dragState?.kind === 'cluster-move') {
      for (const item of items) {
        const start = dragState.memberStartPositions[item.id]
        map.set(
          item.id,
          start
            ? { x: start.x + clusterMoveDelta.dx, y: start.y + clusterMoveDelta.dy, isSnapping: false }
            : { x: item.x, y: item.y, isSnapping: false }
        )
      }
    } else {
      for (const item of items) {
        map.set(item.id, { x: item.x, y: item.y, isSnapping: false })
      }
    }

    return map
  }, [items, dragState, liveDelta, clusterMoveDelta, zoom])

  // While dragging a cluster over another one it would nest into on drop,
  // identifies that destination so ClusterFrame can highlight it clearly
  // (not just show the size-change ghost below, which stays null whenever
  // the destination is already big enough — a real, valid target the user
  // still needs to see) — computed with the same candidate/target logic
  // handleMouseUp uses at drop time, just fed the in-progress liveDelta
  // instead of the final dx/dy, so the two can never disagree about what
  // counts as a valid target.
  const dragNestTarget = useMemo(() => {
    if (!data || !currentBoard || dragState?.kind !== 'cluster-move' || dragState.shiftKey) return null
    const finalX = Math.max(0, dragState.startX + clusterMoveDelta.dx)
    const finalY = Math.max(0, dragState.startY + clusterMoveDelta.dy)
    const excluded = new Set([
      dragState.categoryId,
      ...getDescendantCategoryIds(data.categories, dragState.categoryId)
    ])
    const candidateClusters = clusters.filter((c) => !excluded.has(c.categoryId))
    const target = findNestTarget(
      candidateClusters,
      { x: finalX + dragState.startWidth / 2, y: finalY + dragState.startHeight / 2 },
      { x: finalX + dragState.grabOffsetX, y: finalY + dragState.grabOffsetY },
      headerReach
    )
    if (!target) return null
    // The ghost shows the size the target will really have once this
    // cluster is in its grid — on the default board, by laying the board
    // out as if the drop had already happened; elsewhere (free placement,
    // no grid) the old "grow to contain the dropped rect" estimate.
    let size: { width: number; height: number }
    const currentParentId = data.categories.find((c) => c.id === dragState.categoryId)?.parentCategoryId ?? null
    if (currentBoard.isDefault && currentParentId !== target.categoryId) {
      const simulated = data.categories.map((c) =>
        c.id === dragState.categoryId ? { ...c, parentCategoryId: target.categoryId } : c
      )
      const after = getVisibleBoardClusters(currentBoard, explicitClusters, simulated).find(
        (c) => c.categoryId === target.categoryId
      )
      size = after ? { width: after.width, height: after.height } : { width: target.width, height: target.height }
    } else if (currentBoard.isDefault) {
      size = { width: target.width, height: target.height }
    } else {
      const childRect = { x: finalX, y: finalY, width: dragState.startWidth, height: dragState.startHeight }
      size = computeAccommodatingSize(target, childRect, CLUSTER_NEST_PADDING)
    }
    // A ghost outline is only useful when the target actually needs to
    // grow — but it's still the nest target (and still gets highlighted)
    // when it's already roomy enough to not need one.
    const growSize = size.width === target.width && size.height === target.height ? null : size
    return { targetClusterId: target.id, growSize }
  }, [data, currentBoard, explicitClusters, dragState, clusterMoveDelta, clusters, headerReach])

  // While resizing a cluster so its frame grows to enclose other existing
  // clusters, live-highlights which ones are currently fully inside the
  // growing box — the set that becomes this cluster's new children on
  // release (handleMouseUp's cluster-resize branch re-runs this same
  // containment check against the final size, so what's highlighted here
  // is exactly what nests).
  const resizeEnclosedCategoryIds = useMemo(() => {
    if (!data || dragState?.kind !== 'cluster-resize') return new Set<string>()
    const resizingCluster = clusters.find((c) => c.id === dragState.id)
    if (!resizingCluster) return new Set<string>()
    const width = Math.max(MIN_CLUSTER_WIDTH, dragState.startWidth + liveDelta.dx)
    const height = Math.max(MIN_CLUSTER_HEIGHT, dragState.startHeight + liveDelta.dy)
    const box = { x: resizingCluster.x, y: resizingCluster.y, width, height }
    return new Set(resolveResizeEnclosure(clusters, data.categories, box, dragState.categoryId))
  }, [data, dragState, liveDelta, clusters])

  // The mirror image: while shrinking a superordinate, live-highlights
  // which of its own nested clusters no longer fully fit inside the frame
  // — the set that gets detached on release (the resize commit re-runs the
  // same check against the final size).
  const resizeExcludedCategoryIds = useMemo(() => {
    if (!data || dragState?.kind !== 'cluster-resize') return new Set<string>()
    const resizingCluster = clusters.find((c) => c.id === dragState.id)
    if (!resizingCluster) return new Set<string>()
    const width = Math.max(MIN_CLUSTER_WIDTH, dragState.startWidth + liveDelta.dx)
    const height = Math.max(MIN_CLUSTER_HEIGHT, dragState.startHeight + liveDelta.dy)
    const box = { x: resizingCluster.x, y: resizingCluster.y, width, height }
    return new Set(resolveResizeExclusion(clusters, data.categories, box, dragState.categoryId))
  }, [data, dragState, liveDelta, clusters])

  // Shared endpoint/midpoint geometry for each link — computed once and used
  // by both the (behind-cards) connector line and the (above-cards) unlink
  // button, so they can never disagree about where the midpoint actually is.
  const linkGeometries = useMemo(() => {
    return links
      .map((link) => {
        const a = items.find((i) => i.id === link.itemAId)
        const b = items.find((i) => i.id === link.itemBId)
        if (!a || !b) return null
        const posA = displayPositions.get(a.id) ?? { x: a.x, y: a.y }
        const posB = displayPositions.get(b.id) ?? { x: b.x, y: b.y }
        const ax = posA.x + CARD_WIDTH / 2
        const ay = posA.y + CARD_HEIGHT / 2
        const bx = posB.x + CARD_WIDTH / 2
        const by = posB.y + CARD_HEIGHT / 2
        return { link, ax, ay, bx, by, midX: (ax + bx) / 2, midY: (ay + by) / 2 }
      })
      .filter((g): g is NonNullable<typeof g> => g !== null)
  }, [links, items, displayPositions])

  // Category ids that should stay at full opacity while focusedCategoryId
  // is set: the focused cluster itself, plus every cluster directly joined
  // to it by a ClusterLink (either direction). null (not an empty set)
  // when nothing is focused, so callers can tell "no focus active" apart
  // from "focused on something with zero connections" with a single check.
  const focusConnectedCategoryIds = useMemo(() => {
    if (!data || !focusedCategoryId) return null
    const ids = new Set<string>([focusedCategoryId])
    for (const link of data.clusterLinks) {
      if (link.fromCategoryId === focusedCategoryId) ids.add(link.toCategoryId)
      if (link.toCategoryId === focusedCategoryId) ids.add(link.fromCategoryId)
    }
    return ids
  }, [data, focusedCategoryId])

  // Thematic-map cluster links visible on this board (both endpoints
  // present here — see getVisibleClusterLinks). Geometry (edge-clipping,
  // curving around an unrelated cluster in the way, spreading parallel
  // links between the same pair) is computed by computeClusterLinkPath —
  // this memo's job is just resolving each link's two cluster boxes
  // (following live-drag delta, same as every other connector geometry in
  // this file) and grouping links that share the same unordered pair of
  // clusters so each gets a stable index within that group.
  const clusterLinkStyle = currentBoard?.clusterLinkStyle ?? 'curved'
  const clusterFrameSize = currentBoard?.clusterFrameSize ?? 'full'

  const clusterLinkGeometries = useMemo(() => {
    if (!data) return []
    const visible = getVisibleClusterLinks(data.clusterLinks, clusters)

    function resolveBox(cluster: BoardCluster): { x: number; y: number; width: number; height: number } {
      const moving = dragState?.kind === 'cluster-move' && dragState.groupClusterIds.includes(cluster.id)
      return {
        x: cluster.x + (moving ? clusterMoveDelta.dx : 0),
        y: cluster.y + (moving ? clusterMoveDelta.dy : 0),
        width: cluster.width,
        height: cluster.height
      }
    }

    // Stable per-pair ordering (not creation order, which can reshuffle as
    // links are added/removed) — sorted by id, so two parallel links keep
    // the same relative index, and so the same offset side, across renders.
    const pairKey = (l: (typeof visible)[number]): string =>
      [l.fromCategoryId, l.toCategoryId].sort().join('|')
    const byPair = new Map<string, typeof visible>()
    for (const link of visible) {
      const key = pairKey(link)
      const group = byPair.get(key) ?? []
      group.push(link)
      byPair.set(key, group)
    }
    for (const group of byPair.values()) group.sort((a, b) => a.id.localeCompare(b.id))

    return visible
      .map((link) => {
        const a = clusters.find((c) => c.categoryId === link.fromCategoryId)
        const b = clusters.find((c) => c.categoryId === link.toCategoryId)
        if (!a || !b) return null
        const aBox = resolveBox(a)
        const bBox = resolveBox(b)
        const obstructingBoxes = clusters
          .filter((c) => c.id !== a.id && c.id !== b.id)
          .map((c) => resolveBox(c))
        const group = byPair.get(pairKey(link)) ?? [link]
        const parallelIndex = group.findIndex((l) => l.id === link.id)
        const path = computeClusterLinkPath(
          aBox,
          bBox,
          obstructingBoxes,
          Math.max(0, parallelIndex),
          group.length,
          clusterLinkStyle
        )
        return { link, ...path }
      })
      .filter((g): g is NonNullable<typeof g> => g !== null)
  }, [data, clusters, dragState, clusterMoveDelta, clusterLinkStyle])

  // The actual drawing surface, grown to fit whatever's really on the board
  // instead of a fixed 2400x1600 — CANVAS_WIDTH/HEIGHT stay the floor for a
  // small/empty board. Without this, a wide arrangement (Tree with several
  // siblings in one row easily passes several thousand px) still rendered
  // its cluster *frames* fine (plain divs, unclipped by their own size) but
  // silently clipped every SVG-drawn connector — structural nesting edges,
  // ClusterLinks, item links — past x=2400/y=1600, since the <svg> element
  // itself was pinned to that fixed size regardless of actual content
  // extent (found via a real exported board where only the leftmost
  // supercluster's connectors, and only some of those, survived the clip).
  // Also includes every cluster-link curve's own control point, not just
  // cluster/item boxes — a curve bowing outward to clear an obstruction can
  // reach past whatever the plain boxes alone would have sized the canvas
  // to (the low/left side is separately guarded inside computeClusterLinkPath
  // itself, which never lets a control point go negative; this covers the
  // opposite, equally real case of a curve bowing past the high/right edge).
  const canvasSize = useMemo(() => {
    const boxes = [
      ...clusters.map((c) => ({ x: c.x, y: c.y, width: c.width, height: c.height })),
      ...items.map((i) => ({ x: i.x, y: i.y, width: CARD_WIDTH, height: CARD_HEIGHT }))
    ]
    const curvePoints = clusterLinkGeometries.flatMap((g) => [
      { x: g.ax, y: g.ay },
      { x: g.bx, y: g.by },
      { x: g.controlX, y: g.controlY }
    ])
    if (boxes.length === 0 && curvePoints.length === 0) return { width: CANVAS_WIDTH, height: CANVAS_HEIGHT }
    const maxX = Math.max(0, ...boxes.map((b) => b.x + b.width), ...curvePoints.map((p) => p.x))
    const maxY = Math.max(0, ...boxes.map((b) => b.y + b.height), ...curvePoints.map((p) => p.y))
    return {
      width: Math.max(CANVAS_WIDTH, maxX + FIT_VIEW_PADDING),
      height: Math.max(CANVAS_HEIGHT, maxY + FIT_VIEW_PADDING)
    }
  }, [clusters, items, clusterLinkGeometries])

  // Structural parent/child edges — automatic, not user-authored (contrast
  // clusterLinkGeometries above): only needed where nesting is no longer
  // shown by plain containment, which Tree's layout deliberately breaks
  // (see getStructuralNestingEdges). Clipped to each box's own edge (see
  // boxExitPoint) rather than center-to-center, and drawn with an
  // arrowhead, so the whole connector — including where it points — sits
  // in the open gap between the two clusters instead of partly hidden
  // behind either one. Same live-drag delta handling as the cluster links.
  const nestingEdgeGeometries = useMemo(() => {
    if (!data) return []
    const edges = getStructuralNestingEdges(clusters, data.categories)
    return edges
      .map((edge) => {
        const a = clusters.find((c) => c.id === edge.parentClusterId)
        const b = clusters.find((c) => c.id === edge.childClusterId)
        if (!a || !b) return null
        const aMoving = dragState?.kind === 'cluster-move' && dragState.groupClusterIds.includes(a.id)
        const bMoving = dragState?.kind === 'cluster-move' && dragState.groupClusterIds.includes(b.id)
        const aBox = {
          x: a.x + (aMoving ? clusterMoveDelta.dx : 0),
          y: a.y + (aMoving ? clusterMoveDelta.dy : 0),
          width: a.width,
          height: a.height
        }
        const bBox = {
          x: b.x + (bMoving ? clusterMoveDelta.dx : 0),
          y: b.y + (bMoving ? clusterMoveDelta.dy : 0),
          width: b.width,
          height: b.height
        }
        const aCenter = { x: aBox.x + aBox.width / 2, y: aBox.y + aBox.height / 2 }
        const bCenter = { x: bBox.x + bBox.width / 2, y: bBox.y + bBox.height / 2 }
        const start = boxExitPoint(aBox, bCenter.x, bCenter.y)
        const end = boxExitPoint(bBox, aCenter.x, aCenter.y)
        return {
          key: `${edge.parentClusterId}:${edge.childClusterId}`,
          ax: start.x,
          ay: start.y,
          bx: end.x,
          by: end.y
        }
      })
      .filter((g): g is NonNullable<typeof g> => g !== null)
  }, [data, clusters, dragState, clusterMoveDelta])

  if (!data) return <></>

  function handlePickClusterForLink(categoryId: string): void {
    if (!linkFromCategoryId) {
      setLinkFromCategoryId(categoryId)
      return
    }
    if (linkFromCategoryId === categoryId) {
      setLinkFromCategoryId(null) // clicking the same cluster again cancels the pick
      return
    }
    setLinkPendingTarget({ from: linkFromCategoryId, to: categoryId })
    setLinkLabelDraft('')
    setLinkFromCategoryId(null)
  }

  function handleConfirmPendingLink(): void {
    if (!linkPendingTarget) return
    createClusterLink(linkPendingTarget.from, linkPendingTarget.to, linkLabelDraft.trim(), linkDirected)
    setLinkPendingTarget(null)
  }

  function handleCreateBoard(): void {
    const name = newBoardName.trim()
    if (!name) return
    const id = createBoard(name)
    if (id) setSelectedBoardId(id)
    setNewBoardName('')
  }

  function handleAddCode(codeId: string): void {
    if (!selectedBoardId) return
    const pos = computeGridPosition(explicitItems.length)
    addItemToBoard(selectedBoardId, 'code', codeId, pos.x, pos.y)
    setCodeToAdd('')
  }

  function handleAddNote(noteId: string): void {
    if (!selectedBoardId) return
    const pos = computeGridPosition(explicitItems.length)
    addItemToBoard(selectedBoardId, 'note', noteId, pos.x, pos.y)
    setNoteToAdd('')
  }

  function handlePlaceCategory(categoryId: string): void {
    if (!selectedBoardId) return
    createClusterForCategory(
      selectedBoardId,
      categoryId,
      60 + clusters.length * 30,
      60 + clusters.length * 30,
      DEFAULT_CLUSTER_WIDTH,
      DEFAULT_CLUSTER_HEIGHT
    )
    setCategoryToPlace('')
  }

  function handleNewCluster(): void {
    if (!selectedBoardId || !currentBoard) return
    const name = newClusterName.trim() || t('New cluster', 'Nouveau cluster')
    // On the default board every category is shown automatically, packed
    // into free space around what's already placed — a fixed diagonal
    // position here could land on top of an existing cluster (or, with a
    // stored shape, repack the unplaced ones around it).
    if (currentBoard.isDefault) {
      createCategory(name, newClusterKind, nextColor(clusters.length))
      setNewClusterName('')
      return
    }
    createClusterWithNewCategory(
      selectedBoardId,
      name,
      newClusterKind,
      nextColor(clusters.length),
      60 + clusters.length * 30,
      60 + clusters.length * 30,
      DEFAULT_CLUSTER_WIDTH,
      DEFAULT_CLUSTER_HEIGHT
    )
    setNewClusterName('')
  }

  const availableCodes = data.codes.filter((c) => !explicitItems.some((i) => i.refType === 'code' && i.refId === c.id))
  const availableNotes = data.notes.filter((n) => !explicitItems.some((i) => i.refType === 'note' && i.refId === n.id))
  const placeableCategories = categories.filter(
    (c) => !clusters.some((cluster) => cluster.categoryId === c.id)
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2 text-sm">
        <select
          className="rounded border border-slate-300 px-2 py-1"
          value={selectedBoardId ?? ''}
          onChange={(e) => setSelectedBoardId(e.target.value || null)}
        >
          {boards.length === 0 && <option value="">{t('No boards yet', 'Aucun tableau pour l’instant')}</option>}
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
              {b.isDefault ? t(' (default)', ' (par défaut)') : ''}
            </option>
          ))}
        </select>
        {currentBoard && (
          <button
            className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
            title={t(
              "Delete this board (the codes, notes, and clusters placed on it are not affected — only this board's own layout)",
              'Supprimer ce tableau (les codes, notes et clusters qui y sont placés ne sont pas touchés — seule la disposition de ce tableau disparaît)'
            )}
            onClick={() => setConfirmingDeleteBoard(true)}
          >
            {t('Delete board', 'Supprimer le tableau')}
          </button>
        )}
        <div className="flex gap-1">
          <input
            className="rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder={t('New board name…', 'Nom du nouveau tableau…')}
            value={newBoardName}
            onChange={(e) => setNewBoardName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateBoard()}
          />
          <button
            className="rounded bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-700"
            onClick={handleCreateBoard}
          >
            {t('New board', 'Nouveau tableau')}
          </button>
        </div>

        {currentBoard && (
          <>
            {!currentBoard.isDefault && (
              <>
                <select
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                  value={codeToAdd}
                  onChange={(e) => {
                    if (e.target.value) handleAddCode(e.target.value)
                    else setCodeToAdd(e.target.value)
                  }}
                >
                  <option value="">{t('+ Add code/item…', '+ Ajouter un code/item…')}</option>
                  {availableCodes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                  value={noteToAdd}
                  onChange={(e) => {
                    if (e.target.value) handleAddNote(e.target.value)
                    else setNoteToAdd(e.target.value)
                  }}
                >
                  <option value="">{t('+ Add note…', '+ Ajouter une note…')}</option>
                  {availableNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {(n.question || n.answer).slice(0, 40)}
                    </option>
                  ))}
                </select>
                <button
                  className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                  onClick={() => addAllCodesToBoard(currentBoard.id)}
                >
                  {t('+ Add all codes', '+ Ajouter tous les codes')}
                </button>
                <button
                  className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                  onClick={() => addAllNotesToBoard(currentBoard.id)}
                >
                  {t('+ Add all notes', '+ Ajouter toutes les notes')}
                </button>
              </>
            )}

            {/* Link clusters + its style controls are deliberately NOT
                gated to non-default boards — a ClusterLink is a project-
                wide relationship between categories (see ClusterLink in
                types.ts), not a per-board thing, and the default board
                shows every cluster (links included) same as any other, so
                there's no real reason creating or restyling one should be
                unreachable there. Tree/Radial stay non-default-only just
                below: those genuinely don't apply to the default board's
                own automatic layout (its own store actions no-op on it),
                unlike Link clusters/Curved/Straight. */}
            <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
              <button
                className={`rounded border px-2 py-1 text-xs ${
                  linkMode ? 'border-sky-500 bg-sky-500 text-white' : 'border-slate-300 hover:bg-slate-100'
                }`}
                title={t(
                  'Click one cluster, then another, to draw a labeled relationship between them (a thematic-map link)',
                  'Cliquez sur un cluster, puis sur un autre, pour tracer entre eux une relation nommée (un lien de carte thématique)'
                )}
                onClick={() => setLinkMode((v) => !v)}
              >
                🔗 {linkMode ? t('Linking: click two clusters', 'Liaison : cliquez sur deux clusters') : t('Link clusters', 'Relier des clusters')}
              </button>
              {linkMode && (
                <label className="flex items-center gap-1 text-xs text-slate-500">
                  <input
                    type="checkbox"
                    checked={linkDirected}
                    onChange={(e) => setLinkDirected(e.target.checked)}
                  />
                  {t('Arrow', 'Flèche')}
                </label>
              )}
            </div>

            {!currentBoard.isDefault && (
              <div className="flex items-center gap-1">
                <button
                  className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                  title={t(
                    "Re-arrange this board's clusters as a top-down hierarchical tree, following their superordinate/subordinate structure — you can still drag them afterward",
                    'Réorganiser les clusters de ce tableau en arbre hiérarchique de haut en bas, selon leur structure de niveaux — vous pourrez encore les déplacer ensuite'
                  )}
                  onClick={() => applyTreeLayout(currentBoard.id)}
                >
                  {t('Tree', 'Arbre')}
                </button>
                <button
                  className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                  title={t(
                    "Re-arrange this board's clusters radially around one focus cluster (the first one, by default) — you can still drag them afterward",
                    'Réorganiser les clusters de ce tableau en étoile autour d’un cluster central (le premier, par défaut) — vous pourrez encore les déplacer ensuite'
                  )}
                  onClick={() => applyRadialLayout(currentBoard.id, clusters[0]?.categoryId ?? null)}
                >
                  {t('Radial', 'Radial')}
                </button>
              </div>
            )}

            <div
              className="flex overflow-hidden rounded border border-slate-300"
              title={t(
                'How ClusterLink relationships are drawn on this board: curved bows a link around an obstructing cluster and spreads parallel links apart; straight always draws a plain line, simpler to read but can cross another cluster or overlap a parallel link',
                'Tracé des relations entre clusters sur ce tableau : « Courbes » contourne un cluster gênant et écarte les liens parallèles ; « Droites » trace toujours un simple trait, plus lisible mais qui peut traverser un autre cluster ou chevaucher un lien parallèle'
              )}
            >
              <button
                className={`px-2 py-1 text-xs ${
                  clusterLinkStyle === 'curved' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'
                }`}
                onClick={() => setClusterLinkStyle(currentBoard.id, 'curved')}
              >
                {t('Curved', 'Courbes')}
              </button>
              <button
                className={`border-l border-slate-300 px-2 py-1 text-xs ${
                  clusterLinkStyle === 'straight' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'
                }`}
                onClick={() => setClusterLinkStyle(currentBoard.id, 'straight')}
              >
                {t('Straight', 'Droites')}
              </button>
            </div>

            {placeableCategories.length > 0 && (
              <select
                className="rounded border border-slate-300 px-2 py-1 text-xs"
                value={categoryToPlace}
                onChange={(e) => {
                  if (e.target.value) handlePlaceCategory(e.target.value)
                  else setCategoryToPlace(e.target.value)
                }}
              >
                <option value="">{t('+ Place cluster…', '+ Placer un cluster…')}</option>
                {placeableCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex gap-1">
              <select
                className="rounded border border-slate-300 px-1 py-1 text-xs"
                value={newClusterKind}
                onChange={(e) => setNewClusterKind(e.target.value as CategoryKind)}
              >
                <option value="theme">{t('Theme', 'Thème')}</option>
                <option value="question">{t('Question', 'Question')}</option>
              </select>
              <input
                className="w-28 rounded border border-slate-300 px-2 py-1 text-xs"
                placeholder={t('New cluster…', 'Nouveau cluster…')}
                value={newClusterName}
                onChange={(e) => setNewClusterName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleNewCluster()}
              />
              <button
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                onClick={handleNewCluster}
              >
                {t('+ New cluster', '+ Nouveau cluster')}
              </button>
            </div>
            <button
              className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
              title={t(
                "Places every cluster's empty frame, without its codes/notes — for building a clean thematic-map figure",
                'Place le cadre vide de chaque cluster, sans ses codes/notes — pour composer une carte thématique épurée'
              )}
              onClick={() => addAllClustersToBoard(currentBoard.id, false, clusterFrameSize === 'compact')}
            >
              {t('+ Add all clusters', '+ Ajouter tous les clusters')}
            </button>
            {/* Not on the default board: it shows every code and note inside its
                clusters, so header-only frames would only be drawn over by
                full-size ones — compact positions, full-size boxes, the top
                level stacked on itself. */}
            {!currentBoard.isDefault && (
              <div
                className="flex overflow-hidden rounded border border-slate-300"
                title={t(
                  "Compact sizes every cluster frame down to just its header, ignoring how many codes/notes it holds — for a board that only ever shows frames, never the items themselves. Switching this resizes whatever's already on the board too, not just future additions from “+ Add all clusters” (not “…and items”, which needs the room).",
                  '« Compact » réduit chaque cadre de cluster à son seul en-tête, quel que soit le nombre de codes/notes qu’il contient — pour un tableau qui ne montre que les cadres, jamais les items. Basculer redimensionne aussi ce qui est déjà sur le tableau, pas seulement les ajouts futurs via « + Ajouter tous les clusters » (pas « …et items », qui a besoin de place).'
                )}
              >
                <button
                  className={`px-2 py-1 text-xs ${
                    clusterFrameSize === 'compact' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'
                  }`}
                  onClick={() => setClusterFrameSize(currentBoard.id, 'compact')}
                >
                  {t('Compact', 'Compact')}
                </button>
                <button
                  className={`border-l border-slate-300 px-2 py-1 text-xs ${
                    clusterFrameSize === 'full' ? 'bg-slate-700 text-white' : 'hover:bg-slate-100'
                  }`}
                  onClick={() => setClusterFrameSize(currentBoard.id, 'full')}
                >
                  {t('Full', 'Complet')}
                </button>
              </div>
            )}
            <button
              className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
              title={t(
                "Places every cluster along with its codes/notes, same as this board's normal working view",
                'Place chaque cluster avec ses codes/notes, comme dans la vue de travail habituelle de ce tableau'
              )}
              onClick={() => addAllClustersToBoard(currentBoard.id, true)}
            >
              {t('+ Add all clusters and items', '+ Ajouter tous les clusters et leurs cartes')}
            </button>
          </>
        )}

        <div className="ml-auto flex items-center gap-1 text-xs text-slate-500">
          {currentBoard && (
            <button
              className="rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-100"
              title={
                currentBoard.isDefault
                  ? t(
                      'Drop every dragged/resized position on this board and recompute the default grid layout from scratch',
                      'Oublier toutes les positions et tailles modifiées sur ce tableau et recalculer entièrement la grille par défaut'
                    )
                  : t(
                      'Put every cluster back into a nested/contained arrangement — undoes whatever Tree, Radial, or manual dragging left behind',
                      'Remettre chaque cluster dans une disposition imbriquée — annule ce qu’ont laissé Arbre, Radial ou les déplacements manuels'
                    )
              }
              onClick={() => setConfirmingResetLayout(true)}
            >
              {t('Reset placement', 'Réinitialiser la disposition')}
            </button>
          )}
          {currentBoard && (
            <button
              className="rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-100 disabled:opacity-40"
              title={t(
                "Export this board's full layout (not just what's currently visible) as a single-page PDF",
                'Exporter toute la disposition de ce tableau (pas seulement la partie visible) en un PDF d’une seule page'
              )}
              disabled={isExportingPdf}
              onClick={() => void handleExportBoardPdf()}
            >
              {isExportingPdf ? t('Exporting…', 'Export en cours…') : t('Export as PDF', 'Exporter en PDF')}
            </button>
          )}
          <span className="relative">
            <input
              ref={findInputRef}
              className="w-36 rounded border border-slate-300 px-2 py-0.5 text-xs"
              placeholder={t('Find on board… (Ctrl+F)', 'Chercher sur le tableau… (Ctrl+F)')}
              title={t(
                'Type a code, note or cluster name, then Enter — brings it into view',
                'Tapez le nom d’un code, d’une note ou d’un cluster, puis Entrée — pour l’afficher'
              )}
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && findMatches.length > 0) pickFindMatch(findMatches[0])
                if (e.key === 'Escape') {
                  setFindQuery('')
                  e.currentTarget.blur()
                }
              }}
            />
            {findQuery.trim() !== '' && (
              <ul className="absolute right-0 top-full z-30 mt-1 max-h-72 w-72 overflow-auto rounded border border-slate-300 bg-white py-1 text-xs shadow-lg">
                {findMatches.length === 0 && <li className="px-2 py-1 text-slate-400">{t('Nothing on this board matches.', 'Rien ne correspond sur ce tableau.')}</li>}
                {findMatches.map((m) => (
                  <li key={`${m.refType}:${m.refId}`}>
                    <button
                      className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-slate-100"
                      // mousedown, so the pick lands before the input's blur closes the list.
                      onMouseDown={(e) => {
                        e.preventDefault()
                        pickFindMatch(m)
                      }}
                    >
                      <span className="inline-block h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: m.color ?? '#999' }} />
                      <span className="truncate">{m.label}</span>
                      <span className="ml-auto flex-shrink-0 text-[10px] uppercase text-slate-400">{m.refType}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </span>
          <button
            className={`rounded border px-1.5 py-0.5 ${isPlanView ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 hover:bg-slate-100'}`}
            title={t(
              'Plan: the clusters alone, nested, with what each holds — a map of the whole board that fits on screen. Click a cluster there to come back to it here.',
              'Plan : les clusters seuls, imbriqués, avec leur contenu — une carte de tout le tableau qui tient à l’écran. Cliquez sur un cluster pour y revenir ici.'
            )}
            onClick={() => setIsPlanView((v) => !v)}
          >
            {t('Plan', 'Plan')}
          </button>
          {canShowStatementsOnly && (
            <button
              className={`rounded border px-1.5 py-0.5 ${statementsOnly ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 hover:bg-slate-100'}`}
              aria-pressed={statementsOnly}
              title={t(
                'Show only the experiential statements, without the exploratory notes they are drawn from (nor codes)',
                'N’afficher que les énoncés expérientiels, sans les notes exploratoires dont ils sont tirés (ni codes)'
              )}
              onClick={() => {
                const next = !statementsOnlyChoice
                setStatementsOnlyChoice(next)
                try {
                  localStorage.setItem(STATEMENTS_ONLY_KEY, next ? 'on' : 'off')
                } catch {
                  // Kept for this session only.
                }
              }}
            >
              {t('Statements only', 'Énoncés seulement')}
            </button>
          )}
          <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            className="rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-100"
            onClick={handleFitToView}
          >
            {t('Fit view', 'Tout afficher')}
          </button>
          <button
            className="rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-100"
            onClick={() => setZoom(1)}
          >
            {t('Reset zoom', 'Réinitialiser le zoom')}
          </button>
          <button
            className={`rounded border px-1.5 py-0.5 ${isHelpOpen ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 hover:bg-slate-100'}`}
            title={
              isHelpOpen
                ? t('Hide how the board works', 'Masquer le mode d’emploi du tableau')
                : t(
                    'How the board works: zooming, filing cards, nesting and linking',
                    'Mode d’emploi du tableau : zoomer, classer les cartes, imbriquer et relier'
                  )
            }
            aria-expanded={isHelpOpen}
            onClick={() => setIsHelpOpen((v) => !v)}
          >
            ?
          </button>
        </div>
      </div>

      {unfiledNotice && currentBoard && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs">
          <span className="flex-1 text-amber-900">
            {unfiledNotice.length === 1 ? (
              <>
                {language === 'fr' ? (
                  <>
                    « {unfiledNotice[0].label} » a été déposé hors de tout cluster : il n’est donc plus <strong>classé nulle part dans le projet</strong>, pas seulement sur ce tableau.
                  </>
                ) : (
                  <>
                    “{unfiledNotice[0].label}” was dropped outside every cluster, so it is now <strong>unfiled in the whole project</strong>, not just on this board.
                  </>
                )}
              </>
            ) : (
              <>
                {language === 'fr' ? (
                  <>
                    {unfiledNotice.length} cartes ont été déposées hors de tout cluster : elles ne sont donc plus <strong>classées nulle part dans le projet</strong>, pas seulement sur ce tableau.
                  </>
                ) : (
                  <>
                    {unfiledNotice.length} cards were dropped outside every cluster, so they are now <strong>unfiled in the whole project</strong>, not just on this board.
                  </>
                )}
              </>
            )}
          </span>
          <button
            className="flex-shrink-0 rounded border border-amber-300 bg-white px-2 py-1 hover:bg-amber-100"
            onClick={() => {
              undo()
              setUnfiledNotice(null)
            }}
          >
            {t('Undo', 'Annuler')}
          </button>
          <button
            className="flex-shrink-0 rounded border border-amber-300 bg-white px-2 py-1 hover:bg-amber-100"
            title={t('Jump to it on the main board, which shows everything', 'Y aller sur le tableau principal, qui montre tout')}
            onClick={() => {
              const first = unfiledNotice[0]
              setUnfiledNotice(null)
              showOnBoard(first.refType, first.refId)
            }}
          >
            {unfiledNotice.length === 1
              ? t('Show on main board', 'Afficher sur le tableau principal')
              : t('Show the first on main board', 'Afficher la première sur le tableau principal')}
          </button>
          <button
            className="flex-shrink-0 rounded border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
            onClick={() => setUnfiledNotice(null)}
          >
            {t('Dismiss', 'Fermer')}
          </button>
        </div>
      )}

      {exportMessage && (
        <div className="flex items-center gap-2 border-b border-blue-200 bg-blue-50 px-4 py-1.5 text-xs">
          <span className="flex-1 text-slate-700">{exportMessage}</span>
          <button
            className="flex-shrink-0 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
            onClick={() => setExportMessage(null)}
          >
            {t('Dismiss', 'Fermer')}
          </button>
        </div>
      )}

      {confirmingResetLayout && currentBoard && (
        <div className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs">
          <span className="text-slate-700">
            {currentBoard.isDefault
              ? t(
                  "Reset every cluster and item on this board back to its automatic default layout? Any positions you've dragged or resized here will be lost — the underlying codes, notes, and clusters themselves are not affected.",
                  'Remettre chaque cluster et item de ce tableau dans sa disposition automatique par défaut ? Les positions et tailles que vous avez modifiées ici seront perdues — les codes, notes et clusters eux-mêmes ne sont pas touchés.'
                )
              : t(
                  "Put every cluster on this board back into a nested, contained arrangement (like the default board's own layout)? Any positions from Tree, Radial, or manual dragging will be lost — the underlying codes, notes, and clusters themselves are not affected.",
                  'Remettre chaque cluster de ce tableau dans une disposition imbriquée (comme celle du tableau par défaut) ? Les positions issues d’Arbre, de Radial ou des déplacements manuels seront perdues — les codes, notes et clusters eux-mêmes ne sont pas touchés.'
                )}
          </span>
          <button
            className="flex-shrink-0 rounded bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-500"
            onClick={() => {
              resetBoardLayout(currentBoard.id)
              setConfirmingResetLayout(false)
            }}
          >
            {t('Reset', 'Réinitialiser')}
          </button>
          <button
            className="flex-shrink-0 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
            onClick={() => setConfirmingResetLayout(false)}
          >
            {t('Cancel', 'Annuler')}
          </button>
        </div>
      )}

      {confirmingDeleteBoard && currentBoard && (
        <div className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs">
          <span className="text-slate-700">
            {currentBoard.isDefault
              ? t(
                  `Delete "${currentBoard.name}"? This is the default board — it auto-shows every code, note, and cluster, and another board will become the new default in its place. The codes, notes, and clusters themselves are not affected, only this board's own layout.`,
                  `Supprimer « ${currentBoard.name} » ? C’est le tableau par défaut — il montre automatiquement chaque code, note et cluster, et un autre tableau deviendra le tableau par défaut à sa place. Les codes, notes et clusters eux-mêmes ne sont pas touchés, seule la disposition de ce tableau disparaît.`
                )
              : t(
                  `Delete "${currentBoard.name}"? The codes, notes, and clusters placed here are not affected — only this board's own layout is removed.`,
                  `Supprimer « ${currentBoard.name} » ? Les codes, notes et clusters placés ici ne sont pas touchés — seule la disposition de ce tableau disparaît.`
                )}
          </span>
          <button
            className="flex-shrink-0 rounded bg-red-600 px-2 py-1 font-medium text-white hover:bg-red-500"
            onClick={() => {
              deleteBoard(currentBoard.id)
              setConfirmingDeleteBoard(false)
            }}
          >
            {t('Delete', 'Supprimer')}
          </button>
          <button
            className="flex-shrink-0 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
            onClick={() => setConfirmingDeleteBoard(false)}
          >
            {t('Cancel', 'Annuler')}
          </button>
        </div>
      )}

      {linkPendingTarget && (
        <div className="flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 py-1.5 text-xs">
          <span className="text-slate-600">{t('Label this relationship:', 'Nommez cette relation :')}</span>
          <input
            autoFocus
            className="w-64 rounded border border-slate-300 px-2 py-1"
            placeholder={t('e.g. shapes, contrasts with…', 'p. ex. façonne, s’oppose à…')}
            value={linkLabelDraft}
            onChange={(e) => setLinkLabelDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirmPendingLink()
              if (e.key === 'Escape') setLinkPendingTarget(null)
            }}
          />
          <button
            className="rounded bg-sky-600 px-2 py-1 font-medium text-white hover:bg-sky-500"
            onClick={handleConfirmPendingLink}
          >
            {t('Add link', 'Ajouter le lien')}
          </button>
          <button
            className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100"
            onClick={() => setLinkPendingTarget(null)}
          >
            {t('Cancel', 'Annuler')}
          </button>
        </div>
      )}

      {currentBoard && isHelpOpen && (
        <p className="border-b border-slate-100 bg-white px-4 py-1 text-[11px] text-slate-400">
          {currentBoard.isDefault &&
            t(
              'Every code, note, and cluster is shown automatically on this default board. ',
              'Chaque code, note et cluster s’affiche automatiquement sur ce tableau par défaut. '
            )}
          {t(
            "Ctrl/Cmd+scroll to zoom, double-click a cluster's empty space to zoom to it (cluster names stay readable zoomed out) · drop a card into a cluster to file it there (cards inside a cluster are arranged automatically; drop it on empty space to take it out) · hold Shift while dragging a card near another to link them (a plain drop never links); linked cards move together (Ctrl/Cmd+drag to move just one) · drag a cluster into another to nest it there — drop it with the pointer on a cluster's header to put it directly in that cluster, even when it's full (clusters inside a superordinate are arranged automatically and it grows to hold them; drag one out, shift+drag it, or shrink the superordinate past it, to take it out) · resize a top-level cluster around others to nest them · click the × on a connector to unlink · right-click a code/note card for its full info and verbatim excerpts",
            'Ctrl/Cmd+molette pour zoomer, double-cliquez dans l’espace vide d’un cluster pour zoomer dessus (les noms des clusters restent lisibles en vue éloignée) · déposez une carte dans un cluster pour l’y classer (les cartes d’un cluster se rangent automatiquement ; déposez-la dans un espace vide pour l’en sortir) · maintenez Maj en faisant glisser une carte près d’une autre pour les relier (un simple dépôt ne relie jamais) ; les cartes reliées se déplacent ensemble (Ctrl/Cmd+glisser pour n’en déplacer qu’une) · faites glisser un cluster dans un autre pour l’y imbriquer — déposez-le avec le pointeur sur l’en-tête d’un cluster pour le placer directement dans ce cluster, même s’il est plein (les clusters d’un cluster de niveau supérieur se rangent automatiquement et celui-ci s’agrandit pour les contenir ; faites-en glisser un dehors, Maj+glisser, ou rétrécissez le cluster supérieur au-delà, pour l’en sortir) · redimensionnez un cluster de premier niveau autour d’autres pour les imbriquer · cliquez sur le × d’un connecteur pour délier · clic droit sur une carte de code/note pour ses informations complètes et ses extraits textuels'
          )}
          {!currentBoard.isDefault &&
            t(
              ' · "Link clusters" then click two clusters to draw a labeled thematic-map relationship between them',
              ' · « Relier des clusters », puis cliquez sur deux clusters pour tracer entre eux une relation nommée de carte thématique'
            )}
        </p>
      )}

      {!currentBoard ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
          {t(
            'Create a board to start grouping codes, notes, and quotes spatially.',
            'Créez un tableau pour commencer à regrouper spatialement codes, notes et extraits.'
          )}
        </div>
      ) : (
        isPlanView ? (
        <BoardPlanView
          categories={currentBoard?.isDefault ? data.categories : data.categories.filter((c) => clusters.some((cl) => cl.categoryId === c.id))}
          onPick={(categoryId) => {
            setIsPlanView(false)
            requestBoardFocus({ kind: 'ref', refType: 'cluster', refId: categoryId })
          }}
        />
        ) : (
        <div ref={scrollContainerRef} className="flex-1 overflow-auto bg-slate-50">
          <div
            ref={canvasRef}
            className="relative"
            style={{
              width: canvasSize.width,
              height: canvasSize.height,
              transform: `scale(${zoom})`,
              transformOrigin: '0 0'
            }}
          >
            {/* Connector lines only — behind clusters/items. The clickable
                unlink control is a separate layer rendered *after* the cards
                (below) so it's never covered by one: a link's midpoint sits
                in the snap gap between two cards, which is narrower than the
                button itself, so it always overlaps both cards a little. */}
            <svg className="pointer-events-none absolute left-0 top-0" width={canvasSize.width} height={canvasSize.height}>
              <defs>
                <marker
                  id="nesting-edge-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
                </marker>
              </defs>
              {!isMapMode && linkGeometries.map(({ link, ax, ay, bx, by }) => (
                <line key={link.id} x1={ax} y1={ay} x2={bx} y2={by} stroke="#94a3b8" strokeWidth={2} />
              ))}
              {/* Structural parent/child edges — drawn only where the layout
                  (Tree) has broken plain visual containment; see
                  getStructuralNestingEdges. Solid, with its own arrowhead
                  style, clipped to each box's own edge (see boxExitPoint
                  above) so it reads unambiguously as "still nested" —
                  distinct from a labeled, user-authored ClusterLink
                  (rendered separately, after the cards; see below), which
                  keeps its own arrow style but the same edge-clipping. */}
              {nestingEdgeGeometries.map(({ key, ax, ay, bx, by }) => (
                <line
                  key={key}
                  x1={ax}
                  y1={ay}
                  x2={bx}
                  y2={by}
                  stroke="#64748b"
                  strokeWidth={2}
                  markerEnd="url(#nesting-edge-arrow)"
                />
              ))}
              {/* Smart guides — only while actually dragging a cluster (see
                  clusterMoveSnap). Alignment guides span the full canvas on
                  their axis, PowerPoint/Figma-style; distribution guides
                  draw the two equal gaps plus a tick at each of the three
                  centers involved. */}
              {dragState?.kind === 'cluster-move' &&
                clusterMoveSnap?.alignmentGuides.map((guide, i) =>
                  guide.axis === 'x' ? (
                    <line
                      key={`align-${i}`}
                      x1={guide.position}
                      y1={0}
                      x2={guide.position}
                      y2={canvasSize.height}
                      stroke={GUIDE_COLOR}
                      strokeWidth={1}
                      strokeDasharray="4 4"
                    />
                  ) : (
                    <line
                      key={`align-${i}`}
                      x1={0}
                      y1={guide.position}
                      x2={canvasSize.width}
                      y2={guide.position}
                      stroke={GUIDE_COLOR}
                      strokeWidth={1}
                      strokeDasharray="4 4"
                    />
                  )
                )}
              {dragState?.kind === 'cluster-move' &&
                clusterMoveSnap?.distributionGuides.map((guide, i) => {
                  // The dragged cluster's own current center on the axis
                  // perpendicular to the guide — where to draw it across.
                  const crossCenter =
                    guide.axis === 'x'
                      ? dragState.startY + clusterMoveSnap.dy + dragState.startHeight / 2
                      : dragState.startX + clusterMoveSnap.dx + dragState.startWidth / 2
                  const ticks = [guide.beforeCenter, guide.selfCenter, guide.afterCenter]
                  return (
                    <g key={`dist-${i}`}>
                      {guide.axis === 'x' ? (
                        <line
                          x1={guide.beforeCenter}
                          y1={crossCenter}
                          x2={guide.afterCenter}
                          y2={crossCenter}
                          stroke={GUIDE_COLOR}
                          strokeWidth={1}
                          strokeDasharray="2 3"
                        />
                      ) : (
                        <line
                          x1={crossCenter}
                          y1={guide.beforeCenter}
                          x2={crossCenter}
                          y2={guide.afterCenter}
                          stroke={GUIDE_COLOR}
                          strokeWidth={1}
                          strokeDasharray="2 3"
                        />
                      )}
                      {ticks.map((t, j) =>
                        guide.axis === 'x' ? (
                          <line key={j} x1={t} y1={crossCenter - 5} x2={t} y2={crossCenter + 5} stroke={GUIDE_COLOR} strokeWidth={1.5} />
                        ) : (
                          <line key={j} x1={crossCenter - 5} y1={t} x2={crossCenter + 5} y2={t} stroke={GUIDE_COLOR} strokeWidth={1.5} />
                        )
                      )}
                    </g>
                  )
                })}
            </svg>

            {clusters.map((cluster) => {
              const category = categoriesById.get(cluster.categoryId)
              if (!category) return null
              return (
                <ClusterFrame
                  key={cluster.id}
                  cluster={cluster}
                  category={category}
                  depth={getCategoryDepth(data.categories, category.id)}
                  dragState={dragState}
                  liveDelta={clusterMoveDelta}
                  resizePreview={dragNestTarget?.targetClusterId === cluster.id ? dragNestTarget.growSize : null}
                  isNestTarget={dragNestTarget?.targetClusterId === cluster.id}
                  isEnclosedByResize={resizeEnclosedCategoryIds.has(cluster.categoryId)}
                  isExcludedByResize={resizeExcludedCategoryIds.has(cluster.categoryId)}
                  zoom={detailZoom}
                  isMapMode={isMapMode}
                  onZoomTo={() =>
                    fitViewToBounds(cluster.x, cluster.y, cluster.x + cluster.width, cluster.y + cluster.height)
                  }
                  isLinkMode={linkMode}
                  isLinkPicked={linkFromCategoryId === category.id}
                  isDimmed={focusConnectedCategoryIds !== null && !focusConnectedCategoryIds.has(category.id)}
                  isDefaultBoard={currentBoard.isDefault}
                  onPick={() => handlePickClusterForLink(category.id)}
                  onHoverChange={(hovering) => {
                    // On leave, only clear if this cluster is still the
                    // one focused — the mouse entering a new cluster's
                    // frame commonly fires *before* leaving the old one,
                    // and unconditionally clearing on leave would wipe out
                    // the new hover that already landed.
                    if (hovering) setFocusedCategoryId(category.id)
                    else setFocusedCategoryId((prev) => (prev === category.id ? null : prev))
                  }}
                  onStartMove={(e) => {
                    const descendantCategoryIds = getDescendantCategoryIds(data.categories, category.id)
                    const groupCategoryIds = [category.id, ...descendantCategoryIds]
                    const groupCategories = data.categories.filter((c) => groupCategoryIds.includes(c.id))
                    const groupClusters = clusters.filter((c) => groupCategoryIds.includes(c.categoryId))
                    // Nothing is written to the project on mousedown — the
                    // ids below are whatever is currently shown (virtual ones
                    // included), used only to draw the live drag. Creating a
                    // shape here used to take a just-clicked top-level
                    // cluster out of the auto-packing, so a plain click made
                    // its neighbors jump; the commit creates what it needs.
                    const clusterStartPositions: Record<string, Position> = {}
                    for (const c of groupClusters) clusterStartPositions[c.id] = { x: c.x, y: c.y }

                    const memberItemIds: string[] = []
                    const memberStartPositions: Record<string, Position> = {}
                    for (const cat of groupCategories) {
                      for (const item of getClusterMemberItems(items, cat)) {
                        if (memberStartPositions[item.id]) continue
                        memberItemIds.push(item.id)
                        memberStartPositions[item.id] = { x: item.x, y: item.y }
                      }
                    }

                    const grabRect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                    setDragState({
                      kind: 'cluster-move',
                      id: cluster.id,
                      categoryId: category.id,
                      grabOffsetX: (e.clientX - grabRect.left) / zoom,
                      grabOffsetY: (e.clientY - grabRect.top) / zoom,
                      shiftKey: e.shiftKey,
                      startWidth: cluster.width,
                      startHeight: cluster.height,
                      groupClusterIds: groupClusters.map((c) => c.id),
                      clusterStartPositions,
                      memberItemIds,
                      memberStartPositions,
                      startMouseX: e.clientX,
                      startMouseY: e.clientY,
                      startX: cluster.x,
                      startY: cluster.y
                    })
                  }}
                  onStartResize={(e) =>
                    setDragState({
                      kind: 'cluster-resize',
                      id: cluster.id,
                      categoryId: category.id,
                      startMouseX: e.clientX,
                      startMouseY: e.clientY,
                      startWidth: cluster.width,
                      startHeight: cluster.height
                    })
                  }
                />
              )
            })}
            {items.map((item) => {
              const pos = displayPositions.get(item.id) ?? { x: item.x, y: item.y, isSnapping: false }
              if (clusteredItemIds.has(item.id) && !pos.isSnapping) return null
              return (
                <BoardItemCard
                  key={item.id}
                  item={item}
                  boardId={currentBoard.id}
                  x={pos.x}
                  y={pos.y}
                  isDragging={
                    (dragState?.kind === 'item' && dragState.groupItemIds.includes(item.id)) ||
                    (dragState?.kind === 'cluster-move' && dragState.memberItemIds.includes(item.id))
                  }
                  isSnapping={pos.isSnapping}
                  simplified={detailZoom < SIMPLIFIED_CARD_ZOOM && !pos.isSnapping}
                  onStartDrag={(e, realId) => {
                    // A virtual (not-yet-persisted) item materializes into a
                    // real BoardItem right before the drag starts — realId is
                    // its actual id, since item.id (a "virtual:..." marker)
                    // won't exist in boardItems for moveItem to find.
                    const draggedId = realId ?? item.id
                    // Ctrl/Cmd+drag is the escape hatch: move just this one
                    // card, ignoring whatever it's linked to. (Shift is the
                    // snap-link modifier, held during the drag — see
                    // SNAP_POINTER_REACH.)
                    const group = e.ctrlKey || e.metaKey ? new Set([draggedId]) : getLinkedGroup(links, draggedId)
                    // Every snap-link created from here on always connects
                    // two already-real items (see the mouseup handler's own
                    // materialize-before-linking comment), but a link from
                    // *before* that existed could still connect to a
                    // virtual sibling — same "moveItem has nothing to find"
                    // gap this card's own materialization above and
                    // cluster-move's group-materialization both already
                    // close for their own single-item/cluster-drag cases.
                    // Materializing every group member up front here too
                    // means a group drag always has something real to move,
                    // regardless of how old the link connecting it is.
                    const groupItemIds: string[] = []
                    const startPositions: Record<string, Position> = {}
                    for (const gid of group) {
                      if (gid === draggedId) {
                        groupItemIds.push(draggedId)
                        startPositions[draggedId] = { x: item.x, y: item.y }
                        continue
                      }
                      const gItem = items.find((i) => i.id === gid)
                      if (!gItem) continue
                      const realGid = gid.startsWith('virtual:')
                        ? addItemToBoard(currentBoard.id, gItem.refType, gItem.refId, gItem.x, gItem.y)
                        : gid
                      const id = realGid ?? gid
                      groupItemIds.push(id)
                      startPositions[id] = { x: gItem.x, y: gItem.y }
                    }
                    const cardRect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                    setDragState({
                      kind: 'item',
                      id: draggedId,
                      groupItemIds,
                      startMouseX: e.clientX,
                      startMouseY: e.clientY,
                      startPositions,
                      grabOffsetX: (e.clientX - cardRect.left) / zoom,
                      grabOffsetY: (e.clientY - cardRect.top) / zoom
                    })
                  }}
                />
              )
            })}

            {overviewLabels.map((label) => {
              const cluster = clusters.find((c) => c.id === label.id)
              const category = cluster && categoriesById.get(cluster.categoryId)
              if (!category) return null
              // Sizes in screen pixels, converted to canvas units.
              return (
                <div
                  key={`overview:${label.id}`}
                  className="pointer-events-none absolute z-20 overflow-hidden rounded font-semibold text-white shadow"
                  style={{
                    left: label.x,
                    top: label.y,
                    width: label.widthPx / detailZoom,
                    backgroundColor: category.color,
                    fontSize: label.fontPx / detailZoom,
                    lineHeight: OVERVIEW_LINE_HEIGHT,
                    padding: `${OVERVIEW_PAD_Y / detailZoom}px ${OVERVIEW_PAD_X / detailZoom}px`
                  }}
                >
                  {label.lines.map((line, i) => (
                    <div key={i} className="whitespace-nowrap">
                      {line}
                    </div>
                  ))}
                  {label.detail && (
                    <div className="whitespace-nowrap font-normal opacity-90" style={{ fontSize: label.detailFontPx / detailZoom }}>
                      {label.detail}
                    </div>
                  )}
                </div>
              )
            })}

            {highlightBox && (
              <div
                className="board-export-hide pointer-events-none absolute z-30 animate-pulse rounded-md ring-4 ring-amber-400"
                style={{ left: highlightBox.x - 6, top: highlightBox.y - 6, width: highlightBox.width + 12, height: highlightBox.height + 12 }}
              />
            )}

            {/* Thematic-map cluster links render in their own layer *after*
                every card, not behind them like the plain item links and
                structural edges above — a cluster link routinely spans a
                whole cluster's width, crossing straight through however
                many code/note cards sit in its path; kept behind cards
                (the original placement) meant both the line and, worse,
                its label — the actual analytic content of the
                relationship — regularly vanished under whichever card
                happened to be in the way. Same reasoning as the delete
                button just below, which already had to move here for
                exactly this reason. */}
            <svg className="pointer-events-none absolute left-0 top-0" width={canvasSize.width} height={canvasSize.height}>
              <defs>
                <marker
                  id="cluster-link-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
                </marker>
              </defs>
              {clusterLinkGeometries.map(({ link, ax, ay, bx, by, midX, midY, curved, controlX, controlY }) => {
                // Dimmed alongside the clusters (see focusConnectedCategoryIds)
                // when a focus is active and this link doesn't directly touch
                // the focused cluster — a link between two *other* clusters
                // that both happen to be neighbors of the focused one is
                // still not itself a relationship of the focused cluster, so
                // this checks the link's own endpoints, not just membership
                // in the neighbor set.
                const isDimmed =
                  focusConnectedCategoryIds !== null &&
                  link.fromCategoryId !== focusedCategoryId &&
                  link.toCategoryId !== focusedCategoryId
                const opacity = isDimmed ? 0.25 : 1
                // An undirected link (no arrowhead) is otherwise visually
                // identical to a directed one whose arrowhead just isn't
                // showing for some other reason — dashing it makes "this is
                // deliberately non-directional" legible on its own, not just
                // inferred from an absence.
                const dashArray = link.directed ? undefined : '7 5'
                return (
                  <g key={link.id} className="transition-opacity duration-150" style={{ opacity }}>
                    {curved ? (
                      <path
                        d={`M ${ax} ${ay} Q ${controlX} ${controlY} ${bx} ${by}`}
                        fill="none"
                        stroke="#475569"
                        strokeWidth={2}
                        strokeDasharray={dashArray}
                        markerEnd={link.directed ? 'url(#cluster-link-arrow)' : undefined}
                      />
                    ) : (
                      <line
                        x1={ax}
                        y1={ay}
                        x2={bx}
                        y2={by}
                        stroke="#475569"
                        strokeWidth={2}
                        strokeDasharray={dashArray}
                        markerEnd={link.directed ? 'url(#cluster-link-arrow)' : undefined}
                      />
                    )}
                    {link.label && (
                      <>
                        {/* Sized and weighted to hold up once the whole
                            board (easily several thousand px across, once
                            more than a couple of superclusters are on it)
                            gets shrunk to fit one exported page — a small,
                            thin, pale label reads fine at 100% on screen
                            but disappears into little more than a smudge
                            at that scale. */}
                        <rect
                          x={midX - (link.label.length * 3.8 + 7)}
                          y={midY - 10}
                          width={link.label.length * 7.6 + 14}
                          height={20}
                          rx={4}
                          fill="white"
                          stroke="#94a3b8"
                          strokeWidth={1.25}
                        />
                        <text
                          x={midX}
                          y={midY + 4.5}
                          textAnchor="middle"
                          fontSize={13}
                          fontWeight={600}
                          fill="#1e293b"
                        >
                          {link.label}
                        </text>
                      </>
                    )}
                  </g>
                )
              })}
            </svg>

            {/* Unlink buttons render last (on top of every card) so a link's
                midpoint — which sits in a snap gap narrower than the button
                itself — is never covered by the cards it overlaps. */}
            <div
              className="pointer-events-none absolute left-0 top-0"
              style={{ width: canvasSize.width, height: canvasSize.height }}
            >
              {!isMapMode && linkGeometries.map(({ link, midX, midY }) => (
                <button
                  key={link.id}
                  className="board-export-hide pointer-events-auto absolute flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-slate-400 bg-white text-[10px] leading-none text-slate-500 shadow hover:border-red-400 hover:text-red-500"
                  style={{ left: midX, top: midY }}
                  title={t('Unlink', 'Délier')}
                  onClick={() => unlinkItemsAction(link.id)}
                >
                  ×
                </button>
              ))}
              {/* Offset below the label rather than centered on it (unlike the
                  item-unlink button above, which sits on a bare line with
                  nothing else to cover) so this never sits on top of the
                  cluster-link's own label text. */}
              {clusterLinkGeometries.map(({ link, midX, midY }) => (
                <button
                  key={link.id}
                  className="board-export-hide pointer-events-auto absolute flex h-4 w-4 -translate-x-1/2 items-center justify-center rounded-full border border-slate-400 bg-white text-[10px] leading-none text-slate-500 shadow hover:border-red-400 hover:text-red-500"
                  style={{ left: midX, top: midY + 12 }}
                  title={t('Remove this relationship', 'Supprimer cette relation')}
                  onClick={() => deleteClusterLink(link.id)}
                >
                  ×
                </button>
              ))}
            </div>
          </div>
        </div>
        )
      )}
    </div>
  )
}

export default BoardView
