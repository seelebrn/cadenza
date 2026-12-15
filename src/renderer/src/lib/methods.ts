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
  /** Inventory items (beside codes): the comprehensive interview's, and the free mode's. */
  items: boolean
  analysisTabs: AnalysisTab[]
  exportModes: ExportMode[]
  draftAxes: ResultsDraftAxis[]
}

const ALL_TABS: AnalysisTab[] = ['retrieval', 'search', 'categories', 'compare', 'ipa', 'aqa', 'cooccurrence', 'journal', 'fiches']

export const FEATURES: Record<Method, MethodFeatures> = {
  thematic: {
    codes: true,
    questions: false,
    ipa: false,
    items: false,
    analysisTabs: ['retrieval', 'search', 'categories', 'compare', 'cooccurrence', 'journal'],
    exportModes: ['standard', 'draft'],
    draftAxes: ['theme', 'case']
  },
  ipa: {
    codes: false,
    questions: false,
    ipa: true,
    items: false,
    analysisTabs: ['retrieval', 'search', 'compare', 'ipa', 'journal'],
    exportModes: ['ipa', 'draft', 'standard'],
    draftAxes: ['ipa']
  },
  aqa: {
    codes: true,
    questions: true,
    ipa: false,
    items: false,
    analysisTabs: ['aqa', 'retrieval', 'search', 'compare', 'journal'],
    exportModes: ['draft', 'standard'],
    draftAxes: ['question']
  },
  // The comprehensive interview (Kaufmann): fiches (a passage, its
  // commentary) read case by case, hypotheses filed in an evolving plan
  // (clusters), cases set side by side; a few codes and items as an index.
  kaufmann: {
    codes: true,
    questions: false,
    ipa: false,
    items: true,
    analysisTabs: ['compare', 'fiches', 'retrieval', 'search', 'categories', 'journal'],
    exportModes: ['draft', 'standard'],
    draftAxes: ['case', 'theme']
  },
  free: {
    codes: true,
    questions: true,
    ipa: true,
    items: true,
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
      return t('AQA (analyse par questionnement analytique, Paillé & Mucchielli)', 'AQA (analyse par questionnement analytique)')
    case 'kaufmann':
      return t('Comprehensive interview (Kaufmann)', 'Entretien compréhensif (Kaufmann)')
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
    case 'kaufmann':
      return t('Comprehensive interview', 'Entretien compréhensif')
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
        'Analysing by putting questions to the corpus: a canevas of questions, answers written on the passages, a synthetic answer per question.',
        'Un canevas de questions, des réponses écrites sur les passages, une réponse synthétique par question.'
      )
    case 'kaufmann':
      return t(
        'Each case first: sheets (a passage, its commentary), recurrent phrases, hypotheses filed in an evolving plan; codes and items to find your way.',
        "Chaque cas d'abord : fiches (un extrait, son commentaire), phrases récurrentes, hypothèses rangées dans un plan évolutif ; codes et items pour se repérer."
      )
    case 'free':
      return t('Every tool, for mixed methods or anything else.', 'Tous les outils, pour les méthodes mixtes ou tout le reste.')
  }
}
