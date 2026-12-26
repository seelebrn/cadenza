// Core, method-agnostic data model.
//
// Philosophy: coding is one lens among several, not the privileged one.
// Notes/memos (optionally structured as an AQA-style question+answer),
// codes AND lightweight inventory "items", and the visual grouping board
// are all equally first-class ways to work with a segment of text — they
// all attach to the same underlying unit. A Category can itself represent
// an analytic question (Paillé & Mucchielli-style), not just a theme label.
//
// Whenever text is coded, memoed, or itemized, the verbatim quote is
// captured on the Segment at that moment (not just start/end offsets) so
// the exact quote survives even if the source document is later edited.

export type ISODateString = string

/** Raw bytes kept alongside project.json in the .qdaproj zip, keyed by their
 * path under the zip's assets/ folder (e.g. "documents/<id>.docx"). */
export type SerializedAssets = Record<string, Uint8Array>

/** 'code' = classic thematic coding; 'item' = lighter-weight inventory/
 * enumerative unit (e.g. "list the obstacles mentioned") — same mechanics
 * (hierarchy, color, merge, regrouping), different analytic intent. */
export type TagKind = 'code' | 'item'

/** Who made a code or a coding. Absent means a person. */
export type Origin = 'human' | 'llm'

export interface CodeNode {
  id: string
  kind: TagKind
  name: string
  color: string
  definition: string
  parentId: string | null
  createdAt: ISODateString
  origin?: Origin
}

export type SourceFormat = 'docx' | 'odt' | 'txt' | 'pdf' | 'xlsx' | 'manual'

export interface DocumentRecord {
  id: string
  title: string
  /** Normalized paragraphs; segment offsets are relative to their join — see joinParagraphs(). */
  paragraphs: string[]
  sourceFormat: SourceFormat
  /** Path of the original imported file's bytes within the project's assets, if kept. */
  assetRelPath: string | null
  importedAt: ISODateString
  /** Case attributes — facts about the case this document is (interviewee
   * role, site, age band, date…), attribute name → value, free text. The
   * set of attribute names in a project is simply the union across its
   * documents; a document that has none of a given attribute just lacks
   * the key. Used to group and filter cases in Compare. */
  attributes: Record<string, string>
}

export interface ImportedDocument {
  document: DocumentRecord
  assetBytes: Uint8Array
}

export interface Segment {
  id: string
  documentId: string
  start: number
  end: number
  /** Verbatim snapshot of the source text at start:end, captured when the segment was created. */
  text: string
}

export interface Coding {
  id: string
  segmentId: string
  codeId: string
  createdAt: ISODateString
  origin?: Origin
  /** The model that proposed it, when origin is 'llm'. */
  model?: string
}

export type NoteAttachment =
  | { kind: 'segment'; segmentId: string }
  | { kind: 'document'; documentId: string }
  | { kind: 'code'; codeId: string }
  | { kind: 'category'; categoryId: string }
  | { kind: 'project' }

/**
 * A user-editable catalog entry for classifying notes — e.g. the
 * thematic/linguistic/conceptual remark types from comprehensive-interview
 * analysis (Kaufmann). Distinct from CategoryRecord below: this is a small,
 * flat, per-project list of note "kinds" with a color, not an emergent
 * grouping cluster. Optional — a note need not have one.
 */
export interface NoteCategoryDef {
  id: string
  name: string
  color: string
  createdAt: ISODateString
}

export interface NoteRecord {
  id: string
  /** The analytic question posed to the text (AQA-style), if any. */
  question: string | null
  answer: string
  tags: string[]
  /** Optional classification against ProjectData.noteCategories. */
  noteCategoryId: string | null
  attachedTo: NoteAttachment
  /** The notes this one was drawn from — in IPA, the exploratory notes an
   * experiential statement condenses. */
  derivedFrom?: string[]
  createdAt: ISODateString
  updatedAt: ISODateString
}

/** 'theme' = an emergent thematic cluster; 'question' = the category itself
 * *is* an analytic question (Paillé & Mucchielli AQA-style) — `name` holds
 * the question text, and codes/notes/segments filed under it are read as
 * answers or evidence rather than instances of a theme. */
export type CategoryKind = 'theme' | 'question'

export interface CategoryRecord {
  id: string
  kind: CategoryKind
  name: string
  color: string
  /** The theme's own write-up — what it means, why it's distinct from a
   * neighboring theme, the analytic rationale for it. Optional and empty
   * by default, same as CodeNode.definition; several methods this app
   * targets treat a theme's definition as a required deliverable rather
   * than a nice-to-have (Reflexive TA's theme definitions, IPA's
   * superordinate-theme write-ups), so it needed a first-class home
   * instead of only being reachable via a Note attached to the category. */
  definition: string
  codeIds: string[]
  noteIds: string[]
  /** Raw quotes filed directly under this category without a Note wrapper. */
  segmentIds: string[]
  /** A superordinate category (IPA-style superordinate/subordinate themes) —
   * same hierarchy concept as CodeNode.parentId. On the board, nesting one
   * cluster inside another sets this. */
  parentCategoryId: string | null
  /** Set by the IPA workshop on a cluster it uses as a group experiential
   * theme, so that one gathering a single participant's theme so far isn't
   * taken for that participant's own (see ipaWorkshop.ts). */
  groupTheme?: boolean
  /** A participant's folder: the interview whose personal themes (IPA) this
   * cluster holds — chosen when creating it ("+ Cluster" › Interview folder),
   * whatever its name. */
  folderFor?: string
  /** A question's earlier wordings, oldest first, each with when it was
   * replaced: how the AQA canevas evolved (Paillé & Mucchielli), kept for
   * the method section. Recorded on renaming a question-cluster, and on
   * merging one question into another ('merged': the question absorbed) or
   * splitting one ('split': the question this one came out of). */
  formerNames?: Array<{ name: string; until: ISODateString; kind?: 'merged' | 'split' }>
  /** The synthetic answer written for a question (AQA workspace); it opens
   * the question's section in the results draft. */
  synthesis?: string
  createdAt: ISODateString
}

export interface BoardItem {
  id: string
  boardId: string
  refType: 'code' | 'note' | 'segment'
  refId: string
  x: number
  y: number
}

/**
 * A visual frame on the board — *always* backed by a real CategoryRecord;
 * there is no separate "promote to category" step. name/color/membership
 * all come from the CategoryRecord (categoryId): dragging an item into the
 * frame adds it to that category directly, and renaming/recoloring the
 * category from anywhere (Categories view, another board) is instantly
 * reflected here, because it's the same record, not a copy kept in sync.
 * A category may have a cluster shape on several boards independently (or
 * none), since the same category can be visualized differently per board.
 */
export interface BoardCluster {
  id: string
  boardId: string
  categoryId: string
  x: number
  y: number
  width: number
  height: number
  createdAt: ISODateString
}

/** A direct connection between two board items, made by dragging one close
 * to the other (a "snap"); severable explicitly or by dragging them apart
 * again. Distinct from cluster membership — a link is a pairwise relation,
 * not a spatial grouping. */
export interface BoardLink {
  id: string
  boardId: string
  itemAId: string
  itemBId: string
  createdAt: ISODateString
}

/**
 * A labeled relationship between two clusters (themes) — e.g. Braun &
 * Clarke-style thematic-map connections ("shapes", "contrasts with"). This
 * is deliberately project-wide, not per-board like BoardLink above: unlike
 * a snap-linked pair of item cards (a visual arrangement choice specific to
 * one board), a relationship between two themes is an analytic claim — the
 * same fact regardless of which board happens to be showing it. `label` is
 * free text rather than a fixed vocabulary, same reasoning as
 * CategoryRecord.definition: the app doesn't assume which relationship
 * types matter for a given method or project. A link is visible on any
 * board that currently shows both of its clusters (see
 * getVisibleClusterLinks in boardOps.ts) — it isn't itself tied to one.
 */
export interface ClusterLink {
  id: string
  fromCategoryId: string
  toCategoryId: string
  label: string
  /** true = drawn as an arrow from -> to; false = a plain undirected line. */
  directed: boolean
  createdAt: ISODateString
}

export interface BoardRecord {
  id: string
  name: string
  /** The default board auto-shows every code and note (see boardOps.ts) —
   * exactly one board should have this set at a time. Other boards are
   * opt-in/curated: codes/notes/clusters only appear once explicitly added. */
  isDefault: boolean
  /** How every ClusterLink on this board is drawn — 'curved' (the
   * default when unset) bows a link around an unrelated cluster it would
   * otherwise cut through, and spreads parallel links between the same
   * pair; 'straight' always draws a plain edge-to-edge line, accepting
   * that a crossing or an overlapping parallel pair can happen, in
   * exchange for a simpler line to read at a glance. A per-board choice,
   * not per-link, since a whole figure reads more consistently one way. */
  clusterLinkStyle?: 'curved' | 'straight'
  /** How a cluster frame is sized on this board — 'full' (the default
   * when unset) reserves room for a grid of the category's own codes/
   * notes, same as a board that actually places items; 'compact' ignores
   * that entirely and sizes every frame down to just its header. Setting
   * this doesn't just change what a future "+ Add all clusters" produces —
   * it re-lays out whatever's already on the board too, so switching it
   * back and forth actually resizes the existing frames on the spot. */
  clusterFrameSize?: 'compact' | 'full'
}

export const PROJECT_SCHEMA_VERSION = 2

export interface ProjectData {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION
  id: string
  name: string
  createdAt: ISODateString
  updatedAt: ISODateString
  documents: DocumentRecord[]
  segments: Segment[]
  codes: CodeNode[]
  codings: Coding[]
  notes: NoteRecord[]
  noteCategories: NoteCategoryDef[]
  categories: CategoryRecord[]
  boards: BoardRecord[]
  boardItems: BoardItem[]
  boardClusters: BoardCluster[]
  boardLinks: BoardLink[]
  clusterLinks: ClusterLink[]
  /** How passages are located — in the reader's gutter, quotes copied and
   * exports: by paragraph (§3, the default) or by line (l. 12), lines being
   * the transcript wrapped at a fixed width (see citation.ts); 'none' shows
   * no numbers in the reader and cites by paragraph. */
  numbering?: 'none' | 'paragraph' | 'line'
  /** The analysis method the project is set up for (see methods.ts);
   * absent in projects made before methods existed: everything shows. */
  method?: 'thematic' | 'ipa' | 'aqa' | 'kaufmann' | 'free'
}

export interface RecentProjectEntry {
  filePath: string
  name: string
  lastOpenedAt: ISODateString
}

/** One automatic backup of a project — see main/backups.ts for the policy
 * (created before every save, throttled, pruned). Keyed by `fileName`
 * alone when restoring; the project it belongs to is implicit in which
 * list it came from (main/backups.ts keys the folder by ProjectData.id). */
export interface BackupEntry {
  fileName: string
  createdAt: ISODateString
  sizeBytes: number
}
