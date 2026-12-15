import { useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import type { ReportExportFormat } from '@shared/api'
import { buildProjectReport, buildResultsDraftReport, hasComparisonData } from '../lib/reportBuilders'
import type { ReportLanguage, ResultsDraftAxis } from '../lib/reportBuilders'
import { buildIpaTablesReport } from '../lib/ipaTables'
import FeedbackLink from './FeedbackLink'
import { EMPTY_PASSAGE_QUERY, queryPassages } from '@shared/retrieval'
import { buildPassageSheet, buildQuerySheet } from '@shared/spreadsheet'
import { getAttributeNames } from '@shared/documentOps'

const FORMATS: { value: ReportExportFormat; label: string }[] = [
  { value: 'docx', label: 'Word (.docx)' },
  { value: 'html', label: 'HTML (.html)' },
  { value: 'pdf', label: 'PDF (.pdf)' }
]

const LANGUAGES: { value: ReportLanguage; label: string }[] = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'English' }
]

const DRAFT_AXES: { value: ResultsDraftAxis; label: string; hint: string }[] = [
  {
    value: 'theme',
    label: 'By cluster',
    hint: 'One section per cluster, its quotes item by item, signed with who said them — Reflexive TA, IPA.'
  },
  {
    value: 'case',
    label: 'By case',
    hint: "One section per document, its quotes grouped by cluster, keeping each case's own logic — Kaufmann."
  },
  {
    value: 'question',
    label: 'By question',
    hint: 'One section per question-cluster, with its quotes and answer-notes in the order written — AQA.'
  }
]

type ExportMode = 'standard' | 'draft' | 'ipa'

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

  const [mode, setMode] = useState<ExportMode>('standard')

  const [includeCodes, setIncludeCodes] = useState(true)
  const [includeNotes, setIncludeNotes] = useState(false)
  const [includeComparison, setIncludeComparison] = useState(false)
  const [includeVerbatim, setIncludeVerbatim] = useState(false)
  const [contextWords, setContextWords] = useState(15)
  const [includeFrequency, setIncludeFrequency] = useState(false)
  const [includeCooccurrence, setIncludeCooccurrence] = useState(false)

  const [draftAxis, setDraftAxis] = useState<ResultsDraftAxis>('theme')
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

  // The exported document's own wording; the data stays as written.
  const [language, setLanguage] = useState<ReportLanguage>(() =>
    /^fr\b/i.test(navigator.language || '') ? 'fr' : 'en'
  )

  const [format, setFormat] = useState<ReportExportFormat>('docx')
  const [status, setStatus] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const exportQdpx = useProjectStore((s) => s.exportQdpx)
  const [isExchanging, setIsExchanging] = useState(false)
  const [exchangeStatus, setExchangeStatus] = useState<string | null>(null)
  const [isTabulating, setIsTabulating] = useState(false)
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
      setStatus(savedPath ? `Exported to ${savedPath}` : null)
    } catch (e) {
      setStatus(`Export failed: ${(e as Error).message}`)
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
    <div className="mx-auto max-w-xl p-6">
      <h2 className="mb-1 text-lg font-semibold text-slate-800">Export a report</h2>
      <p className="mb-4 text-sm text-slate-500">
        {mode === 'standard'
          ? 'Pick what to include — everything checked below lands in one document.'
          : mode === 'ipa'
            ? 'The tables of an interpretative phenomenological analysis (Smith, Flowers & Larkin, 2022), read off your clusters (the themes) and the codes or notes filed in them (the experiential statements).'
            : 'The skeleton of a results section, organized around one axis: a table of participants, an overview of the clusters, then a few signed quotes per item with your notes under them, and highlighted spots for what only you can write.'}
      </p>

      <div className="mb-4 flex gap-1 rounded border border-slate-200 bg-slate-50 p-1 text-sm">
        <button
          className={`flex-1 rounded px-3 py-1.5 font-medium ${mode === 'standard' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}
          onClick={() => setMode('standard')}
        >
          Standard report
        </button>
        <button
          className={`flex-1 rounded px-3 py-1.5 font-medium ${mode === 'draft' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}
          onClick={() => setMode('draft')}
        >
          Results draft
        </button>
        <button
          className={`flex-1 rounded px-3 py-1.5 font-medium ${mode === 'ipa' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}
          onClick={() => setMode('ipa')}
        >
          IPA tables
        </button>
      </div>

      {mode === 'ipa' ? (
        <div className="space-y-3 rounded border border-slate-200 p-4">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={ipaPersonal} onChange={(e) => setIpaPersonal(e.target.checked)} />
            <span>
              Personal experiential themes, one table per participant
              <span className="block text-xs text-slate-400">
                Each cluster holding passages of the interview, its statements, a quote and where each passage is (§);
                then the statements not in a theme yet.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={ipaGroup} onChange={(e) => setIpaGroup(e.target.checked)} />
            <span>
              Group experiential themes
              <span className="block text-xs text-slate-400">
                Each cluster against each participant, and how many participants it gathers; then each top-level
                cluster with what each participant contributes to it.
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2 border-t border-slate-100 pt-3 text-sm">
            Quotes per statement:
            <input
              type="number"
              min={0}
              className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
              value={ipaQuotesPerStatement}
              onChange={(e) => setIpaQuotesPerStatement(Number(e.target.value))}
            />
            <span className="text-xs text-slate-400">(0 = all; every location is listed anyway)</span>
          </label>
        </div>
      ) : mode === 'draft' ? (
        <div className="space-y-3 rounded border border-slate-200 p-4">
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400">Organize by</legend>
            {DRAFT_AXES.map((a) => (
              <label key={a.value} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  className="mt-0.5"
                  name="draft-axis"
                  checked={draftAxis === a.value}
                  onChange={() => setDraftAxis(a.value)}
                />
                <span>
                  {a.label}
                  <span className="block text-xs text-slate-400">{a.hint}</span>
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
              Include my analytic notes (each under the quote it is on)
            </label>
            {draftAxis !== 'case' && (
              <>
                <label className="mt-2.5 flex items-center gap-2 text-sm">
                  Items illustrated per cluster:
                  <input
                    type="number"
                    min={0}
                    className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                    value={draftItemsPerCluster}
                    onChange={(e) => setDraftItemsPerCluster(Number(e.target.value))}
                  />
                  <span className="text-xs text-slate-400">(0 = all; the others are just named)</span>
                </label>
                <label className="mt-1.5 flex items-center gap-2 text-sm">
                  Order items:
                  <select
                    className="rounded border border-slate-300 px-1.5 py-0.5"
                    value={draftItemOrder}
                    onChange={(e) => setDraftItemOrder(e.target.value as 'shared' | 'cluster')}
                  >
                    <option value="cluster">as filed in the cluster</option>
                    <option value="shared">most shared first (found in the most interviews)</option>
                  </select>
                </label>
              </>
            )}
            <label className="mt-2.5 flex items-center gap-2 text-sm">
              {draftAxis === 'case' ? 'Quotes per cluster in each interview:' : 'Quotes per item:'}
              <input
                type="number"
                min={0}
                className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                value={draftQuotesPerItem}
                onChange={(e) => setDraftQuotesPerItem(Number(e.target.value))}
              />
              <span className="text-xs text-slate-400">(0 = all; spread across interviews)</span>
            </label>
            {draftAxis !== 'case' && (
              <div className="mt-2.5 text-sm">
                Sign each quote with the interviewee's name
                {attributeNames.length > 0 ? ', followed by:' : '.'}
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
                    Add case attributes (age, role…) at the top of each document to add them to the signature and to
                    the table of participants.
                  </span>
                )}
              </div>
            )}
            <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
              Words of surrounding context per quote:
              <input
                type="number"
                min={0}
                className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                value={draftContextWords}
                onChange={(e) => setDraftContextWords(Number(e.target.value))}
              />
              <span className="text-slate-400">(0 = just the quote)</span>
            </label>
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded border border-slate-200 p-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeCodes} onChange={(e) => setIncludeCodes(e.target.checked)} />
            Codebook (codes/items by cluster, with their hierarchy and definitions)
          </label>
          {includeCodes && (
            <label className="ml-6 flex items-center gap-2 text-xs text-slate-500">
              <input
                type="checkbox"
                checked={includeFrequency}
                onChange={(e) => setIncludeFrequency(e.target.checked)}
              />
              Include a code-frequency table (instances per code, project-wide)
            </label>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
            Notes, grouped by the clusters they're filed under (with the codebook: inside its clusters, under the
            passage they're on)
          </label>

          <label
            className={`flex items-center gap-2 text-sm ${comparisonAvailable ? '' : 'text-slate-300'}`}
            title={comparisonAvailable ? undefined : 'Needs at least one document and one code'}
          >
            <input
              type="checkbox"
              checked={includeComparison}
              disabled={!comparisonAvailable}
              onChange={(e) => setIncludeComparison(e.target.checked)}
            />
            Cross-case comparison (codes × cases table)
          </label>

          <label
            className={`flex items-center gap-2 text-sm ${comparisonAvailable ? '' : 'text-slate-300'}`}
            title={comparisonAvailable ? undefined : 'Needs at least one document and one code'}
          >
            <input
              type="checkbox"
              checked={includeCooccurrence}
              disabled={!comparisonAvailable}
              onChange={(e) => setIncludeCooccurrence(e.target.checked)}
            />
            Code co-occurrence (codes × codes table)
          </label>

          <div className="border-t border-slate-100 pt-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeVerbatim}
                disabled={!includeCodes && !includeNotes}
                onChange={(e) => setIncludeVerbatim(e.target.checked)}
              />
              Include verbatim quotes (for codebook and/or notes above)
            </label>
            {includeVerbatim && (
              <label className="ml-6 mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                Words of surrounding context per quote:
                <input
                  type="number"
                  min={0}
                  className="w-16 rounded border border-slate-300 px-1.5 py-0.5"
                  value={contextWords}
                  onChange={(e) => setContextWords(Number(e.target.value))}
                />
                <span className="text-slate-400">(0 = just the bare quote)</span>
              </label>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <select
          className="rounded border border-slate-300 px-2 py-1.5 text-sm"
          title="Language of the document's headings and labels (your data is exported as written)"
          aria-label="Document language"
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
          aria-label="File format"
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
          {isExporting ? 'Exporting…' : 'Export'}
        </button>
      </div>

      {status && <p className="mt-3 text-sm text-slate-600">{status}</p>}

      <p className="mt-6 text-xs text-slate-400">
        For a visual export of a board's spatial layout, use "Export as PDF" from the Board tab's toolbar instead —
        this dialog only covers written report content.
      </p>

      <div className="mt-8 rounded border border-slate-200 p-4">
        <h3 className="text-sm font-semibold text-slate-700">Spreadsheet</h3>
        <p className="mt-1 text-xs text-slate-500">
          Every coded passage as an Excel table (.xlsx, opens in LibreOffice too): one row per passage, with its
          document, case attributes, codes, clusters and notes — for an appendix, or to sort and filter your own way.
          To export only some passages, filter them in Analysis → Retrieval and export from there.
        </p>
        <button
          className="mt-3 rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
          disabled={isTabulating || data.codings.length === 0}
          onClick={() => {
            setIsTabulating(true)
            const results = queryPassages(data, EMPTY_PASSAGE_QUERY)
            const sheets = [
              buildPassageSheet(data, results),
              buildQuerySheet(data, EMPTY_PASSAGE_QUERY, results.length, new Date().toLocaleString())
            ]
            void window.api.export
              .spreadsheet(sheets, `${data.name} — coded passages`)
              .then((path) => setSpreadsheetStatus(path ? `Exported ${results.length} passages to ${path}` : null))
              .catch((e: Error) => setSpreadsheetStatus(`Could not export: ${e.message}`))
              .finally(() => setIsTabulating(false))
          }}
        >
          {isTabulating ? 'Exporting…' : 'Export coded passages (.xlsx)'}
        </button>
        {spreadsheetStatus && <p className="mt-2 text-xs text-slate-600">{spreadsheetStatus}</p>}
      </div>

      <div className="mt-4 rounded border border-slate-200 p-4">
        <h3 className="text-sm font-semibold text-slate-700">Exchange with other tools</h3>
        <p className="mt-1 text-xs text-slate-500">
          REFI-QDA (.qdpx) is the standard project format NVivo, MAXQDA, ATLAS.ti, QualCoder and data
          repositories accept. It carries your documents, codes, coded passages, notes, case attributes and
          clusters (as categories, with their nesting). Boards and their layout, cluster links, quotes filed
          directly under a cluster, and note tags have no equivalent in the standard and stay in the Cadenza
          project.
        </p>
        <button
          className="mt-3 rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
          disabled={isExchanging}
          onClick={() => {
            setIsExchanging(true)
            void exportQdpx()
              .then((path) => setExchangeStatus(path ? `Exported to ${path}` : null))
              .finally(() => setIsExchanging(false))
          }}
        >
          {isExchanging ? 'Exporting…' : 'Export as REFI-QDA project (.qdpx)'}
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
