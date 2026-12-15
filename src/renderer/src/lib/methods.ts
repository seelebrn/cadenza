// What the interface shows for each analysis method (see shared/methods.ts
// for the method itself and its note types). One table, read by every
// screen that has something to hide: changing method changes what shows,
// never what the project holds.

import { projectMethod, type Method } from '@shared/methods'
import { useProjectStore } from '../store/projectStore'
import type { AnalysisTab } from '../store/workspaceUiStore'
import type { ResultsDraftAxis } from './reportBuilders'
import type { Translate } from './i18n'

export type ExportMode = 'standard' | 'draft' | 'ipa'

export interface MethodFeatures {
  /** The Codes & items panel, and coding from the passage menu. */
  codes: boolean
  /** Question-clusters, the analytic question on notes, answering from a passage. */
  questions: boolean
  /** IPA: experiential statements, participant folders. */
  ipa: boolean
  analysisTabs: AnalysisTab[]
  exportModes: ExportMode[]
  draftAxes: ResultsDraftAxis[]
}

const ALL_TABS: AnalysisTab[] = ['retrieval', 'search', 'categories', 'compare', 'ipa', 'aqa', 'cooccurrence']

export const FEATURES: Record<Method, MethodFeatures> = {
  thematic: {
    codes: true,
    questions: false,
    ipa: false,
    analysisTabs: ['retrieval', 'search', 'categories', 'compare', 'cooccurrence'],
    exportModes: ['standard', 'draft'],
    draftAxes: ['theme', 'case']
  },
  ipa: {
    codes: false,
    questions: false,
    ipa: true,
    analysisTabs: ['retrieval', 'search', 'compare', 'ipa'],
    exportModes: ['ipa', 'draft', 'standard'],
    draftAxes: ['ipa']
  },
  aqa: {
    codes: true,
    questions: true,
    ipa: false,
    analysisTabs: ['aqa', 'retrieval', 'search', 'compare'],
    exportModes: ['draft', 'standard'],
    draftAxes: ['question']
  },
  free: {
    codes: true,
    questions: true,
    ipa: true,
    analysisTabs: ALL_TABS,
    exportModes: ['standard', 'draft', 'ipa'],
    draftAxes: ['theme', 'case', 'ipa', 'question']
  }
}

export function useMethod(): Method {
  return useProjectStore((s) => (s.data ? projectMethod(s.data) : 'free'))
}

export function useFeatures(): MethodFeatures {
  return FEATURES[useMethod()]
}

export function methodLabel(method: Method, t: Translate): string {
  switch (method) {
    case 'thematic':
      return t('Thematic analysis (inductive / reflexive)', 'Analyse thématique (ATI / ATR)')
    case 'ipa':
      return t('IPA (interpretative phenomenological analysis)', 'IPA (analyse phénoménologique interprétative)')
    case 'aqa':
      return t('AQA (analysis through analytic questioning)', 'AQA (analyse par questionnement analytique)')
    case 'free':
      return t('Free (every tool)', 'Libre (tous les outils)')
  }
}

export function methodShortLabel(method: Method, t: Translate): string {
  switch (method) {
    case 'thematic':
      return t('Thematic analysis', 'Analyse thématique')
    case 'ipa':
      return 'IPA'
    case 'aqa':
      return 'AQA'
    case 'free':
      return t('Free', 'Libre')
  }
}

export function methodHint(method: Method, t: Translate): string {
  switch (method) {
    case 'thematic':
      return t(
        'Codes, clusters (themes) and reflexive notes; the board to build the thematic map.',
        'Codes, clusters (thèmes) et notes réflexives ; le tableau pour construire la carte thématique.'
      )
    case 'ipa':
      return t(
        'Notes only: exploratory notes of three kinds, experiential statements, personal then group experiential themes; line numbers.',
        'Des notes seulement : notes exploratoires de trois types, énoncés expérientiels, thèmes personnels puis de groupe ; numéros de ligne.'
      )
    case 'aqa':
      return t(
        'A canevas of questions, answers written on the passages, a synthetic answer per question.',
        'Un canevas de questions, des réponses écrites sur les passages, une réponse synthétique par question.'
      )
    case 'free':
      return t(
        'Every tool, for the comprehensive interview, mixed methods, or anything else.',
        "Tous les outils, pour l'entretien compréhensif, les méthodes mixtes ou tout le reste."
      )
  }
}
