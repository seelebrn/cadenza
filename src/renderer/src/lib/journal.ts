import type { NoteCategoryDef, NoteRecord, ProjectData } from '@shared/types'

// The reflexive journal: the researcher's own trace — their position, doubts
// and decisions — gathered in time order, whatever the method. An entry is a
// note of a reflexive type, or any note written on the project as a whole.

export function isReflexiveType(category: NoteCategoryDef): boolean {
  return /r[ée]flexi/i.test(category.name)
}

export function reflexiveTypeId(data: ProjectData): string | null {
  return data.noteCategories.find(isReflexiveType)?.id ?? null
}

export function journalEntries(data: ProjectData): NoteRecord[] {
  const reflexive = new Set(data.noteCategories.filter(isReflexiveType).map((c) => c.id))
  return data.notes
    .filter((n) => (n.noteCategoryId && reflexive.has(n.noteCategoryId)) || n.attachedTo.kind === 'project')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
