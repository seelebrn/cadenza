// The interface's language, as the renderer last reported it (see the
// renderer's lib/i18n.ts): for the main process's own words — file dialog
// titles and filters. French until told otherwise, like the renderer.

let language: 'fr' | 'en' = 'fr'

export function setLanguage(value: string): void {
  language = value === 'en' ? 'en' : 'fr'
}

export function tr(en: string, fr: string): string {
  return language === 'fr' ? fr : en
}
