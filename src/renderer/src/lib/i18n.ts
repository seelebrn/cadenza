// The interface's language: French by default (Cadenza's students are
// mostly French-speaking), English on request; a per-computer preference,
// kept in localStorage like the panel widths, not in the project.
//
// Strings stay next to the code that uses them, the two languages side by
// side — t('Save', 'Enregistrer') — rather than behind keys in a catalog:
// a missing translation can't happen, and the English reads as before.
// Exports have their own language choice (ExportView), which starts from
// this one.

import { create } from 'zustand'

export type UiLanguage = 'fr' | 'en'

const LANGUAGE_KEY = 'cadenza.uiLanguage'

function readLanguage(): UiLanguage {
  try {
    return localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'fr'
  } catch {
    return 'fr'
  }
}

interface LanguageState {
  language: UiLanguage
  setLanguage: (language: UiLanguage) => void
}

export const useLanguageStore = create<LanguageState>((set) => ({
  language: readLanguage(),
  setLanguage: (language) => {
    set({ language })
    try {
      localStorage.setItem(LANGUAGE_KEY, language)
    } catch {
      // Kept for this session only.
    }
    document.documentElement.lang = language
    window.api?.app?.setLanguage?.(language)
  }
}))

export type Translate = (en: string, fr: string) => string

/** In a component: `const t = useT()`, then `t('Save', 'Enregistrer')`. */
export function useT(): Translate {
  const language = useLanguageStore((s) => s.language)
  return (en, fr) => (language === 'fr' ? fr : en)
}

/** Outside components (store messages): the language at the time of call. */
export function t(en: string, fr: string): string {
  return useLanguageStore.getState().language === 'fr' ? fr : en
}

export function useLanguage(): UiLanguage {
  return useLanguageStore((s) => s.language)
}

/** The locale dates are shown in, following the interface's language. */
export function dateLocale(language: UiLanguage): string {
  return language === 'fr' ? 'fr-FR' : 'en-GB'
}

/** "1 note" / "3 notes": a count and its noun, singular or plural (French
 * counts 0 and 1 as singular). */
export function plural(language: UiLanguage, n: number, one: string, many: string): string {
  const singular = language === 'fr' ? n <= 1 : n === 1
  return `${n} ${singular ? one : many}`
}
