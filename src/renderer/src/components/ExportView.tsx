import { useState } from 'react'
import { useFeatures, type ExportMode } from '../lib/methods'
import { useProjectStore } from '../store/projectStore'
import type { ReportExportFormat } from '@shared/api'
import { buildProjectReport, buildResultsDraftReport, hasComparisonData } from '../lib/reportBuilders'
import type { ReportLanguage, ResultsDraftAxis } from '../lib/reportBuilders'
import { buildIpaTablesReport } from '../lib/ipaTables'
import { buildTranscriptsReport } from '../lib/transcripts'
import FeedbackLink from './FeedbackLink'
import { dateLocale, plural, useLanguage, useT } from '../lib/i18n'
import { EMPTY_PASSAGE_QUERY, queryPassages } from '@shared/retrieval'
import { buildPassageSheet, buildQuerySheet } from '@shared/spreadsheet'
import { getAttributeNames } from '@shared/documentOps'

const FORMATS: { value: ReportExportFormat; label: string }[] = [
  { value: 'docx', label: 'Word (.docx)' },
  { value: 'html', label: 'HTML (.html)' },
  { value: 'pdf', label: 'PDF (.pdf)' }
]

// Language names stay in their own language, whatever the interface's.
const LANGUAGES: { value: ReportLanguage; label: string }[] = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'English' }
]

const DRAFT_AXES: { value: ResultsDraftAxis; label: string; labelFr: string; hint: string; hintFr: string }[] = [
  {
    value: 'theme',
    label: 'By cluster',
    labelFr: 'Par cluster',
    hint: 'One section per cluster, its quotes item by item, signed with who said them — Reflexive TA, IPA.',
    hintFr: 'Une section par cluster, ses citations item par item, signées de qui les a dites — AT réflexive, IPA.'
  },
  {
    value: 'case',
    label: 'By case',
    labelFr: 'Par cas',
    hint: "One section per document, its quotes grouped by cluster, keeping each case's own logic — the comprehensive interview (Kaufmann).",
    hintFr: 'Une section par document, ses citations regroupées par cluster, en gardant la logique propre à chaque cas — entretien compréhensif (Kaufmann).'
  },
  {
    value: 'ipa',
    label: 'IPA: by group theme',
    labelFr: 'IPA : par thème de groupe',
    hint: 'One section per group experiential theme, each participant with their personal theme, quotes (with where they are) and experiential statements — IPA.',
    hintFr: 'Une section par thème expérientiel de groupe, chaque participant avec son thème personnel, ses citations (avec leur emplacement) et ses énoncés expérientiels — IPA.'
  },
  {
    value: 'question',
    label: 'By question',
    labelFr: 'Par question',
    hint: 'One section per question-cluster, with its quotes and answer-notes in the order written — AQA.',
    hintFr: "Une section par cluster-question, avec ses citations et ses notes-réponses dans l'ordre de rédaction — AQA."
  }
]


/** Phase 8's report exporter, plus the results-draft mode added afterward.
 * Two genuinely different mental models share this dialog: the standard
 * report is an *inventory* (check some boxes, get everything filed under
 * them, for reference); the results draft is a *drafting aid* that
 * reorganizes the same material around an axis the writer must pick
 * themselves (buildResultsDraftReport's own comment says why it's not
 * auto-detected) into a skeleton still waiting for their interpretation —
 * different enough in kind that bolting it on as more checkboxes next to
 * "include comparison" would have muddled both. */
function ExportView(): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const t = useT()
  const uiLanguage = useLanguage()

  const [modeChoice, setMode] = useState<ExportMode | null>(null)
  // What the project's method uses: its export modes and draft axes, first one by default.
  const features = useFeatures()
  const mode: ExportMode = modeChoice && features.exportModes.includes(modeChoice) ? modeChoice : features.exportModes[0]

  const [includeCodes, setIncludeCodes] = useState(true)
  const [includeNotes, setIncludeNotes] = useState(false)
  const [includeComparison, setIncludeComparison] = useState(false)
  const [includeVerbatim, setIncludeVerbatim] = useState(false)
  const [contextWords, setContextWords] = useState(15)
  const [includeFrequency, setIncludeFrequency] = useState(false)
  const [includeCooccurrence, setIncludeCooccurrence] = useState(false)

  const [axisChoice, setDraftAxis] = useState<ResultsDraftAxis | null>(null)
  const draftAxis: ResultsDraftAxis =
    axisChoice && features.draftAxes.includes(axisChoice) ? axisChoice : features.draftAxes[0]
  const [draftIncludeNotes, setDraftIncludeNotes] = useState(true)
  const [draftContextWords, setDraftContextWords] = useState(0)
  const [draftQuotesPerItem, setDraftQuotesPerItem] = useState(3)
  const [draftItemsPerCluster, setDraftItemsPerCluster] = useState(0)
  const [draftItemOrder, setDraftItemOrder] = useState<'shared' | 'cluster'>('cluster')
  // Case attributes signing each quote, after the interviewee's name.
  const [draftSignature, setDraftSignature] = useState<string[]>([])

  const [ipaPersonal, setIpaPersonal] = useState(true)
  const [ipaGroup, setIpaGroup] = useState(true)
  const [ipaQuotesPerStatement, setIpaQuotesPerStatement] = useState(1)

  // The exported document's own wording; the data stays as written. Starts
  // from the interface's language, then changeable on its own.
  const [language, setLanguage] = useState<ReportLanguage>(uiLanguage)

  const [format, setFormat] = useState<ReportExportFormat>('docx')
  const [status, setStatus] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const exportQdpx = useProjectStore((s) => s.exportQdpx)
  const [isExchanging, setIsExchanging] = useState(false)
  const [exchangeStatus, setExchangeStatus] = useState<string | null>(null)
  const [isTabulating, setIsTabulating] = useState(false)
  const [transcriptStatus, setTranscriptStatus] = useState<string | null>(null)
  const [spreadsheetStatus, setSpreadsheetStatus] = useState<string | null>(null)

  if (!data) return null

  const comparisonAvailable = hasComparisonData(data)
  const attributeNames = getAttributeNames(data)
  const nothingSelected =
    (mode === 'standard' && !includeCodes && !includeNotes && !includeComparison && !includeCooccurrence) ||
    (mode === 'ipa' && !ipaPersonal && !ipaGroup)

  async function handleExport(): Promise<void> {
    if (!data) return
    setStatus(null)
    setIsExporting(true)
    try {
      const report =
        mode === 'standard'
          ? buildProjectReport(data, {
              language,
              includeCodes,
              includeNotes,
              includeComparison: includeComparison && comparisonAvailable,
              includeVerbatim,
              contextWords: includeVerbatim ? Math.max(0, contextWords) : 0,
              includeFrequency,
              includeCooccurrence: includeCooccurrence && comparisonAvailable
            })
          : mode === 'ipa'
            ? buildIpaTablesReport(data, {
                language,
                personal: ipaPersonal,
                group: ipaGroup,
                quotesPerStatement: Math.max(0, ipaQuotesPerStatement)
              })
            : buildResultsDraftReport(data, {
              axis: draftAxis,
              language,
              includeNotes: draftIncludeNotes,
              contextWords: Math.max(0, draftContextWords),
              quotesPerItem: Math.max(0, draftQuotesPerItem),
              itemsPerCluster: Math.max(0, draftItemsPerCluster),
              itemOrder: draftItemOrder,
              signatureAttributes: attributeNames.filter((name) => draftSignature.includes(name))
            })
      const savedPath = await window.api.export.report(report, format, data.name)
      setStatus(savedPath ? t(`Exported to ${savedPath}`, `Exporté vers ${savedPath}`) : null)
    } catch (e) {
      setStatus(t(`Export failed: ${(e as Error).message}`, `Échec de l'export : ${(e as Error).message}`))
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
    <div className="mx-auto max-w-xl p-6">
      <h2 className="mb-1 text-lg font-semibold text-slate-800">{t('Export a report', 'Exporter un rapport')}</h2>
      <p className="mb-4 text-sm text-slate-500">
        {mode === 'standard'
          ? t(
              'Pick what to include — everything checked below lands in one document.',
              "Choisissez ce qu'il faut inclure — tout ce qui est coché ci-dessous va dans un seul document."
            )
          : mode === 'ipa'
            ? t(
                'The tables of an interpretative phenomenological analysis (Smith, Flowers & Larkin, 2022), read off your clusters (the themes) and the codes or notes filed in them (the experiential statements).',
                "Les tableaux d'une analyse phénoménologique interprétative (Smith, Flowers & Larkin, 2022), tirés de vos clusters (les thèmes) et des codes ou notes qui y sont rangés (les énoncés expérientiels)."
              )
            : t(
                'The skeleton of a results section, organized around one axis: a table of participants, an overview of the clusters, then a few signed quotes per item with your notes under them, and highlighted spots for what only you can write.',
                "Le squelette d'une partie résultats, organisé autour d'un axe : un tableau des participants, une vue d'ensemble des clusters, puis quelques citations signées par item avec vos notes en dessous, et des emplacements surlignés pour ce que vous seul pouvez écrire."
              )}
      </p>

      <div className="mb-4 flex gap-1 rounded border border-slate-200 bg-slate-50 p-1 text-sm">
        {features.exportModes.map((m) => (
          <button
            key={m}
            className={`flex-1 rounded px-3 py-1.5 font-medium ${mode === m ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}
            onClick={() => setMode(m)}
          >
            {m === 'standard'
              ? t('Standard report', 'Rapport standard')
              : m === 'draft'
                ? t('Results draft', 'Brouillon de résultats')
                : t('IPA tables', 'Tableaux IPA')}
          </button>
        ))}
      </div>

      {mode === 'ipa' ? (
        <div className="space-y-3 rounded border border-slate-200 p-4">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={ipaPersonal} onChange={(e) => setIpaPersonal(e.target.checked)} />
            <span>
              {t(
                'Personal experiential themes, one table per participant',
                'Thèmes expérientiels personnels, un tableau par participant'
              )}
              <span className="block text-xs text-slate-400">
                {t(
                  'Each cluster holding passages of the interview, its statements, a quote and where each passage is (§); then the statements not in a theme yet.',
                  "Chaque cluster contenant des passages de l'entretien, ses énoncés, une citation et l'emplacement de chaque passage (§) ; puis les énoncés qui ne sont encore dans aucun thème."
                )}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={ipaGroup} onChange={(e) => setIpaGroup(e.target.checked)} />
            <span>
              {t('Group experiential themes', 'Thèmes expérientiels de groupe')}
              <span className="block text-xs text-slate-400">
                {t(
                  'Each cluster against each participant, and how many participants it gathers; then each top-level cluster with what each participant contributes to it.',
                  "Chaque cluster croisé avec chaque participant, et le nombre de participants qu'il rassemble ; puis chaque cluster de premier niveau avec ce que chaque participant y apporte."
                )}
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2 border-t border-slate-100 pt-3 text-sm">
            {t('Quotes per statement:', 'Citations par énoncé :')}
            <input
              type="number"
              min={0}
              className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
              value={ipaQuotesPerStatement}
              onChange={(e) => setIpaQuotesPerStatement(Number(e.target.value))}
            />
            <span className="text-xs text-slate-400">{t('(0 = all; every location is listed anyway)', '(0 = toutes ; chaque emplacement est listé de toute façon)')}</span>
          </label>
        </div>
      ) : mode === 'draft' ? (
        <div className="space-y-3 rounded border border-slate-200 p-4">
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">{t('Organize by', 'Organiser par')}</legend>
            {DRAFT_AXES.filter((a) => features.draftAxes.includes(a.value)).map((a) => (
              <label key={a.value} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  className="mt-0.5"
                  name="draft-axis"
                  checked={draftAxis === a.value}
                  onChange={() => setDraftAxis(a.value)}
                />
                <span>
                  {t(a.label, a.labelFr)}
                  <span className="block text-xs text-slate-400">{t(a.hint, a.hintFr)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="border-t border-slate-100 pt-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draftIncludeNotes}
                onChange={(e) => setDraftIncludeNotes(e.target.checked)}
              />
              {t(
                'Include my analytic notes (each under the quote it is on)',
                "Inclure mes notes analytiques (chacune sous la citation qu'elle commente)"
              )}
            </label>
            {draftAxis !== 'case' && draftAxis !== 'ipa' && (
              <>
                <label className="mt-2.5 flex items-center gap-2 text-sm">
                  {t('Items illustrated per cluster:', 'Items illustrés par cluster :')}
                  <input
                    type="number"
                    min={0}
                    className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                    value={draftItemsPerCluster}
                    onChange={(e) => setDraftItemsPerCluster(Number(e.target.value))}
                  />
                  <span className="text-xs text-slate-400">{t('(0 = all; the others are just named)', '(0 = tous ; les autres sont seulement nommés)')}</span>
                </label>
                <label className="mt-1.5 flex items-center gap-2 text-sm">
                  {t('Order items:', 'Ordre des items :')}
                  <select
                    className="rounded border border-slate-300 px-1.5 py-0.5"
                    value={draftItemOrder}
                    onChange={(e) => setDraftItemOrder(e.target.value as 'shared' | 'cluster')}
                  >
                    <option value="cluster">{t('as filed in the cluster', 'tels que rangés dans le cluster')}</option>
                    <option value="shared">
                      {t(
                        'most shared first (found in the most interviews)',
                        "les plus partagés d'abord (présents dans le plus d'entretiens)"
                      )}
                    </option>
                  </select>
                </label>
              </>
            )}
            <label className="mt-2.5 flex items-center gap-2 text-sm">
              {draftAxis === 'case'
                ? t('Quotes per cluster in each interview:', 'Citations par cluster dans chaque entretien :')
                : draftAxis === 'ipa'
                  ? t('Quotes per participant in each group theme:', 'Citations par participant dans chaque thème de groupe :')
                  : t('Quotes per item:', 'Citations par item :')}
              <input
                type="number"
                min={0}
                className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                value={draftQuotesPerItem}
                onChange={(e) => setDraftQuotesPerItem(Number(e.target.value))}
              />
              <span className="text-xs text-slate-400">{t('(0 = all; spread across interviews)', '(0 = toutes ; réparties entre les entretiens)')}</span>
            </label>
            {draftAxis !== 'case' && (
              <div className="mt-2.5 text-sm">
                {t("Sign each quote with the interviewee's name", 'Signer chaque citation du nom de la personne interviewée')}
                {attributeNames.length > 0 ? t(', followed by:', ', suivi de :') : '.'}
                {attributeNames.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {attributeNames.map((name) => (
                      <label key={name} className="flex items-center gap-1.5 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={draftSignature.includes(name)}
                          onChange={(e) =>
                            setDraftSignature((prev) =>
                              e.target.checked ? [...prev, name] : prev.filter((n) => n !== name)
                            )
                          }
                        />
                        {name}
                      </label>
                    ))}
                  </div>
                ) : (
                  <span className="block text-xs text-slate-400">
                    {t(
                      'Add case attributes (age, role…) at the top of each document to add them to the signature and to the table of participants.',
                      'Ajoutez des attributs de cas (âge, rôle…) en tête de chaque document pour les ajouter à la signature et au tableau des participants.'
                    )}
                  </span>
                )}
              </div>
            )}
            <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
              {t('Words of surrounding context per quote:', 'Mots de contexte autour de chaque citation :')}
              <input
                type="number"
                min={0}
                className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                value={draftContextWords}
                onChange={(e) => setDraftContextWords(Number(e.target.value))}
              />
              <span className="text-slate-400">{t('(0 = just the quote)', '(0 = la citation seule)')}</span>
            </label>
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded border border-slate-200 p-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeCodes} onChange={(e) => setIncludeCodes(e.target.checked)} />
            {t(
              'Codebook (codes/items by cluster, with their hierarchy and definitions)',
              'Livre de codes (codes/items par cluster, avec leur hiérarchie et leurs définitions)'
            )}
          </label>
          {includeCodes && (
            <label className="ml-6 flex items-center gap-2 text-xs text-slate-500">
              <input
                type="checkbox"
                checked={includeFrequency}
                onChange={(e) => setIncludeFrequency(e.target.checked)}
              />
              {t(
                'Include a code-frequency table (instances per code, project-wide)',
                'Inclure un tableau de fréquence des codes (occurrences par code, sur tout le projet)'
              )}
            </label>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
            {t(
              "Notes, grouped by the clusters they're filed under (with the codebook: inside its clusters, under the passage they're on)",
              "Notes, regroupées par les clusters où elles sont rangées (avec le livre de codes : dans ses clusters, sous le passage qu'elles commentent)"
            )}
          </label>

          <label
            className={`flex items-center gap-2 text-sm ${comparisonAvailable ? '' : 'text-slate-300'}`}
            title={comparisonAvailable ? undefined : t('Needs at least one document and one code', 'Il faut au moins un document et un code')}
          >
            <input
              type="checkbox"
              checked={includeComparison}
              disabled={!comparisonAvailable}
              onChange={(e) => setIncludeComparison(e.target.checked)}
            />
            {t('Cross-case comparison (codes × cases table)', 'Comparaison entre cas (tableau codes × cas)')}
          </label>

          <label
            className={`flex items-center gap-2 text-sm ${comparisonAvailable ? '' : 'text-slate-300'}`}
            title={comparisonAvailable ? undefined : t('Needs at least one document and one code', 'Il faut au moins un document et un code')}
          >
            <input
              type="checkbox"
              checked={includeCooccurrence}
              disabled={!comparisonAvailable}
              onChange={(e) => setIncludeCooccurrence(e.target.checked)}
            />
            {t('Code co-occurrence (codes × codes table)', 'Co-occurrence des codes (tableau codes × codes)')}
          </label>

          <div className="border-t border-slate-100 pt-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeVerbatim}
                disabled={!includeCodes && !includeNotes}
                onChange={(e) => setIncludeVerbatim(e.target.checked)}
              />
              {t(
                'Include verbatim quotes (for codebook and/or notes above)',
                'Inclure les citations verbatim (pour le livre de codes et/ou les notes ci-dessus)'
              )}
            </label>
            {includeVerbatim && (
              <label className="ml-6 mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                {t('Words of surrounding context per quote:', 'Mots de contexte autour de chaque citation :')}
                <input
                  type="number"
                  min={0}
                  className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                  value={contextWords}
                  onChange={(e) => setContextWords(Number(e.target.value))}
                />
                <span className="text-slate-400">{t('(0 = just the bare quote)', '(0 = la citation seule, sans contexte)')}</span>
              </label>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select
          className="rounded border border-slate-300 px-2 py-1.5 text-sm"
          title={t(
            "Language of the document's headings and labels (your data is exported as written)",
            "Langue des titres et libellés du document (vos données sont exportées telles qu'écrites)"
          )}
          aria-label={t('Document language', 'Langue du document')}
          value={language}
          onChange={(e) => setLanguage(e.target.value as ReportLanguage)}
        >
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
        <select
          className="rounded border border-slate-300 px-2 py-1.5 text-sm"
          aria-label={t('File format', 'Format de fichier')}
          value={format}
          onChange={(e) => setFormat(e.target.value as ReportExportFormat)}
        >
          {FORMATS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <button
          className="rounded bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          disabled={nothingSelected || isExporting}
          onClick={() => void handleExport()}
        >
          {isExporting ? t('Exporting…', 'Export en cours…') : t('Export', 'Exporter')}
        </button>
      </div>

      {status && <p className="mt-3 text-sm text-slate-600">{status}</p>}

      <p className="mt-6 text-xs text-slate-400">
        {t(
          'For a visual export of a board\'s spatial layout, use "Export as PDF" from the Board tab\'s toolbar instead — this dialog only covers written report content.',
          "Pour un export visuel de la disposition d'un tableau, utilisez plutôt « Exporter en PDF » dans la barre d'outils de l'onglet Tableau — cette fenêtre ne couvre que le contenu écrit du rapport."
        )}
      </p>

      <div className="mt-8 rounded border border-slate-200 p-4">
        <h3 className="text-sm font-semibold text-slate-700">{t('Spreadsheet', 'Tableur')}</h3>
        <p className="mt-1 text-xs text-slate-500">
          {t(
            'Every coded passage as an Excel table (.xlsx, opens in LibreOffice too): one row per passage, with its document, case attributes, codes, clusters and notes — for an appendix, or to sort and filter your own way. To export only some passages, filter them in Analysis → Retrieval and export from there.',
            "Tous les passages codés dans un tableau Excel (.xlsx, s'ouvre aussi dans LibreOffice) : une ligne par passage, avec son document, ses attributs de cas, ses codes, ses clusters et ses notes — pour une annexe, ou pour trier et filtrer à votre façon. Pour n'exporter que certains passages, filtrez-les dans Analyse → Extraits et exportez depuis là."
          )}
        </p>
        <button
          className="mt-3 rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
          disabled={isTabulating || data.codings.length === 0}
          onClick={() => {
            setIsTabulating(true)
            const results = queryPassages(data, EMPTY_PASSAGE_QUERY)
            const sheets = [
              buildPassageSheet(data, results, uiLanguage),
              buildQuerySheet(data, EMPTY_PASSAGE_QUERY, results.length, new Date().toLocaleString(dateLocale(uiLanguage)), uiLanguage)
            ]
            void window.api.export
              .spreadsheet(sheets, `${data.name} — coded passages`)
              .then((path) =>
                setSpreadsheetStatus(
                  path
                    ? t(
                        `Exported ${plural(uiLanguage, results.length, 'passage', 'passages')} to ${path}`,
                        `${plural(uiLanguage, results.length, 'passage exporté', 'passages exportés')} vers ${path}`
                      )
                    : null
                )
              )
              .catch((e: Error) => setSpreadsheetStatus(t(`Could not export: ${e.message}`, `Export impossible : ${e.message}`)))
              .finally(() => setIsTabulating(false))
          }}
        >
          {isTabulating ? t('Exporting…', 'Export en cours…') : t('Export coded passages (.xlsx)', 'Exporter les passages codés (.xlsx)')}
        </button>
        {spreadsheetStatus && <p className="mt-2 text-xs text-slate-600">{spreadsheetStatus}</p>}
      </div>

      <div className="mt-4 rounded border border-slate-200 p-4">
        <h3 className="text-sm font-semibold text-slate-700">{t('Transcripts, numbered', 'Transcriptions numérotées')}</h3>
        <p className="mt-1 text-xs text-slate-500">
          {t(
            'Every interview with the numbers its quotes are cited by — its lines, if you chose line numbers in the reader, its paragraphs otherwise — for an appendix. In the format and language chosen above.',
            'Chaque entretien avec les numéros par lesquels ses citations sont référencées — ses lignes, si vous avez choisi la numérotation des lignes dans le lecteur, ses paragraphes sinon — pour une annexe. Dans le format et la langue choisis ci-dessus.'
          )}
        </p>
        <button
          className="mt-3 rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
          disabled={data.documents.length === 0}
          onClick={() => {
            void window.api.export
              .report(buildTranscriptsReport(data, language), format, `${data.name} — transcripts`)
              .then((path) => setTranscriptStatus(path ? t(`Exported to ${path}`, `Exporté vers ${path}`) : null))
              .catch((e: Error) => setTranscriptStatus(t(`Could not export: ${e.message}`, `Export impossible : ${e.message}`)))
          }}
        >
          {t('Export the transcripts', 'Exporter les transcriptions')}
        </button>
        {transcriptStatus && <p className="mt-2 text-xs text-slate-600">{transcriptStatus}</p>}
      </div>

      <div className="mt-4 rounded border border-slate-200 p-4">
        <h3 className="text-sm font-semibold text-slate-700">{t('Exchange with other tools', "Échanger avec d'autres logiciels")}</h3>
        <p className="mt-1 text-xs text-slate-500">
          {t(
            'REFI-QDA (.qdpx) is the standard project format NVivo, MAXQDA, ATLAS.ti, QualCoder and data repositories accept. It carries your documents, codes, coded passages, notes, case attributes and clusters (as categories, with their nesting). Boards and their layout, cluster links, quotes filed directly under a cluster, and note tags have no equivalent in the standard and stay in the Cadenza project.',
            "REFI-QDA (.qdpx) est le format de projet standard qu'acceptent NVivo, MAXQDA, ATLAS.ti, QualCoder et les entrepôts de données. Il transporte vos documents, codes, passages codés, notes, attributs de cas et clusters (comme catégories, avec leur imbrication). Les tableaux et leur disposition, les liens entre clusters, les citations rangées directement sous un cluster et les étiquettes de notes n'ont pas d'équivalent dans le standard et restent dans le projet Cadenza."
          )}
        </p>
        <button
          className="mt-3 rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
          disabled={isExchanging}
          onClick={() => {
            setIsExchanging(true)
            void exportQdpx()
              .then((path) => setExchangeStatus(path ? t(`Exported to ${path}`, `Exporté vers ${path}`) : null))
              .finally(() => setIsExchanging(false))
          }}
        >
          {isExchanging ? t('Exporting…', 'Export en cours…') : t('Export as REFI-QDA project (.qdpx)', 'Exporter en projet REFI-QDA (.qdpx)')}
        </button>
        {exchangeStatus && <p className="mt-2 text-xs text-slate-600">{exchangeStatus}</p>}
      </div>

      <div className="mt-6">
        <FeedbackLink />
      </div>
    </div>
    </div>
  )
}

export default ExportView
