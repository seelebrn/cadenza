// Pure operations for CategoryRecord: an emergent grouping cluster (theme)
// or, distinctively, a category that *is itself* an analytic question
// (Paillé & Mucchielli AQA-style) — codes/notes/segments filed under a
// question-category are read as answers/evidence, not theme instances.
// Deliberately separate from NoteCategoryDef (notesOps.ts), which is a flat
// per-note classification tag, not a grouping cluster.
//
// Categories can nest (parentCategoryId — IPA-style superordinate/
// subordinate themes), the same hierarchy shape as CodeNode.parentId in
// projectOps.ts, including the same cycle-prevention approach.
//
// A CategoryRecord is also the board's only clustering concept — see
// BoardCluster in types.ts and boardOps.ts: a cluster is just a category's
// spatial shape on a particular board, so every category-membership change
// here is instantly visible on any board showing that category, and vice
// versa, because it's the same record.

import { nanoid } from 'nanoid'
import type { CategoryKind, CategoryRecord, ClusterLink, ProjectData } from './types'

export function createCategory(
  data: ProjectData,
  input: { name: string; kind: CategoryKind; color: string; parentCategoryId?: string | null; definition?: string }
): { data: ProjectData; categoryId: string } {
  const category: CategoryRecord = {
    id: nanoid(),
    kind: input.kind,
    name: input.name,
    color: input.color,
    definition: input.definition ?? '',
    codeIds: [],
    noteIds: [],
    segmentIds: [],
    parentCategoryId: input.parentCategoryId ?? null,
    createdAt: new Date().toISOString()
  }
  return { data: { ...data, categories: [...data.categories, category] }, categoryId: category.id }
}

/** A question-cluster keeps the wording it leaves (formerNames): the AQA
 * canevas is meant to change as the analysis goes, and how it changed is
 * part of the analysis. */
export function renameCategory(data: ProjectData, categoryId: string, name: string): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) => {
      if (c.id !== categoryId || c.name === name) return c
      if (c.kind !== 'question') return { ...c, name }
      return { ...c, name, formerNames: [...(c.formerNames ?? []), { name: c.name, until: new Date().toISOString() }] }
    })
  }
}

const joinText = (a: string | undefined, b: string | undefined): string =>
  [a?.trim(), b?.trim()].filter(Boolean).join('\n\n')

/** AQA: one question merged into another — two questions that turned out to
 * be one. The kept question takes the other's answers, sub-questions,
 * definition and synthetic answer, and records its wordings (as 'merged')
 * in its history; then the other is deleted. */
export function mergeQuestions(data: ProjectData, fromId: string, intoId: string): ProjectData {
  const from = data.categories.find((c) => c.id === fromId)
  const into = data.categories.find((c) => c.id === intoId)
  if (!from || !into || fromId === intoId) return data
  // Not into one of its own sub-questions: that one would end up its own parent.
  for (let p = into.parentCategoryId; p; p = data.categories.find((c) => c.id === p)?.parentCategoryId ?? null) {
    if (p === fromId) return data
  }
  const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])]
  const now = new Date().toISOString()
  const merged = {
    ...into,
    codeIds: union(into.codeIds, from.codeIds),
    noteIds: union(into.noteIds, from.noteIds),
    segmentIds: union(into.segmentIds, from.segmentIds),
    definition: joinText(into.definition, from.definition),
    synthesis: joinText(into.synthesis, from.synthesis) || undefined,
    formerNames: [
      ...(into.formerNames ?? []),
      // Where the absorbed question was split from no longer says anything
      // about the kept one (and is often the kept one itself).
      ...(from.formerNames ?? []).filter((f) => f.kind !== 'split').map((f) => ({ ...f, kind: 'merged' as const })),
      { name: from.name, until: now, kind: 'merged' as const }
    ]
  }
  const moved: ProjectData = {
    ...data,
    categories: data.categories.map((c) =>
      c.id === intoId ? merged : c.parentCategoryId === fromId ? { ...c, parentCategoryId: intoId } : c
    ),
    notes: data.notes.map((n) =>
      n.attachedTo.kind === 'category' && n.attachedTo.categoryId === fromId
        ? { ...n, attachedTo: { kind: 'category' as const, categoryId: intoId } }
        : n
    )
  }
  return deleteCategory(moved, fromId)
}

/** AQA: a question split in two — some of its answers turned out to answer
 * another question. The new one sits beside it, takes those answers, and
 * records where it came from (as 'split'). */
export function splitQuestion(
  data: ProjectData,
  fromId: string,
  name: string,
  noteIds: string[],
  color: string
): { data: ProjectData; categoryId: string | null } {
  const from = data.categories.find((c) => c.id === fromId)
  if (!from || !name.trim()) return { data, categoryId: null }
  const created = createCategory(data, { name: name.trim(), kind: from.kind, color, parentCategoryId: from.parentCategoryId })
  const moving = new Set(noteIds.filter((id) => from.noteIds.includes(id)))
  const now = new Date().toISOString()
  return {
    categoryId: created.categoryId,
    data: {
      ...created.data,
      categories: created.data.categories.map((c) =>
        c.id === fromId
          ? { ...c, noteIds: c.noteIds.filter((id) => !moving.has(id)) }
          : c.id === created.categoryId
            ? { ...c, noteIds: [...moving], formerNames: [{ name: from.name, until: now, kind: 'split' as const }] }
            : c
      )
    }
  }
}

export function setCategorySynthesis(data: ProjectData, categoryId: string, synthesis: string): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) => (c.id === categoryId ? { ...c, synthesis } : c))
  }
}

export function setCategoryColor(data: ProjectData, categoryId: string, color: string): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) => (c.id === categoryId ? { ...c, color } : c))
  }
}

export function setCategoryDefinition(data: ProjectData, categoryId: string, definition: string): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) => (c.id === categoryId ? { ...c, definition } : c))
  }
}

export function setCategoryKind(data: ProjectData, categoryId: string, kind: CategoryKind): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) => (c.id === categoryId ? { ...c, kind } : c))
  }
}

export function setCategoryGroupTheme(data: ProjectData, categoryId: string, groupTheme: boolean): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) => {
      if (c.id !== categoryId) return c
      if (groupTheme) return { ...c, groupTheme: true }
      const { groupTheme: _dropped, ...rest } = c
      return rest
    })
  }
}

function isDescendantCategory(categories: CategoryRecord[], ancestorId: string, candidateId: string): boolean {
  let current = categories.find((c) => c.id === candidateId)
  while (current?.parentCategoryId) {
    if (current.parentCategoryId === ancestorId) return true
    current = categories.find((c) => c.id === current!.parentCategoryId)
  }
  return false
}

/** Nests categoryId under parentCategoryId (a "superordinate cluster").
 * No-ops (returns data unchanged) if the move would create a cycle. */
export function reparentCategory(
  data: ProjectData,
  categoryId: string,
  parentCategoryId: string | null
): ProjectData {
  if (parentCategoryId === categoryId) return data
  if (parentCategoryId && isDescendantCategory(data.categories, categoryId, parentCategoryId)) return data
  return {
    ...data,
    categories: data.categories.map((c) => (c.id === categoryId ? { ...c, parentCategoryId } : c))
  }
}

/** All direct + transitive descendant category ids of categoryId (not
 * including itself) — used when a superordinate cluster is dragged, so its
 * whole nested subtree moves with it. */
export function getDescendantCategoryIds(categories: CategoryRecord[], categoryId: string): string[] {
  const children = categories.filter((c) => c.parentCategoryId === categoryId)
  const result: string[] = []
  for (const child of children) {
    result.push(child.id)
    result.push(...getDescendantCategoryIds(categories, child.id))
  }
  return result
}

/** How many parentCategoryId hops up to a root (0 for a root cluster
 * itself). Used to paint the board's cluster frames in ancestor-first
 * order regardless of creation order — without it, a superordinate
 * cluster created *after* the one nested into it renders on top and
 * silently swallows every click over the shared area, making the nested
 * cluster's own title bar/resize handle/delete button unreachable. Falls
 * back to 0 on an unexpected cycle (shouldn't happen — reparentCategory
 * already prevents creating one) rather than looping forever. */
export function getCategoryDepth(categories: CategoryRecord[], categoryId: string): number {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const visited = new Set<string>()
  let depth = 0
  let current = byId.get(categoryId)
  while (current?.parentCategoryId) {
    if (visited.has(current.id)) return depth
    visited.add(current.id)
    depth++
    current = byId.get(current.parentCategoryId)
  }
  return depth
}

/** Deletes a category, promoting its children to its own parent (mirrors
 * deleteCode) so nesting collapses one level rather than losing them.
 * Notes attached directly *to* the category fall back to a project-level
 * attachment, any board clusters representing it (on any board) are
 * removed — they have nothing left to point at — and so is any
 * ClusterLink naming it as either endpoint, for the same reason. */
export function deleteCategory(data: ProjectData, categoryId: string): ProjectData {
  const target = data.categories.find((c) => c.id === categoryId)
  if (!target) return data

  const categories = data.categories
    .filter((c) => c.id !== categoryId)
    .map((c) => (c.parentCategoryId === categoryId ? { ...c, parentCategoryId: target.parentCategoryId } : c))
  const notes = data.notes.map((n) =>
    n.attachedTo.kind === 'category' && n.attachedTo.categoryId === categoryId
      ? { ...n, attachedTo: { kind: 'project' as const } }
      : n
  )
  const boardClusters = data.boardClusters.filter((bc) => bc.categoryId !== categoryId)
  const clusterLinks = data.clusterLinks.filter(
    (l) => l.fromCategoryId !== categoryId && l.toCategoryId !== categoryId
  )
  return { ...data, categories, notes, boardClusters, clusterLinks }
}

// --- Cluster links (labeled relationships between two clusters) ---

/** No-ops (returns the existing link's id) if an identical from/to pair
 * already exists — same direction only: A->B and B->A are treated as
 * distinct relationships, since a directed pair can mean different things
 * each way ("A causes B" isn't "B causes A"). */
export function createClusterLink(
  data: ProjectData,
  fromCategoryId: string,
  toCategoryId: string,
  label: string,
  directed: boolean
): { data: ProjectData; linkId: string } {
  const existing = data.clusterLinks.find(
    (l) => l.fromCategoryId === fromCategoryId && l.toCategoryId === toCategoryId
  )
  if (existing) return { data, linkId: existing.id }

  const link: ClusterLink = {
    id: nanoid(),
    fromCategoryId,
    toCategoryId,
    label,
    directed,
    createdAt: new Date().toISOString()
  }
  return { data: { ...data, clusterLinks: [...data.clusterLinks, link] }, linkId: link.id }
}

export function updateClusterLink(
  data: ProjectData,
  linkId: string,
  changes: { label?: string; directed?: boolean }
): ProjectData {
  return {
    ...data,
    clusterLinks: data.clusterLinks.map((l) => (l.id === linkId ? { ...l, ...changes } : l))
  }
}

export function deleteClusterLink(data: ProjectData, linkId: string): ProjectData {
  return { ...data, clusterLinks: data.clusterLinks.filter((l) => l.id !== linkId) }
}

function addMember<K extends 'codeIds' | 'noteIds' | 'segmentIds'>(
  data: ProjectData,
  categoryId: string,
  key: K,
  memberId: string
): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) =>
      c.id === categoryId && !c[key].includes(memberId) ? { ...c, [key]: [...c[key], memberId] } : c
    )
  }
}

function removeMember<K extends 'codeIds' | 'noteIds' | 'segmentIds'>(
  data: ProjectData,
  categoryId: string,
  key: K,
  memberId: string
): ProjectData {
  return {
    ...data,
    categories: data.categories.map((c) =>
      c.id === categoryId ? { ...c, [key]: c[key].filter((id) => id !== memberId) } : c
    )
  }
}

export const addCodeToCategory = (data: ProjectData, categoryId: string, codeId: string): ProjectData =>
  addMember(data, categoryId, 'codeIds', codeId)
export const removeCodeFromCategory = (data: ProjectData, categoryId: string, codeId: string): ProjectData =>
  removeMember(data, categoryId, 'codeIds', codeId)

export const addNoteToCategory = (data: ProjectData, categoryId: string, noteId: string): ProjectData =>
  addMember(data, categoryId, 'noteIds', noteId)
export const removeNoteFromCategory = (data: ProjectData, categoryId: string, noteId: string): ProjectData =>
  removeMember(data, categoryId, 'noteIds', noteId)

export const addSegmentToCategory = (data: ProjectData, categoryId: string, segmentId: string): ProjectData =>
  addMember(data, categoryId, 'segmentIds', segmentId)
export const removeSegmentFromCategory = (data: ProjectData, categoryId: string, segmentId: string): ProjectData =>
  removeMember(data, categoryId, 'segmentIds', segmentId)

/** Is refId (of the given kind) a member of this category? Used by the
 * board to resolve "which items currently belong to this cluster". */
export function isCategoryMember(
  category: CategoryRecord,
  refType: 'code' | 'note' | 'segment',
  refId: string
): boolean {
  if (refType === 'code') return category.codeIds.includes(refId)
  if (refType === 'note') return category.noteIds.includes(refId)
  return category.segmentIds.includes(refId)
}

export function addMemberByRefType(
  data: ProjectData,
  categoryId: string,
  refType: 'code' | 'note' | 'segment',
  refId: string
): ProjectData {
  if (refType === 'code') return addCodeToCategory(data, categoryId, refId)
  if (refType === 'note') return addNoteToCategory(data, categoryId, refId)
  return addSegmentToCategory(data, categoryId, refId)
}

export function removeMemberByRefType(
  data: ProjectData,
  categoryId: string,
  refType: 'code' | 'note' | 'segment',
  refId: string
): ProjectData {
  if (refType === 'code') return removeCodeFromCategory(data, categoryId, refId)
  if (refType === 'note') return removeNoteFromCategory(data, categoryId, refId)
  return removeSegmentFromCategory(data, categoryId, refId)
}

/** Ensures a ref belongs to at most one category — `targetCategoryId` (or
 * none at all, if null) — removing it from every *other* category that
 * currently lists it. A ref occupies exactly one spatial position on the
 * board, so multi-membership was never a supported state there; letting it
 * happen anyway (e.g. a board drag adding a ref to a new cluster without
 * also removing it from whichever one it actually came from) doesn't fail
 * loudly — it just leaves the ref silently listed under more than one
 * category, and anything that derives a ref's cluster from category
 * membership rather than visual position (Reset Placement, notably) then
 * picks whichever one happens to come first in the project's own category
 * order, not necessarily the one it's visually sitting in. */
export function reconcileSoleCategoryMembership(
  data: ProjectData,
  refType: 'code' | 'note' | 'segment',
  refId: string,
  targetCategoryId: string | null
): ProjectData {
  let next = data
  for (const category of data.categories) {
    if (category.id === targetCategoryId) continue
    if (!isCategoryMember(category, refType, refId)) continue
    next = removeMemberByRefType(next, category.id, refType, refId)
  }
  return next
}
