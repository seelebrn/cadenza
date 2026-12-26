import { plural, useLanguage, useT } from '../lib/i18n'
import type { LlmImportReport } from '@shared/llmCodesImport'

function LlmImportSummary({ report, onClose }: { report: LlmImportReport; onClose: () => void }): JSX.Element {
  const t = useT()
  const language = useLanguage()
  const count = (n: number, en: [string, string], fr: [string, string]): string =>
    plural(language, n, t(en[0], fr[0]), t(en[1], fr[1]))
  const parts = [
    count(report.codes, ['new code', 'new codes'], ['nouveau code', 'nouveaux codes']),
    count(report.codesReused, ['code reused', 'codes reused'], ['code repris', 'codes repris']),
    count(report.documentsCreated, ['new document', 'new documents'], ['nouveau document', 'nouveaux documents']),
    count(report.documentsMatched, ['document matched', 'documents matched'], ['document retrouvé', 'documents retrouvés']),
    count(report.codings, ['coding', 'codings'], ['codage', 'codages']),
    count(report.notes, ['note', 'notes'], ['note', 'notes'])
  ]
  return (
    <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
      <div className="flex items-start justify-between gap-2">
        <p>
          {t('LLM import:', 'Import LLM :')} {parts.join(', ')}.
        </p>
        <button className="text-slate-400 hover:text-slate-700" aria-label={t('Close', 'Fermer')} onClick={onClose}>
          ✕
        </button>
      </div>
      {report.skipped.length > 0 && (
        <ul className="mt-1 max-h-32 list-disc overflow-auto pl-4 text-amber-700">
          {report.skipped.map((s, i) => (
            <li key={i}>
              {t('Skipped:', 'Ignoré :')} {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default LlmImportSummary
