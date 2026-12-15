import { useLanguageStore, type UiLanguage } from '../lib/i18n'

/** FR | EN: the interface's language (exports have their own choice). */
function LanguageSwitch(): JSX.Element {
  const language = useLanguageStore((s) => s.language)
  const setLanguage = useLanguageStore((s) => s.setLanguage)
  const option = (value: UiLanguage, label: string, title: string): JSX.Element => (
    <button
      className={`px-1.5 py-0.5 ${language === value ? 'bg-slate-700 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
      aria-pressed={language === value}
      title={title}
      onClick={() => setLanguage(value)}
    >
      {label}
    </button>
  )
  return (
    <span className="flex overflow-hidden rounded border border-slate-300 text-[11px] font-medium">
      {option('fr', 'FR', 'Interface en français')}
      {option('en', 'EN', 'English interface')}
    </span>
  )
}

export default LanguageSwitch
