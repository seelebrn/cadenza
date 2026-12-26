import { useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import FeedbackLink from './FeedbackLink'
import type { QdpxImportReport } from '@shared/refiQda'
import LanguageSwitch from './LanguageSwitch'
import LlmImportSummary from './LlmImportSummary'
import type { LlmImportReport } from '@shared/llmCodesImport'
import { METHODS, type Method } from '@shared/methods'
import { methodHint, methodLabel, methodShortLabel } from '../lib/methods'
import { plural, useLanguage, useT } from '../lib/i18n'

function ProjectHome(): JSX.Element {
  const t = useT()
  const language = useLanguage()
  const [name, setName] = useState(() => t('Untitled project', 'Projet sans titre'))
  const recent = useProjectStore((s) => s.recent)
  const error = useProjectStore((s) => s.error)
  const newProject = useProjectStore((s) => s.newProject)
  const openProject = useProjectStore((s) => s.openProject)
  const openRecent = useProjectStore((s) => s.openRecent)
  const removeRecent = useProjectStore((s) => s.removeRecent)
  const openExample = useProjectStore((s) => s.openExample)
  const importQdpx = useProjectStore((s) => s.importQdpx)
  const importLlmCodes = useProjectStore((s) => s.importLlmCodes)
  const [llmReport, setLlmReport] = useState<LlmImportReport | null>(null)
  const [importReport, setImportReport] = useState<QdpxImportReport | null>(null)
  // The method the new project is set up for: it decides which tools show.
  const [method, setMethod] = useState<Method>('thematic')

  return (
    // Centered when it fits, scrolling from the top when it doesn't (the
    // method choice makes it taller than a small window).
    <div className="h-full overflow-y-auto">
    <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center gap-8 px-8 py-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Cadenza</h1>
          <p className="text-sm text-slate-500">
            {t('Qualitative data analysis, kept local.', 'Analyse de données qualitatives, sur votre ordinateur.')}
          </p>
        </div>
        <LanguageSwitch />
      </div>

      {error && (
        <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-4">
      <fieldset className="mb-3">
        <legend className="mb-1.5 text-sm font-medium text-slate-600">
          {t('Your method', 'Votre méthode')}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <label
              key={m}
              className={`flex cursor-pointer items-start gap-2 rounded border px-2.5 py-2 text-sm ${
                method === m ? 'border-slate-700 bg-slate-50' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input type="radio" className="mt-1" name="method" checked={method === m} onChange={() => setMethod(m)} />
              <span>
                <span className="block font-medium text-slate-800">{methodLabel(m, t)}</span>
                <span className="block text-xs text-slate-500">{methodHint(m, t)}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          {t(
            'Only the tools of this method show. It can be changed later, at the top of the project; nothing is lost.',
            "Seuls les outils de cette méthode s'affichent. Elle se change ensuite en haut du projet ; rien n'est perdu."
          )}
        </p>
      </fieldset>
      <div className="flex gap-3">
        <input
          className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('Project name', 'Nom du projet')}
        />
        <button
          className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          onClick={() => void newProject(name || t('Untitled project', 'Projet sans titre'), method)}
        >
          {t('New project', 'Nouveau projet')}
        </button>
        <button
          className="rounded border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100"
          onClick={() => void openProject()}
        >
          {t('Open project…', 'Ouvrir un projet…')}
        </button>
      </div>
      </div>

      <p className="-mt-4 text-sm text-slate-500">
        {t('New to Cadenza?', 'Vous découvrez Cadenza ?')}{' '}
        <button
          className="font-medium text-slate-700 underline hover:text-slate-900"
          onClick={() => void openExample(method)}
        >
          {t('Explore an example project', "Explorer un projet d'exemple")} ({methodShortLabel(method, t)})
        </button>{' '}
        {t(
          '— a small fictional study, already worked through with the method chosen above.',
          '— une petite étude fictive, déjà travaillée avec la méthode choisie ci-dessus.'
        )}
      </p>

      <p className="-mt-4 text-sm text-slate-500">
        {t('Coming from another tool?', "Vous venez d'un autre logiciel ?")}{' '}
        <button
          className="font-medium text-slate-700 underline hover:text-slate-900"
          onClick={() => void importQdpx().then((report) => setImportReport(report))}
        >
          {t('Import a REFI-QDA project (.qdpx)', 'Importer un projet REFI-QDA (.qdpx)')}
        </button>{' '}
        {t(
          "— the exchange format NVivo, MAXQDA, ATLAS.ti and QualCoder can export. Documents, codes, coded passages, notes, case attributes and sets come across; audio/video and layouts don't.",
          "— le format d'échange que NVivo, MAXQDA, ATLAS.ti et QualCoder savent exporter. Documents, codes, passages codés, notes, attributs de cas et ensembles sont repris ; ni l'audio/vidéo ni les mises en page."
        )}
      </p>
      {importReport && (
        <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {language === 'fr'
            ? `Importés : ${plural(language, importReport.documents, 'document', 'documents')}, ${plural(language, importReport.codes, 'code', 'codes')}, ${plural(language, importReport.codings, 'passage codé', 'passages codés')}, ${plural(language, importReport.notes, 'note', 'notes')} et ${plural(language, importReport.clusters, 'cluster', 'clusters')}, dans un nouveau projet — enregistrez-le pour le garder.`
            : `Imported ${plural(language, importReport.documents, 'document', 'documents')}, ${plural(language, importReport.codes, 'code', 'codes')}, ${plural(language, importReport.codings, 'coded passage', 'coded passages')}, ${plural(language, importReport.notes, 'note', 'notes')} and ${plural(language, importReport.clusters, 'cluster', 'clusters')} as a new project — save it to keep it.`}
          {importReport.skipped.length > 0 && (
            <ul className="mt-1 list-disc pl-4 text-amber-700">
              {importReport.skipped.map((s, i) => (
                <li key={i}>
                  {t('Skipped:', 'Ignoré :')} {s}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* IPA works without codes: an imported codebook would not show there. */}
      <p className="-mt-4 text-sm text-slate-500">
        {t('Coded by a language model?', 'Un corpus codé par un LLM ?')}{' '}
        <button
          className="font-medium text-slate-700 underline hover:text-slate-900"
          onClick={() => void importLlmCodes(method === 'ipa' ? 'thematic' : method).then(setLlmReport)}
        >
          {t('Import LLM-coded data (.json)', 'Importer des données codées par un LLM (.json)')}
        </button>
      </p>
      {llmReport && <LlmImportSummary report={llmReport} onClose={() => setLlmReport(null)} />}

      <div>
        <h2 className="mb-2 text-sm font-medium text-slate-500">{t('Recent projects', 'Projets récents')}</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-slate-400">{t('No recent projects yet.', 'Aucun projet récent pour le moment.')}</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {recent.map((entry) => (
              <li key={entry.filePath} className="group flex items-center">
                <button
                  className="flex flex-1 flex-col items-start px-4 py-3 text-left hover:bg-slate-50"
                  onClick={() => void openRecent(entry.filePath)}
                >
                  <span className="text-sm font-medium">{entry.name}</span>
                  <span className="text-xs text-slate-400">{entry.filePath}</span>
                </button>
                <button
                  className="mr-3 rounded px-2 py-1 text-xs text-slate-300 opacity-0 hover:bg-slate-100 hover:text-slate-600 group-hover:opacity-100"
                  title={t('Remove from recent projects', 'Retirer des projets récents')}
                  aria-label={t(`Remove ${entry.name} from recent projects`, `Retirer ${entry.name} des projets récents`)}
                  onClick={(e) => {
                    e.stopPropagation()
                    void removeRecent(entry.filePath)
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <FeedbackLink />
    </div>
    </div>
  )
}

export default ProjectHome
