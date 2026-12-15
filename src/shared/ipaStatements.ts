// IPA's experiential statements (Smith, Flowers & Larkin, 2022), written as
// notes of their own type, each drawn from the exploratory notes on its
// passage (NoteRecord.derivedFrom). The type is an ordinary note category,
// seeded in new projects and addable to older ones, recognized by its name
// in French or English.

import type { NoteCategoryDef, ProjectData } from './types'

export const STATEMENT_CATEGORY_NAME = 'Énoncé expérientiel'
export const STATEMENT_CATEGORY_COLOR = '#a16207'

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function isStatementCategory(category: NoteCategoryDef): boolean {
  const name = fold(category.name)
  return (name.includes('enonce') && name.includes('experientiel')) || name.includes('experiential statement')
}

export function statementCategory(data: ProjectData): NoteCategoryDef | null {
  return data.noteCategories.find(isStatementCategory) ?? null
}
