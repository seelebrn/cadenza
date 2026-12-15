// The IPA workshop (Analysis → PETs → GETs): step 7 of Smith, Flowers &
// Larkin (2022), where each participant's personal experiential themes are
// laid side by side and gathered into group experiential themes. Cadenza
// has no PET or GET objects — themes are clusters — so this reads them off
// the cluster tree, with nothing for the student to declare:
//  - a PET is a cluster whose passages (its own and its nested clusters')
//    all come from one interview, the topmost such: a cluster inside a PET
//    is one of its sub-themes;
//  - a cluster named after a participant ("Camille", or the interview's
//    title) is only a folder holding that participant's PETs, as the
//    getting-started guide suggests;
//  - a GET is any other top-level cluster: one gathering passages from
//    several interviews, an empty one just created to gather PETs into, or
//    one the workshop has used as a GET (groupTheme) — gathering only one
//    participant's PET so far, it would otherwise pass for a PET itself.
// Gathering a PET into a GET nests it there; taking it out puts it back in
// its participant's folder if there is one.

import type { CategoryRecord, ProjectData } from '@shared/types'
import { getCases, getClusterPassages } from '@shared/comparison'
import { shortCaseNames } from './reportBuilders'
import { isStatementCategory } from '@shared/ipaStatements'

export interface WorkshopPet {
  cluster: CategoryRecord
  documentId: string
  /** Statements (codes and notes filed in it or its sub-themes). */
  statementCount: number
  passageCount: number
  /** The GET it is gathered into, if any. */
  getId: string | null
}

export interface WorkshopGet {
  cluster: CategoryRecord
  pets: WorkshopPet[]
  /** The interviews with passages in it, in case order. */
  documentIds: string[]
}

export interface WorkshopCase {
  documentId: string
  title: string
  shortName: string
  /** The cluster named after the participant, holding their PETs. */
  folderId: string | null
  pets: WorkshopPet[]
}

export interface IpaWorkshop {
  cases: WorkshopCase[]
  gets: WorkshopGet[]
}

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildIpaWorkshop(data: ProjectData): IpaWorkshop {
  const cases = getCases(data)
  const shortName = shortCaseNames(data.documents)
  const caseOrder = new Map(cases.map((c, i) => [c.documentId, i]))
  const byId = new Map(data.categories.map((c) => [c.id, c]))
  const childrenOf = new Map<string, CategoryRecord[]>()
  for (const c of data.categories) {
    if (c.parentCategoryId && byId.has(c.parentCategoryId)) {
      childrenOf.set(c.parentCategoryId, [...(childrenOf.get(c.parentCategoryId) ?? []), c])
    }
  }

  const passagesOf = new Map(data.categories.map((c) => [c.id, getClusterPassages(data, c.id, true)]))
  const casesOf = (id: string): string[] =>
    [...new Set((passagesOf.get(id) ?? []).map((p) => p.documentId))].sort(
      (a, b) => (caseOrder.get(a) ?? 0) - (caseOrder.get(b) ?? 0)
    )

  // Folders: a cluster named after one participant, with nothing from anyone else.
  const caseByName = new Map<string, string>()
  for (const c of cases) {
    caseByName.set(fold(shortName.get(c.documentId) ?? ''), c.documentId)
    caseByName.set(fold(c.documentTitle), c.documentId)
  }
  // "Camille", or "Dossier Camille", "Entretien de Camille", "TEP Camille"…
  const folderName = (name: string): string =>
    fold(name).replace(/^(dossier|entretien|cas|participant|participante|tep|pet|folder|interview|case)s?\s+(de\s+|d'|du\s+|of\s+)?/, '')
  const folderCase = new Map<string, string>()
  const documentIds = new Set(cases.map((c) => c.documentId))
  for (const cluster of data.categories) {
    // Declared when created ("+ Cluster" › Interview folder): whatever it holds.
    if (cluster.folderFor && documentIds.has(cluster.folderFor)) {
      folderCase.set(cluster.id, cluster.folderFor)
      continue
    }
    const documentId = caseByName.get(fold(cluster.name)) ?? caseByName.get(folderName(cluster.name))
    if (!documentId) continue
    const own = casesOf(cluster.id)
    if (own.length === 0 || (own.length === 1 && own[0] === documentId)) folderCase.set(cluster.id, documentId)
  }
  const folderOfCase = new Map<string, string>()
  for (const [clusterId, documentId] of folderCase) if (!folderOfCase.has(documentId)) folderOfCase.set(documentId, clusterId)

  const isSingleCase = (id: string): boolean =>
    !folderCase.has(id) && !byId.get(id)?.groupTheme && casesOf(id).length === 1
  const statementCount = (cluster: CategoryRecord): number => {
    const ids = new Set<string>()
    const walk = (c: CategoryRecord): void => {
      c.codeIds.forEach((id) => ids.add(`code:${id}`))
      c.noteIds.forEach((id) => ids.add(`note:${id}`))
      for (const child of childrenOf.get(c.id) ?? []) walk(child)
    }
    walk(cluster)
    return ids.size
  }

  // GETs: the top-level clusters that are neither folders nor PETs.
  const getIds = new Set(
    data.categories
      .filter((c) => !(c.parentCategoryId && byId.has(c.parentCategoryId)) && !folderCase.has(c.id) && !isSingleCase(c.id))
      .map((c) => c.id)
  )

  const pets: WorkshopPet[] = []
  for (const cluster of data.categories) {
    if (!isSingleCase(cluster.id)) continue
    // The topmost single-interview cluster: below another one, it is a sub-theme.
    let getId: string | null = null
    let isSubTheme = false
    for (let p = cluster.parentCategoryId; p && byId.has(p); p = byId.get(p)!.parentCategoryId) {
      if (isSingleCase(p)) isSubTheme = true
      if (getIds.has(p)) getId = p
    }
    if (isSubTheme) continue
    pets.push({
      cluster,
      documentId: casesOf(cluster.id)[0],
      statementCount: statementCount(cluster),
      passageCount: passagesOf.get(cluster.id)?.length ?? 0,
      getId
    })
  }

  const created = (a: CategoryRecord, b: CategoryRecord): number => a.createdAt.localeCompare(b.createdAt)
  return {
    cases: cases.map((c) => ({
      documentId: c.documentId,
      title: c.documentTitle,
      shortName: shortName.get(c.documentId) ?? c.documentTitle,
      folderId: folderOfCase.get(c.documentId) ?? null,
      pets: pets.filter((p) => p.documentId === c.documentId).sort((a, b) => created(a.cluster, b.cluster))
    })),
    gets: data.categories
      .filter((c) => getIds.has(c.id))
      .sort(created)
      .map((cluster) => ({
        cluster,
        pets: pets.filter((p) => p.getId === cluster.id),
        documentIds: casesOf(cluster.id)
      }))
  }
}

/** Smith et al.'s rule of thumb for larger samples, not a rule: a group
 * theme is plausible when at least half the participants inhabit it. */
export function belowHalf(contributors: number, participants: number): boolean {
  return participants > 0 && contributors * 2 < participants
}

/** The tag marking the workshop's own memos (one per GET, one general). */
export const WORKSHOP_MEMO_TAG = 'IPA workshop'

export type IpaClusterRole =
  | { role: 'pet'; documentId: string; participant: string }
  | { role: 'subtheme'; participant: string }
  | { role: 'get'; contributors: number; participants: number }
  | { role: 'folder'; participant: string }

/** What each cluster is in an IPA project, read as the workshop reads it —
 * for the Codes and Notes trees, where every cluster otherwise looks the
 * same. Empty unless the project is visibly doing IPA (an experiential
 * statement written, or a group theme made in the workshop): elsewhere a
 * cluster drawn from one interview is no personal theme. */
export function ipaClusterRoles(data: ProjectData): Map<string, IpaClusterRole> {
  const roles = new Map<string, IpaClusterRole>()
  const statementTypes = new Set(data.noteCategories.filter(isStatementCategory).map((c) => c.id))
  const doingIpa =
    data.method === 'ipa' ||
    data.categories.some((c) => c.groupTheme || c.folderFor) ||
    data.notes.some((n) => n.noteCategoryId !== null && statementTypes.has(n.noteCategoryId))
  if (!doingIpa) return roles
  const workshop = buildIpaWorkshop(data)
  const participantCount = workshop.cases.length
  for (const c of workshop.cases) {
    if (c.folderId) roles.set(c.folderId, { role: 'folder', participant: c.shortName })
    for (const pet of c.pets) roles.set(pet.cluster.id, { role: 'pet', documentId: c.documentId, participant: c.shortName })
  }
  for (const get of workshop.gets) {
    roles.set(get.cluster.id, { role: 'get', contributors: get.documentIds.length, participants: participantCount })
  }
  // Below a PET, its sub-themes.
  const byParent = new Map<string, string[]>()
  for (const c of data.categories) {
    if (c.parentCategoryId) byParent.set(c.parentCategoryId, [...(byParent.get(c.parentCategoryId) ?? []), c.id])
  }
  for (const c of workshop.cases) {
    for (const pet of c.pets) {
      const stack = [...(byParent.get(pet.cluster.id) ?? [])]
      while (stack.length > 0) {
        const id = stack.pop()!
        roles.set(id, { role: 'subtheme', participant: c.shortName })
        stack.push(...(byParent.get(id) ?? []))
      }
    }
  }
  return roles
}

// Worked out once per state of the project, however many tree rows ask.
const rolesCache = new WeakMap<ProjectData, Map<string, IpaClusterRole>>()
export function cachedIpaClusterRoles(data: ProjectData): Map<string, IpaClusterRole> {
  let roles = rolesCache.get(data)
  if (!roles) rolesCache.set(data, (roles = ipaClusterRoles(data)))
  return roles
}
