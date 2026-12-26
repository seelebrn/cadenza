import { create } from 'zustand'
import { importLlmCodes, parseLlmCodes, type LlmImportReport } from '@shared/llmCodesImport'
import { applyMethod as applyMethodOp, ensureInterviewFolders, fileStatementInFolder, type Method } from '@shared/methods'
import { t } from '../lib/i18n'
import type { QdpxImportReport } from '@shared/refiQda'
import type {
  BackupEntry,
  BoardItem,
  BoardRecord,
  CategoryKind,
  NoteAttachment,
  ProjectData,
  RecentProjectEntry,
  SerializedAssets,
  TagKind
} from '@shared/types'
import {
  addCode as addCodeOp,
  applyCodeToSelection as applyCodeToSelectionOp,
  deleteCode as deleteCodeOp,
  ensureSegment as ensureSegmentOp,
  mergeCodes as mergeCodesOp,
  removeCoding as removeCodingOp,
  moveSegment as moveSegmentOp,
  renameCode as renameCodeOp,
  reparentCode as reparentCodeOp,
  setCodeColor as setCodeColorOp,
  setCodeDefinition as setCodeDefinitionOp
} from '@shared/projectOps'
import {
  addNote as addNoteOp,
  addNoteCategory as addNoteCategoryOp,
  addNoteToSelection as addNoteToSelectionOp,
  deleteNote as deleteNoteOp,
  deleteNoteCategory as deleteNoteCategoryOp,
  renameNoteCategory as renameNoteCategoryOp,
  setNoteCategoryColor as setNoteCategoryColorOp,
  updateNote as updateNoteOp
} from '@shared/notesOps'
import {
  addCodeToCategory as addCodeToCategoryOp,
  addNoteToCategory as addNoteToCategoryOp,
  addSegmentToCategory as addSegmentToCategoryOp,
  createCategory as createCategoryOp,
  createClusterLink as createClusterLinkOp,
  deleteCategory as deleteCategoryOp,
  deleteClusterLink as deleteClusterLinkOp,
  reconcileSoleCategoryMembership as reconcileSoleCategoryMembershipOp,
  removeCodeFromCategory as removeCodeFromCategoryOp,
  removeNoteFromCategory as removeNoteFromCategoryOp,
  removeSegmentFromCategory as removeSegmentFromCategoryOp,
  renameCategory as renameCategoryOp,
  reparentCategory as reparentCategoryOp,
  setCategoryColor as setCategoryColorOp,
  setCategoryDefinition as setCategoryDefinitionOp,
  setCategoryGroupTheme as setCategoryGroupThemeOp,
  setCategorySynthesis as setCategorySynthesisOp,
  mergeQuestions as mergeQuestionsOp,
  splitQuestion as splitQuestionOp,
  updateClusterLink as updateClusterLinkOp
} from '@shared/categoryOps'
import {
  deleteAttribute as deleteAttributeOp,
  editParagraph as editParagraphOp,
  removeDocumentAttribute as removeDocumentAttributeOp,
  renameAttribute as renameAttributeOp,
  renameDocument as renameDocumentOp,
  setDocumentAttribute as setDocumentAttributeOp
} from '@shared/documentOps'
import {
  addAllClustersToBoard as addAllClustersToBoardOp,
  addClusterSubtreeToBoard as addClusterSubtreeToBoardOp,
  addAllCodesToBoard as addAllCodesToBoardOp,
  addAllNotesToBoard as addAllNotesToBoardOp,
  addItemToBoard as addItemToBoardOp,
  applyClusterLayoutWithMembers as applyClusterLayoutWithMembersOp,
  assignItemToCluster as assignItemToClusterOp,
  computeNestedLayout,
  computeRadialLayout,
  computeTreeLayout,
  createBoard as createBoardOp,
  createClusterForCategory as createClusterForCategoryOp,
  createClusterWithNewCategory as createClusterWithNewCategoryOp,
  deleteBoard as deleteBoardOp,
  deleteCategoryOnBoard as deleteCategoryOnBoardOp,
  deleteCluster as deleteClusterOp,
  detachClustersFrom as detachClustersFromOp,
  forgetItemPositionIfUnclustered as forgetItemPositionIfUnclusteredOp,
  reparentCategoryOnBoard as reparentCategoryOnBoardOp,
  getDefaultBoardId,
  growAncestorClustersToFit as growAncestorClustersToFitOp,
  growClusterToFitOwnMembers as growClusterToFitOwnMembersOp,
  linkItems as linkItemsOp,
  ensureClusterShape as ensureClusterShapeOp,
  materializeChildClusters as materializeChildClustersOp,
  resolveItemOverlaps as resolveItemOverlapsOp,
  resolveSiblingOverlaps as resolveSiblingOverlapsOp,
  materializeSiblingClusters as materializeSiblingClustersOp,
  moveCluster as moveClusterOp,
  moveItem as moveItemOp,
  reassignRefCategoryMembership as reassignRefCategoryMembershipOp,
  removeItemFromBoard as removeItemFromBoardOp,
  renameBoard as renameBoardOp,
  renestClustersCleanly as renestClustersCleanlyOp,
  resetDefaultBoardClusterLayout as resetDefaultBoardClusterLayoutOp,
  resizeCluster as resizeClusterOp,
  setBoardClusterFrameSize as setBoardClusterFrameSizeOp,
  setBoardClusterLinkStyle as setBoardClusterLinkStyleOp,
  unassignItemFromCluster as unassignItemFromClusterOp,
  unlinkItems as unlinkItemsOp
} from '@shared/boardOps'
import { useWorkspaceUiStore } from './workspaceUiStore'

interface ProjectState {
  data: ProjectData | null
  assets: SerializedAssets
  filePath: string | null
  isDirty: boolean
  isSaving: boolean
  isImporting: boolean
  recent: RecentProjectEntry[]
  error: string | null
  /** Undo/redo history — snapshots of `data` (not assets: see importDocument).
   * Structural sharing between snapshots (every op spreads `{ ...data,
   * changedField }` rather than deep-cloning) keeps this cheap even with
   * many entries. */
  past: ProjectData[]
  future: ProjectData[]

  loadRecent: () => Promise<void>
  removeRecent: (filePath: string) => Promise<void>
  newProject: (name: string, method?: Method) => Promise<void>
  /** Sets the project up for another method (shows its tools, adds its note types). */
  setMethod: (method: Method) => void
  openProject: () => Promise<void>
  openRecent: (filePath: string) => Promise<void>
  /** Opens the bundled example project via a save-a-copy dialog (see
   * ProjectHome's "Explore an example" button). No-op if the user cancels. */
  openExample: (method?: Method) => Promise<void>
  save: () => Promise<void>
  saveAs: () => Promise<void>
  closeProject: () => void
  /** Every automatic backup on file for the current project, oldest first. */
  listBackups: () => Promise<BackupEntry[]>
  /** Loads one backup as the working project — as a copy, not tied to the
   * file it was recovered from, so it comes back dirty/unsaved and the
   * next save must go through Save As. */
  restoreBackup: (fileName: string) => Promise<void>
  /** Writes the open project as a REFI-QDA exchange file (.qdpx) for other
   * QDA tools / archiving; resolves to the saved path, or null if canceled. */
  exportQdpx: () => Promise<string | null>
  /** Opens a .qdpx (from NVivo, MAXQDA, ATLAS.ti, QualCoder…) as a new,
   * unsaved project. Resolves to what was and wasn't brought in, or null
   * if canceled. */
  importQdpx: () => Promise<QdpxImportReport | null>
  /** Imports LLM-coded data into the open project (one undo step), or into a
   * new one of the given method when none is open. */
  importLlmCodes: (method?: Method) => Promise<LlmImportReport | null>
  /** Apply a change to the current project and (if already saved once) autosave it.
   * Records one undo step per call, UNLESS called from inside withBatch. */
  updateProject: (updater: (data: ProjectData) => ProjectData) => void
  /** Runs `fn` (which should call other store actions, each of which calls
   * updateProject internally) as a single undo step instead of one per
   * call — e.g. a board drag that moves several linked items and re-
   * evaluates cluster membership in one gesture should undo as that one
   * gesture, not item-by-item. Nests safely (only the outermost call
   * records history). */
  withBatch: (fn: () => void) => void
  undo: () => void
  redo: () => void
  renameProject: (name: string) => void
  importDocument: () => Promise<void>

  // Codebook / coding
  addCode: (input: { name: string; kind: TagKind; color: string; definition?: string; parentId?: string | null }) => string | null
  renameCode: (codeId: string, name: string) => void
  setCodeColor: (codeId: string, color: string) => void
  setCodeDefinition: (codeId: string, definition: string) => void
  reparentCode: (codeId: string, parentId: string | null) => void
  deleteCode: (codeId: string) => void
  mergeCodes: (sourceId: string, targetId: string) => void
  applyCodeToSelection: (documentId: string, start: number, end: number, text: string, codeId: string) => void
  removeCoding: (codingId: string) => void
  /** "Adjust the passage": moves a segment, with all that's attached to it. */
  moveSegment: (segmentId: string, documentId: string, start: number, end: number, text: string) => void

  // Notes / memos
  addNote: (
    attachedTo: NoteAttachment,
    question: string | null,
    answer: string,
    tags: string[],
    noteCategoryId: string | null
  ) => string | null
  addNoteToSelection: (
    documentId: string,
    start: number,
    end: number,
    text: string,
    question: string | null,
    answer: string,
    tags: string[],
    noteCategoryId: string | null,
    derivedFrom?: string[]
  ) => string | null
  updateNote: (
    noteId: string,
    patch: { question?: string | null; answer?: string; tags?: string[]; noteCategoryId?: string | null }
  ) => void
  deleteNote: (noteId: string) => void

  // Note category catalog (thematic/linguistic/conceptual, etc.)
  addNoteCategory: (name: string, color: string) => string | null
  renameNoteCategory: (categoryId: string, name: string) => void
  setNoteCategoryColor: (categoryId: string, color: string) => void
  deleteNoteCategory: (categoryId: string) => void

  // Categories (emergent theme or AQA-style question cluster) — also the
  // board's only clustering concept; see boardOps.ts.
  createCategory: (name: string, kind: CategoryKind, color: string, parentCategoryId?: string | null) => string | null
  renameCategory: (categoryId: string, name: string) => void
  setCategoryColor: (categoryId: string, color: string) => void
  /** The theme's own write-up — same idea as setCodeDefinition, on
   * CategoryRecord.definition instead of CodeNode.definition. */
  setCategoryDefinition: (categoryId: string, definition: string) => void
  setCategoryGroupTheme: (categoryId: string, groupTheme: boolean) => void
  /** A cluster standing for one interview: its participant's folder (IPA). */
  createFolder: (documentId: string, name: string, color: string) => string | null
  setCategorySynthesis: (categoryId: string, synthesis: string) => void
  /** AQA: merge one question into another (see categoryOps). */
  mergeQuestions: (fromId: string, intoId: string) => void
  /** AQA: split some answers off a question into a new one beside it. */
  splitQuestion: (fromId: string, name: string, noteIds: string[], color: string) => string | null
  /** Paragraph or line numbers in the reader, and how passages are cited. */
  setNumbering: (numbering: 'none' | 'paragraph' | 'line') => void
  reparentCategory: (categoryId: string, parentCategoryId: string | null) => void
  /** Same as reparentCategory, but board-aware for a nesting change that
   * has no board-drag position behind it (the Workspace tree, Analysis):
   * the cluster takes its slot in the destination's grid, or — when pulled
   * out to the top level — is pinned exactly where it was shown, and
   * nothing else on the default board moves. See reparentCategoryOnBoard.
   * BoardView keeps calling plain reparentCategory, since a board drag
   * already positions everything itself. */
  reparentCategoryAndReflowBoard: (categoryId: string, parentCategoryId: string | null) => void
  /** Deletes a category; its children are promoted one level and, on the
   * default board, stay exactly where they were shown. */
  deleteCategory: (categoryId: string) => void
  addCodeToCategory: (categoryId: string, codeId: string) => void
  removeCodeFromCategory: (categoryId: string, codeId: string) => void
  addNoteToCategory: (categoryId: string, noteId: string) => void
  removeNoteFromCategory: (categoryId: string, noteId: string) => void
  /** Board-aware membership changes for the Workspace codebook/notes trees
   * (no board-drag position behind them). A card joining a cluster simply
   * takes its grid slot there (the cluster sizes itself); a card leaving
   * its last cluster forgets its stale stored position so it lands in the
   * flat unclustered area. Nothing else on the board moves. BoardView
   * keeps calling the plain actions, since dragging an item into/out of a
   * cluster on the board already positions everything itself. */
  addCodeToCategoryAndReflowBoard: (categoryId: string, codeId: string) => void
  removeCodeFromCategoryAndReflowBoard: (categoryId: string, codeId: string) => void
  addNoteToCategoryAndReflowBoard: (categoryId: string, noteId: string) => void
  removeNoteFromCategoryAndReflowBoard: (categoryId: string, noteId: string) => void
  removeSegmentFromCategory: (categoryId: string, segmentId: string) => void
  /** Files a text span under a category as a raw quote, creating/reusing
   * its Segment the same way coding/memoing does. */
  fileSpanUnderCategory: (
    documentId: string,
    start: number,
    end: number,
    text: string,
    categoryId: string
  ) => void

  // Editing the imported source text itself
  editParagraph: (documentId: string, paragraphIndex: number, newText: string) => void
  renameDocument: (documentId: string, title: string) => void
  // Case attributes — see DocumentRecord.attributes / documentOps.ts.
  setDocumentAttribute: (documentId: string, name: string, value: string) => void
  removeDocumentAttribute: (documentId: string, name: string) => void
  /** Renames the attribute on every document that has it. */
  renameAttribute: (oldName: string, newName: string) => void
  /** Removes the attribute from every document. */
  deleteAttribute: (name: string) => void

  // Visual grouping board
  createBoard: (name: string) => string | null
  renameBoard: (boardId: string, name: string) => void
  /** How this board's ClusterLinks are drawn — see BoardRecord.clusterLinkStyle. */
  setClusterLinkStyle: (boardId: string, style: 'curved' | 'straight') => void
  /** How this board's cluster frames are sized — see BoardRecord.
   * clusterFrameSize. Also immediately re-lays-out (and resizes) every
   * cluster already on the board to match, not just future additions. */
  setClusterFrameSize: (boardId: string, size: 'compact' | 'full') => void
  deleteBoard: (boardId: string) => void
  addItemToBoard: (boardId: string, refType: BoardItem['refType'], refId: string, x: number, y: number) => string | null
  moveItem: (itemId: string, x: number, y: number) => void
  removeItemFromBoard: (itemId: string) => void
  /** Places an existing category as a cluster on a board (no-ops if already placed there). */
  createClusterForCategory: (
    boardId: string,
    categoryId: string,
    x: number,
    y: number,
    width: number,
    height: number
  ) => string | null
  /** Creates a brand-new category and places it as a cluster in one step. */
  createClusterWithNewCategory: (
    boardId: string,
    name: string,
    kind: CategoryKind,
    color: string,
    x: number,
    y: number,
    width: number,
    height: number
  ) => string | null
  moveCluster: (clusterId: string, x: number, y: number) => void
  resizeCluster: (clusterId: string, width: number, height: number) => void
  /** Removes the cluster's shape from this board only — the category (and its membership) survives. */
  deleteCluster: (clusterId: string) => void
  /** Gives every still-virtual sibling of categoryId (same parent, or the
   * whole root-level group if it has none) a real, pinned shape at its
   * current auto-computed position — call before resizing/moving a
   * cluster for the first time, so the masonry auto-layout's reflow can
   * never again shove an untouched sibling into overlapping something
   * else as a side effect. See materializeSiblingClusters' own comment. */
  materializeSiblingClusters: (boardId: string, categoryId: string) => void
  /** Pins every still-virtual direct child of parentCategoryId (or every
   * still-virtual root, if null) at its current position — call right
   * *before* a cluster joins that group, so joining can't shift anything
   * already there. See materializeChildClusters' own comment. */
  materializeChildClusters: (boardId: string, parentCategoryId: string | null) => void
  /** Gives categoryId a stored shape where it's shown, pinning the whole
   * top-level group first, if it has none yet — the only safe way to start
   * storing a cluster's position. See ensureClusterShape. */
  ensureClusterShape: (boardId: string, categoryId: string) => void
  /** Used when a resize newly encloses one or more other clusters,
   * nesting them into the resizing cluster all at once — drops each newly-
   * nested cluster's own explicit shape and re-packs the destination's
   * entire children set (new arrivals plus whatever was already there)
   * fresh, so it reads as a clean grid instead of an overlapping mess,
   * then pins the result and grows the parent to fit it. See
   * renestClustersCleanly's own comment. */
  renestClustersCleanly: (boardId: string, parentCategoryId: string, newChildCategoryIds: string[]) => void
  /** Pushes any explicit sibling that categoryId's box now overlaps out
   * of its way to the nearest free spot — call after a cluster is resized
   * or dropped, so it never silently covers a neighbor. See
   * resolveSiblingOverlaps' own comment. */
  resolveSiblingOverlaps: (boardId: string, categoryId: string) => void
  /** Pushes any explicit card the just-dropped cards (anchorItemIds) now
   * cover to the nearest free spot, growing their clusters to fit — call
   * after an item drop, so cards never stack. See resolveItemOverlaps. */
  resolveItemOverlaps: (boardId: string, anchorItemIds: string[]) => void
  /** Takes the given nested clusters out of categoryId, each pinned as a
   * top-level cluster right where it was shown — what shrinking a
   * superordinate so they no longer fit inside it means. See
   * detachClustersFrom's own comment. */
  detachClustersFrom: (boardId: string, categoryId: string, childCategoryIds: string[]) => void
  /** Grows (materializing, if still virtual) categoryId's own box to fit
   * its current membership, if it isn't already big enough — call after a
   * board drag adds a new member to an already-placed cluster. */
  growClusterToFitOwnMembers: (boardId: string, categoryId: string) => void
  /** Walks up categoryId's parent chain, growing (and materializing, if
   * still virtual) each ancestor just enough to keep containing it —
   * call after any operation that can grow a nested cluster's own size. */
  growAncestorClustersToFit: (boardId: string, categoryId: string) => void
  assignItemToCluster: (clusterId: string, refType: BoardItem['refType'], refId: string) => void
  unassignItemFromCluster: (clusterId: string, refType: BoardItem['refType'], refId: string) => void
  /** Removes a ref from every category EXCEPT targetCategoryId (or every
   * category at all, if null) — cleans up any accidental multi-membership
   * rather than just adding to a new one and hoping nothing was left
   * behind in an old one. See reconcileSoleCategoryMembership's own
   * comment for why this matters. */
  reconcileSoleCategoryMembership: (
    refType: BoardItem['refType'],
    refId: string,
    targetCategoryId: string | null
  ) => void
  /** Same end state as reconcileSoleCategoryMembership, then adds the ref
   * to the new category — the one entry point a board drag uses for a
   * membership change. See reassignRefCategoryMembership's own comment. */
  reassignRefCategoryMembership: (
    boardId: string,
    refType: BoardItem['refType'],
    refId: string,
    newCategoryId: string | null
  ) => void
  addAllCodesToBoard: (boardId: string) => void
  addAllNotesToBoard: (boardId: string) => void
  /** includeMembers (default true): also place each cluster's member
   * codes/notes, or just the empty cluster frames — "+ Add all clusters"
   * vs. "+ Add all clusters and items" in the toolbar. compact (default
   * false, only meaningful alongside includeMembers: false): size every
   * frame down to just its header, ignoring how many codes/notes it
   * holds — see computeCategoryLayout's own compact option. */
  addAllClustersToBoard: (boardId: string, includeMembers?: boolean, compact?: boolean) => void
  /** "Open on a board": a new board named after the cluster, holding it,
   * its sub-clusters and their codes and notes, opened and fitted to
   * view. One undo step. Returns the board's id. */
  openCategoryOnBoard: (categoryId: string) => string | null
  /** "Show on board": switches to the default board (which shows every
   * code, note and cluster) and brings the element into view. */
  showOnBoard: (refType: 'code' | 'note' | 'cluster', refId: string) => void
  linkItems: (boardId: string, itemAId: string, itemBId: string) => void
  unlinkItems: (linkId: string) => void
  /** The "Reset placement" button. On the default board: drops every
   * explicit cluster shape and clustered item position, so it recomputes
   * fresh from the current category structure (resetDefaultBoardClusterLayout
   * doesn't itself check board.isDefault, and a non-default board has no
   * auto-layout fallback to recompute *to* — dropping shapes there would
   * just empty the board out, so that path is default-board-only). On any
   * other board: repositions every cluster already there back into the
   * same nested/contained masonry pack via computeNestedLayout — the only
   * way back to a contained arrangement once Tree, Radial, or manual
   * dragging has moved things, since none of those restore containment on
   * their own. */
  resetBoardLayout: (boardId: string) => void

  // Cluster links (labeled thematic-map relationships) + alternate layouts
  createClusterLink: (fromCategoryId: string, toCategoryId: string, label: string, directed: boolean) => string | null
  updateClusterLink: (linkId: string, changes: { label?: string; directed?: boolean }) => void
  deleteClusterLink: (linkId: string) => void
  /** One-click re-arrangements for a curated (non-default) board built as a
   * figure — purely repositions the clusters already there, same
   * non-destructive contract as resetBoardLayout: never touches which
   * clusters exist, their links, or anything off this one board. No-ops on
   * the default board, which has its own auto-layout already. */
  applyTreeLayout: (boardId: string) => void
  applyRadialLayout: (boardId: string, focusCategoryId: string | null) => void
}

const AUTOSAVE_DELAY_MS = 1500
let autosaveTimer: ReturnType<typeof setTimeout> | null = null

function scheduleAutosave(get: () => ProjectState): void {
  if (!get().filePath) return // nothing to autosave to until the first explicit save
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    void get().save()
  }, AUTOSAVE_DELAY_MS)
}

const MAX_HISTORY = 50

// Module-level (not store state) since withBatch needs to track "am I
// already inside a batch" across nested calls without that bookkeeping
// itself going through set()/triggering renders.
let batchDepth = 0
let batchBaselineData: ProjectData | null = null

export const useProjectStore = create<ProjectState>((set, get) => ({
  data: null,
  assets: {},
  filePath: null,
  isDirty: false,
  isSaving: false,
  isImporting: false,
  recent: [],
  error: null,
  past: [],
  future: [],

  loadRecent: async () => {
    const recent = await window.api.project.getRecent()
    set({ recent })
  },

  removeRecent: async (filePath) => {
    const recent = await window.api.project.removeRecent(filePath)
    set({ recent })
  },

  newProject: async (name, method) => {
    const data = await window.api.project.create(name, method)
    set({ data, assets: {}, filePath: null, isDirty: true, error: null, past: [], future: [] })
    useWorkspaceUiStore.getState().resetForProjectSwitch()
  },

  openProject: async () => {
    try {
      const result = await window.api.project.openDialog()
      if (!result) return
      set({
        data: result.data,
        assets: result.assets,
        filePath: result.filePath,
        isDirty: false,
        error: null,
        past: [],
        future: []
      })
      useWorkspaceUiStore.getState().resetForProjectSwitch()
      await get().loadRecent()
    } catch (e) {
      set({ error: t(`Could not open project: ${(e as Error).message}`, `Impossible d'ouvrir le projet : ${(e as Error).message}`) })
    }
  },

  openRecent: async (filePath) => {
    try {
      const result = await window.api.project.openPath(filePath)
      set({
        data: result.data,
        assets: result.assets,
        filePath: result.filePath,
        isDirty: false,
        error: null,
        past: [],
        future: []
      })
      useWorkspaceUiStore.getState().resetForProjectSwitch()
      await get().loadRecent()
    } catch (e) {
      set({ error: t(`Could not open ${filePath}: ${(e as Error).message}`, `Impossible d'ouvrir ${filePath} : ${(e as Error).message}`) })
    }
  },

  openExample: async (method) => {
    try {
      const result = await window.api.project.openExample(method)
      if (!result) return
      set({
        data: result.data,
        assets: result.assets,
        filePath: result.filePath,
        isDirty: false,
        error: null,
        past: [],
        future: []
      })
      useWorkspaceUiStore.getState().resetForProjectSwitch()
      await get().loadRecent()
    } catch (e) {
      set({ error: t(`Could not open the example project: ${(e as Error).message}`, `Impossible d'ouvrir le projet d'exemple : ${(e as Error).message}`) })
    }
  },

  save: async () => {
    const { data, assets, filePath } = get()
    if (!data) return
    set({ isSaving: true, error: null })
    try {
      const result = await window.api.project.save(data, assets, filePath)
      if (!result) return // user canceled the implicit save-as dialog
      set({ filePath: result.filePath, isDirty: false })
      await get().loadRecent()
    } catch (e) {
      set({ error: t(`Could not save project: ${(e as Error).message}`, `Impossible d'enregistrer le projet : ${(e as Error).message}`) })
    } finally {
      set({ isSaving: false })
    }
  },

  saveAs: async () => {
    const { data, assets } = get()
    if (!data) return
    set({ isSaving: true, error: null })
    try {
      const result = await window.api.project.saveAs(data, assets)
      if (!result) return
      set({ filePath: result.filePath, isDirty: false })
      await get().loadRecent()
    } catch (e) {
      set({ error: t(`Could not save project: ${(e as Error).message}`, `Impossible d'enregistrer le projet : ${(e as Error).message}`) })
    } finally {
      set({ isSaving: false })
    }
  },

  closeProject: () => {
    if (autosaveTimer) clearTimeout(autosaveTimer)
    set({ data: null, assets: {}, filePath: null, isDirty: false, error: null, past: [], future: [] })
    useWorkspaceUiStore.getState().resetForProjectSwitch()
  },

  listBackups: async () => {
    const { data } = get()
    if (!data) return []
    return window.api.project.listBackups(data.id)
  },

  exportQdpx: async () => {
    const { data } = get()
    if (!data) return null
    try {
      return await window.api.project.exportQdpx(data)
    } catch (e) {
      set({ error: t(`Could not export: ${(e as Error).message}`, `Impossible d'exporter : ${(e as Error).message}`) })
      return null
    }
  },

  importQdpx: async () => {
    try {
      const result = await window.api.project.importQdpx()
      if (!result) return null
      set({ data: result.data, assets: {}, filePath: null, isDirty: true, error: null, past: [], future: [] })
      useWorkspaceUiStore.getState().resetForProjectSwitch()
      return result.report
    } catch (e) {
      set({ error: t(`Could not import: ${(e as Error).message}`, `Impossible d'importer : ${(e as Error).message}`) })
      return null
    }
  },

  importLlmCodes: async (method) => {
    set({ error: null })
    try {
      const file = await window.api.project.importLlmCodesDialog()
      if (!file) return null
      const parsed = parseLlmCodes(file.raw)
      if ('error' in parsed) throw new Error(parsed.error)
      const { payload } = parsed
      if (get().data) {
        let report: LlmImportReport | null = null
        get().updateProject((data) => {
          const result = importLlmCodes(data, payload)
          report = result.report
          // Nothing new (same file again): not an undo step.
          const r = result.report
          const added = r.codes + r.documentsCreated + r.segments + r.codings + r.notes
          return added > 0 ? result.data : data
        })
        return report
      }
      const empty = await window.api.project.create(payload.study?.trim() || t('LLM coding', 'Codage LLM'), method)
      const result = importLlmCodes(empty, payload)
      set({ data: result.data, assets: {}, filePath: null, isDirty: true, error: null, past: [], future: [] })
      useWorkspaceUiStore.getState().resetForProjectSwitch()
      return result.report
    } catch (e) {
      set({ error: t(`Could not import: ${(e as Error).message}`, `Impossible d'importer : ${(e as Error).message}`) })
      return null
    }
  },

  restoreBackup: async (fileName) => {
    const { data } = get()
    if (!data) return
    set({ error: null })
    try {
      const result = await window.api.project.restoreBackup(data.id, fileName)
      set({
        data: result.data,
        assets: result.assets,
        filePath: result.filePath,
        isDirty: true,
        past: [],
        future: []
      })
    } catch (e) {
      set({ error: t(`Could not restore this backup: ${(e as Error).message}`, `Impossible de restaurer cette sauvegarde : ${(e as Error).message}`) })
    }
  },

  updateProject: (updater) => {
    const { data, past } = get()
    if (!data) return
    const nextData = updater(data)
    if (nextData === data) return // no-op update (e.g. addItemToBoard on an already-placed ref) — not an undo step

    if (batchDepth === 0) {
      set({ data: nextData, past: [...past, data].slice(-MAX_HISTORY), future: [], isDirty: true })
    } else {
      // Inside a batch: apply the change immediately (so later calls in the
      // same batch see it), but only remember the state from BEFORE the
      // very first change in this batch — that's the one undo step the
      // whole batch collapses into once it ends.
      if (batchBaselineData === null) batchBaselineData = data
      set({ data: nextData, isDirty: true })
    }
    scheduleAutosave(get)
  },

  withBatch: (fn) => {
    const isOutermost = batchDepth === 0
    batchDepth++
    try {
      fn()
    } finally {
      batchDepth--
      if (isOutermost) {
        if (batchBaselineData !== null) {
          const { past } = get()
          set({ past: [...past, batchBaselineData].slice(-MAX_HISTORY), future: [] })
        }
        batchBaselineData = null
      }
    }
  },

  undo: () => {
    const { data, past, future } = get()
    if (!data || past.length === 0) return
    const previous = past[past.length - 1]
    set({ data: previous, past: past.slice(0, -1), future: [data, ...future].slice(0, MAX_HISTORY), isDirty: true })
    scheduleAutosave(get)
  },

  redo: () => {
    const { data, past, future } = get()
    if (!data || future.length === 0) return
    const next = future[0]
    set({ data: next, past: [...past, data].slice(-MAX_HISTORY), future: future.slice(1), isDirty: true })
    scheduleAutosave(get)
  },

  renameProject: (name) => get().updateProject((data) => ({ ...data, name })),

  importDocument: async () => {
    set({ isImporting: true, error: null })
    try {
      const result = await window.api.document.importDialog()
      if (!result) return
      const { document, assetBytes } = result
      // Asset bytes are kept outside the undo history (a document import's
      // documents-array change is undoable via updateProject below; its
      // original file bytes staying in `assets` after an undo is a small,
      // accepted trade-off — cheaper and simpler than also tracking/
      // reverting a second, much larger piece of state per edit).
      if (document.assetRelPath) {
        const relPath = document.assetRelPath
        set((state) => ({ assets: { ...state.assets, [relPath]: assetBytes } }))
      }
      // In IPA, the new interview gets its folder at once.
      get().updateProject((data) => {
        const next = { ...data, documents: [...data.documents, document] }
        return next.method === 'ipa' ? ensureInterviewFolders(next) : next
      })
    } catch (e) {
      set({ error: t(`Could not import document: ${(e as Error).message}`, `Impossible d'importer le document : ${(e as Error).message}`) })
    } finally {
      set({ isImporting: false })
    }
  },

  addCode: (input) => {
    const { data } = get()
    if (!data) return null
    const result = addCodeOp(data, input)
    get().updateProject(() => result.data)
    return result.codeId
  },

  renameCode: (codeId, name) => get().updateProject((data) => renameCodeOp(data, codeId, name)),

  setCodeColor: (codeId, color) => get().updateProject((data) => setCodeColorOp(data, codeId, color)),

  setCodeDefinition: (codeId, definition) =>
    get().updateProject((data) => setCodeDefinitionOp(data, codeId, definition)),

  reparentCode: (codeId, parentId) =>
    get().updateProject((data) => reparentCodeOp(data, codeId, parentId)),

  deleteCode: (codeId) => get().updateProject((data) => deleteCodeOp(data, codeId)),

  mergeCodes: (sourceId, targetId) =>
    get().updateProject((data) => mergeCodesOp(data, sourceId, targetId)),

  // Deliberately does not clear the pending selection afterwards — the same
  // passage stays selected so the user can stack several codes/items (and
  // notes) on it in a row without re-selecting. workspaceUiStore's own
  // "Clear selection" is the explicit way to finish.
  applyCodeToSelection: (documentId, start, end, text, codeId) => {
    get().updateProject((data) => applyCodeToSelectionOp(data, { documentId, start, end, text, codeId }))
  },

  removeCoding: (codingId) => get().updateProject((data) => removeCodingOp(data, codingId)),

  moveSegment: (segmentId, documentId, start, end, text) =>
    get().updateProject((data) => moveSegmentOp(data, segmentId, { documentId, start, end, text })),

  addNote: (attachedTo, question, answer, tags, noteCategoryId) => {
    const { data } = get()
    if (!data) return null
    const result = addNoteOp(data, { attachedTo, question, answer, tags, noteCategoryId })
    // In IPA, a statement lands in its interview's folder.
    get().updateProject(() => fileStatementInFolder(result.data, result.noteId))
    return result.noteId
  },

  // Same deliberate non-clearing of the pending selection as applyCodeToSelection.
  addNoteToSelection: (documentId, start, end, text, question, answer, tags, noteCategoryId, derivedFrom) => {
    const { data } = get()
    if (!data) return null
    const result = addNoteToSelectionOp(data, {
      documentId,
      start,
      end,
      text,
      question,
      answer,
      tags,
      noteCategoryId,
      derivedFrom
    })
    get().updateProject(() => fileStatementInFolder(result.data, result.noteId))
    return result.noteId
  },

  // A note turned into a statement (its type changed) lands in its folder too.
  updateNote: (noteId, patch) => get().updateProject((data) => fileStatementInFolder(updateNoteOp(data, noteId, patch), noteId)),

  deleteNote: (noteId) => get().updateProject((data) => deleteNoteOp(data, noteId)),

  addNoteCategory: (name, color) => {
    const { data } = get()
    if (!data) return null
    const result = addNoteCategoryOp(data, { name, color })
    get().updateProject(() => result.data)
    return result.categoryId
  },

  renameNoteCategory: (categoryId, name) =>
    get().updateProject((data) => renameNoteCategoryOp(data, categoryId, name)),

  setNoteCategoryColor: (categoryId, color) =>
    get().updateProject((data) => setNoteCategoryColorOp(data, categoryId, color)),

  deleteNoteCategory: (categoryId) =>
    get().updateProject((data) => deleteNoteCategoryOp(data, categoryId)),

  createCategory: (name, kind, color, parentCategoryId) => {
    const { data } = get()
    if (!data) return null
    // A new top-level cluster changes how many columns the default board's
    // auto-packed top level uses, repacking every top-level cluster that
    // has no stored position yet (after a reset: all of them). Pin them
    // first; the new one then lands in genuinely free space.
    const defaultBoardId = getDefaultBoardId(data.boards)
    const base = !parentCategoryId && defaultBoardId ? materializeChildClustersOp(data, defaultBoardId, null) : data
    const result = createCategoryOp(base, { name, kind, color, parentCategoryId })
    get().updateProject(() => result.data)
    return result.categoryId
  },

  renameCategory: (categoryId, name) =>
    get().updateProject((data) => renameCategoryOp(data, categoryId, name)),

  setCategoryColor: (categoryId, color) =>
    get().updateProject((data) => setCategoryColorOp(data, categoryId, color)),

  setCategoryDefinition: (categoryId, definition) =>
    get().updateProject((data) => setCategoryDefinitionOp(data, categoryId, definition)),
  createFolder: (documentId, name, color) => {
    let id: string | null = null
    get().withBatch(() => {
      id = get().createCategory(name, 'theme', color)
      const created = id
      if (created) {
        get().updateProject((data) => ({
          ...data,
          categories: data.categories.map((c) => (c.id === created ? { ...c, folderFor: documentId } : c))
        }))
      }
    })
    return id
  },
  setCategoryGroupTheme: (categoryId, groupTheme) =>
    get().updateProject((data) => setCategoryGroupThemeOp(data, categoryId, groupTheme)),
  mergeQuestions: (fromId, intoId) => get().updateProject((data) => mergeQuestionsOp(data, fromId, intoId)),

  splitQuestion: (fromId, name, noteIds, color) => {
    const { data } = get()
    if (!data) return null
    const result = splitQuestionOp(data, fromId, name, noteIds, color)
    if (result.categoryId) get().updateProject(() => result.data)
    return result.categoryId
  },

  setCategorySynthesis: (categoryId, synthesis) =>
    get().updateProject((data) => setCategorySynthesisOp(data, categoryId, synthesis)),
  setNumbering: (numbering) => get().updateProject((data) => ({ ...data, numbering })),
  setMethod: (method) => get().updateProject((data) => applyMethodOp(data, method)),

  reparentCategory: (categoryId, parentCategoryId) =>
    get().updateProject((data) => reparentCategoryOp(data, categoryId, parentCategoryId)),

  reparentCategoryAndReflowBoard: (categoryId, parentCategoryId) =>
    get().updateProject((data) => {
      const defaultBoardId = getDefaultBoardId(data.boards)
      return defaultBoardId
        ? reparentCategoryOnBoardOp(data, defaultBoardId, categoryId, parentCategoryId)
        : reparentCategoryOp(data, categoryId, parentCategoryId)
    }),

  deleteCategory: (categoryId) =>
    get().updateProject((data) => {
      const defaultBoardId = getDefaultBoardId(data.boards)
      return defaultBoardId ? deleteCategoryOnBoardOp(data, defaultBoardId, categoryId) : deleteCategoryOp(data, categoryId)
    }),

  addCodeToCategory: (categoryId, codeId) =>
    get().updateProject((data) => addCodeToCategoryOp(data, categoryId, codeId)),

  removeCodeFromCategory: (categoryId, codeId) =>
    get().updateProject((data) => removeCodeFromCategoryOp(data, categoryId, codeId)),

  addNoteToCategory: (categoryId, noteId) =>
    get().updateProject((data) => addNoteToCategoryOp(data, categoryId, noteId)),

  removeNoteFromCategory: (categoryId, noteId) =>
    get().updateProject((data) => removeNoteFromCategoryOp(data, categoryId, noteId)),

  addCodeToCategoryAndReflowBoard: (categoryId, codeId) =>
    get().updateProject((data) => {
      const next = addCodeToCategoryOp(data, categoryId, codeId)
      const defaultBoardId = getDefaultBoardId(next.boards)
      return defaultBoardId ? growClusterToFitOwnMembersOp(next, defaultBoardId, categoryId) : next
    }),

  removeCodeFromCategoryAndReflowBoard: (categoryId, codeId) =>
    get().updateProject((data) => {
      const next = removeCodeFromCategoryOp(data, categoryId, codeId)
      const defaultBoardId = getDefaultBoardId(next.boards)
      return defaultBoardId ? forgetItemPositionIfUnclusteredOp(next, defaultBoardId, 'code', codeId) : next
    }),

  addNoteToCategoryAndReflowBoard: (categoryId, noteId) =>
    get().updateProject((data) => {
      const next = addNoteToCategoryOp(data, categoryId, noteId)
      const defaultBoardId = getDefaultBoardId(next.boards)
      return defaultBoardId ? growClusterToFitOwnMembersOp(next, defaultBoardId, categoryId) : next
    }),

  removeNoteFromCategoryAndReflowBoard: (categoryId, noteId) =>
    get().updateProject((data) => {
      const next = removeNoteFromCategoryOp(data, categoryId, noteId)
      const defaultBoardId = getDefaultBoardId(next.boards)
      return defaultBoardId ? forgetItemPositionIfUnclusteredOp(next, defaultBoardId, 'note', noteId) : next
    }),

  removeSegmentFromCategory: (categoryId, segmentId) =>
    get().updateProject((data) => removeSegmentFromCategoryOp(data, categoryId, segmentId)),

  fileSpanUnderCategory: (documentId, start, end, text, categoryId) =>
    get().updateProject((data) => {
      const { data: withSegment, segmentId } = ensureSegmentOp(data, { documentId, start, end, text })
      return addSegmentToCategoryOp(withSegment, categoryId, segmentId)
    }),

  // Unlike applyCodeToSelection, this one deliberately DOES clear the active
  // span afterwards: an edit can shift every subsequent segment's offsets,
  // so a span captured before the edit is no longer trustworthy to act on.
  editParagraph: (documentId, paragraphIndex, newText) => {
    get().updateProject((data) => editParagraphOp(data, documentId, paragraphIndex, newText))
    useWorkspaceUiStore.getState().clear()
  },

  renameDocument: (documentId, title) =>
    get().updateProject((data) => renameDocumentOp(data, documentId, title)),

  setDocumentAttribute: (documentId, name, value) =>
    get().updateProject((data) => setDocumentAttributeOp(data, documentId, name, value)),
  removeDocumentAttribute: (documentId, name) =>
    get().updateProject((data) => removeDocumentAttributeOp(data, documentId, name)),
  renameAttribute: (oldName, newName) => get().updateProject((data) => renameAttributeOp(data, oldName, newName)),
  deleteAttribute: (name) => get().updateProject((data) => deleteAttributeOp(data, name)),

  createBoard: (name) => {
    const { data } = get()
    if (!data) return null
    const result = createBoardOp(data, name)
    get().updateProject(() => result.data)
    return result.boardId
  },

  renameBoard: (boardId, name) => get().updateProject((data) => renameBoardOp(data, boardId, name)),

  setClusterLinkStyle: (boardId, style) =>
    get().updateProject((data) => setBoardClusterLinkStyleOp(data, boardId, style)),

  setClusterFrameSize: (boardId, size) => {
    const { data } = get()
    const board = data?.boards.find((b) => b.id === boardId)
    // The default board always shows its clusters full size (see the
    // toolbar, which offers this only on other boards).
    if (!data || !board || board.isDefault) return
    // Re-lays out (and resizes) whatever's already on the board, not just
    // the preference for future additions — same computeNestedLayout pass
    // "Reset placement" uses on a curated board, just at the new size, so
    // toggling this back and forth actually shrinks/restores existing
    // frames instead of only taking effect on the next "+ Add all
    // clusters" click.
    const clusters = data.boardClusters.filter((c) => c.boardId === boardId)
    const positions = computeNestedLayout(clusters, data.categories, size === 'compact')
    get().updateProject((current) => {
      const withLayout = applyClusterLayoutWithMembersOp(current, boardId, positions)
      return setBoardClusterFrameSizeOp(withLayout, boardId, size)
    })
  },

  deleteBoard: (boardId) => get().updateProject((data) => deleteBoardOp(data, boardId)),

  addItemToBoard: (boardId, refType, refId, x, y) => {
    const { data } = get()
    if (!data) return null
    const result = addItemToBoardOp(data, boardId, refType, refId, x, y)
    get().updateProject(() => result.data)
    return result.itemId
  },

  moveItem: (itemId, x, y) => get().updateProject((data) => moveItemOp(data, itemId, x, y)),

  removeItemFromBoard: (itemId) => get().updateProject((data) => removeItemFromBoardOp(data, itemId)),

  createClusterForCategory: (boardId, categoryId, x, y, width, height) => {
    const { data } = get()
    if (!data) return null
    const result = createClusterForCategoryOp(data, { boardId, categoryId, x, y, width, height })
    get().updateProject(() => result.data)
    return result.clusterId
  },

  createClusterWithNewCategory: (boardId, name, kind, color, x, y, width, height) => {
    const { data } = get()
    if (!data) return null
    const result = createClusterWithNewCategoryOp(data, { boardId, name, kind, color, x, y, width, height })
    get().updateProject(() => result.data)
    return result.clusterId
  },

  moveCluster: (clusterId, x, y) => get().updateProject((data) => moveClusterOp(data, clusterId, x, y)),

  resizeCluster: (clusterId, width, height) =>
    get().updateProject((data) => resizeClusterOp(data, clusterId, width, height)),

  deleteCluster: (clusterId) => get().updateProject((data) => deleteClusterOp(data, clusterId)),

  materializeSiblingClusters: (boardId, categoryId) =>
    get().updateProject((data) => materializeSiblingClustersOp(data, boardId, categoryId)),

  materializeChildClusters: (boardId, parentCategoryId) =>
    get().updateProject((data) => materializeChildClustersOp(data, boardId, parentCategoryId)),

  ensureClusterShape: (boardId, categoryId) =>
    get().updateProject((data) => ensureClusterShapeOp(data, boardId, categoryId)),

  resolveSiblingOverlaps: (boardId, categoryId) =>
    get().updateProject((data) => resolveSiblingOverlapsOp(data, boardId, categoryId)),

  resolveItemOverlaps: (boardId, anchorItemIds) =>
    get().updateProject((data) => resolveItemOverlapsOp(data, boardId, anchorItemIds)),

  detachClustersFrom: (boardId, categoryId, childCategoryIds) =>
    get().updateProject((data) => detachClustersFromOp(data, boardId, categoryId, childCategoryIds)),

  renestClustersCleanly: (boardId, parentCategoryId, newChildCategoryIds) =>
    get().updateProject((data) => renestClustersCleanlyOp(data, boardId, parentCategoryId, newChildCategoryIds)),

  growClusterToFitOwnMembers: (boardId, categoryId) =>
    get().updateProject((data) => growClusterToFitOwnMembersOp(data, boardId, categoryId)),

  growAncestorClustersToFit: (boardId, categoryId) =>
    get().updateProject((data) => growAncestorClustersToFitOp(data, boardId, categoryId)),

  assignItemToCluster: (clusterId, refType, refId) =>
    get().updateProject((data) => assignItemToClusterOp(data, clusterId, refType, refId)),

  unassignItemFromCluster: (clusterId, refType, refId) =>
    get().updateProject((data) => unassignItemFromClusterOp(data, clusterId, refType, refId)),

  reconcileSoleCategoryMembership: (refType, refId, targetCategoryId) =>
    get().updateProject((data) => reconcileSoleCategoryMembershipOp(data, refType, refId, targetCategoryId)),

  reassignRefCategoryMembership: (boardId, refType, refId, newCategoryId) =>
    get().updateProject((data) => reassignRefCategoryMembershipOp(data, boardId, refType, refId, newCategoryId)),

  addAllCodesToBoard: (boardId) => get().updateProject((data) => addAllCodesToBoardOp(data, boardId)),

  addAllNotesToBoard: (boardId) => get().updateProject((data) => addAllNotesToBoardOp(data, boardId)),

  addAllClustersToBoard: (boardId, includeMembers = true, compact = false) =>
    get().updateProject((data) => addAllClustersToBoardOp(data, boardId, includeMembers, compact)),

  openCategoryOnBoard: (categoryId) => {
    const { data } = get()
    const category = data?.categories.find((c) => c.id === categoryId)
    if (!data || !category) return null
    // A board of the same name is reused rather than duplicated: opening
    // the same branch twice lands on the same working board.
    const existing = data.boards.find((b) => !b.isDefault && b.name === category.name)
    const created = existing ? null : createBoardOp(data, category.name)
    const boardId = existing ? existing.id : created!.boardId
    get().updateProject(() => addClusterSubtreeToBoardOp(created ? created.data : data, boardId, categoryId))
    const ui = useWorkspaceUiStore.getState()
    ui.setSelectedBoardId(boardId)
    ui.setMainView('board')
    ui.requestBoardFocus({ kind: 'fit' })
    return boardId
  },

  showOnBoard: (refType, refId) => {
    const { data } = get()
    if (!data) return
    const boardId = getDefaultBoardId(data.boards)
    if (!boardId) return
    const ui = useWorkspaceUiStore.getState()
    ui.setSelectedBoardId(boardId)
    ui.setMainView('board')
    ui.requestBoardFocus({ kind: 'ref', refType, refId })
  },

  linkItems: (boardId, itemAId, itemBId) =>
    get().updateProject((data) => linkItemsOp(data, boardId, itemAId, itemBId)),

  unlinkItems: (linkId) => get().updateProject((data) => unlinkItemsOp(data, linkId)),

  resetBoardLayout: (boardId) => {
    const { data } = get()
    const board = data?.boards.find((b) => b.id === boardId)
    if (!data || !board) return
    if (board.isDefault) {
      // Auto-place everything, then immediately pin the top level where it
      // landed: left unpinned, the first cluster that grows, shrinks or is
      // touched makes every auto-placed one repack around it.
      get().updateProject((current) =>
        materializeChildClustersOp(resetDefaultBoardClusterLayoutOp(current, boardId), boardId, null)
      )
      return
    }
    const clusters = data.boardClusters.filter((c) => c.boardId === boardId)
    const positions = computeNestedLayout(clusters, data.categories)
    get().updateProject((current) => applyClusterLayoutWithMembersOp(current, boardId, positions))
  },

  createClusterLink: (fromCategoryId, toCategoryId, label, directed) => {
    const { data } = get()
    if (!data) return null
    const result = createClusterLinkOp(data, fromCategoryId, toCategoryId, label, directed)
    get().updateProject(() => result.data)
    return result.linkId
  },

  updateClusterLink: (linkId, changes) =>
    get().updateProject((data) => updateClusterLinkOp(data, linkId, changes)),

  deleteClusterLink: (linkId) => get().updateProject((data) => deleteClusterLinkOp(data, linkId)),

  applyTreeLayout: (boardId) => {
    const { data } = get()
    const board = data?.boards.find((b) => b.id === boardId)
    if (!data || !board || board.isDefault) return
    const clusters = data.boardClusters.filter((c) => c.boardId === boardId)
    const positions = computeTreeLayout(clusters, data.categories)
    get().updateProject((current) => applyClusterLayoutWithMembersOp(current, boardId, positions))
  },

  applyRadialLayout: (boardId, focusCategoryId) => {
    const { data } = get()
    const board = data?.boards.find((b) => b.id === boardId)
    if (!data || !board || board.isDefault) return
    const clusters = data.boardClusters.filter((c) => c.boardId === boardId)
    const positions = computeRadialLayout(clusters, data.categories, focusCategoryId)
    get().updateProject((current) => applyClusterLayoutWithMembersOp(current, boardId, positions))
  }
}))
