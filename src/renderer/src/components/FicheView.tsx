import { useMemo, useState } from 'react'
import type { ReportExportFormat } from '@shared/api'
import { getCases } from '@shared/comparison'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { plural, useLanguage, useT } from '../lib/i18n'
import { buildFiche, buildFicheReport, ficheTypeId, withKeyPhrase, withRecurrent } from '../lib/fiche'
import { NoteCard } from './NotesPanel'

// The fiches of one interview (Kaufmann's: a passage, the commentary below
// it), gathered by interview: what is written on the case as a whole, then
// each commented passage in the order of the text — read and written in one
// place, and exported to Word.
function FicheView(): JSX.Element {
  const t = useT()
  const language = useLanguage()
  const data = useProjectStore((s) => s.data)
  const addNote = useProjectStore((s) => s.addNote)
  const updateNote = useProjectStore((s) => s.updateNote)
  const addNoteCategory = useProjectStore((s) => s.addNoteCategory)
  const selectedDocumentId = useWorkspaceUiStore((s) => s.selectedDocumentId)
  const goToPassage = useWorkspaceUiStore((s) => s.goToPassage)

  const cases = useMemo(() => (data ? getCases(data) : []), [data])
  const [chosenId, setChosenId] = useState<string | null>(null)
  const documentId =
    [chosenId, selectedDocumentId, cases[0]?.documentId].find((id) => id && cases.some((c) => c.documentId === id)) ?? null
  const hasFicheType = data ? ficheTypeId(data) !== null : false
  const [onlyFicheChoice, setOnlyFiche] = useState(true)
  const onlyFicheType = hasFicheType && onlyFicheChoice
  const [draft, setDraft] = useState('')
  // The field for a new synthesis, folded once the case has one.
  const [writing, setWriting] = useState(false)
  const [format, setFormat] = useState<ReportExportFormat>('docx')
  const [status, setStatus] = useState<string | null>(null)

  const fiche = useMemo(
    () => (data && documentId ? buildFiche(data, documentId, { onlyFicheType }) : null),
    [data, documentId, onlyFicheType]
  )

  if (!data) return <div />
  if (!fiche) {
    return (
      <p className="p-6 text-center text-sm text-slate-400">
        {t('Import an interview to start its sheet.', 'Importez un entretien pour commencer sa fiche.')}
      </p>
    )
  }

  function ensureFicheType(): string | null {
    const existing = ficheTypeId(useProjectStore.getState().data!)
    if (existing) return existing
    addNoteCategory('Fiche', '#d97706')
    return ficheTypeId(useProjectStore.getState().data!)
  }

  function handleAddSynthesis(): void {
    const text = draft.trim()
    if (!text || !fiche) return
    addNote({ kind: 'document', documentId: fiche.documentId }, null, text, [], ensureFicheType())
    setDraft('')
    setWriting(false)
  }

  async function handleExport(which: 'one' | 'all'): Promise<void> {
    if (!data || !fiche) return
    setStatus(null)
    try {
      const report = buildFicheReport(data, which === 'one' ? [fiche.documentId] : 'all', { onlyFicheType, language })
      const name = which === 'one' ? `${t('Sheets', 'Fiches')} — ${fiche.title}` : `${data.name} — ${t('Sheets', 'Fiches')}`
      const savedPath = await window.api.export.report(report, format, name)
      setStatus(savedPath ? t(`Exported to ${savedPath}`, `Exporté vers ${savedPath}`) : null)
    } catch (e) {
      setStatus(t(`Export failed: ${(e as Error).message}`, `Échec de l'export : ${(e as Error).message}`))
    }
  }

  const attributes = Object.entries(fiche.attributes).filter(([, v]) => v.trim())

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold text-slate-900">{t('Sheets of the interview', 'Fiches de l’entretien')}</h2>
          <select
            className="max-w-xs rounded border border-slate-300 px-2 py-1 text-sm"
            value={fiche.documentId}
            onChange={(e) => setChosenId(e.target.value)}
            aria-label={t('Interview', 'Entretien')}
          >
            {cases.map((c) => (
              <option key={c.documentId} value={c.documentId}>
                {c.documentTitle}
              </option>
            ))}
          </select>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          {t(
            'One interview read in its own logic. Each sheet is a passage with your commentary below it, as in Kaufmann; here they are gathered by interview, in the order of the text, after what you write on the case as a whole. Comment a passage from the reader (select it, then Code… › Add a note).',
            "Un entretien lu dans sa logique propre. Chaque fiche est un passage avec votre commentaire dessous, comme chez Kaufmann ; elles sont ici rassemblées par entretien, dans l'ordre du texte, après ce que vous écrivez sur le cas. Commentez un passage depuis le lecteur (sélectionnez-le, puis Coder… › Ajouter une note)."
          )}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {hasFicheType && (
            <label className="flex items-center gap-1.5 text-slate-600">
              <input type="checkbox" checked={onlyFicheChoice} onChange={(e) => setOnlyFiche(e.target.checked)} />
              {t('Sheets and marked phrases only', 'Fiches et phrases marquées seulement')}
            </label>
          )}
          <span className="ml-auto flex items-center gap-1.5">
            <select
              className="rounded border border-slate-300 px-1.5 py-1 text-xs"
              value={format}
              onChange={(e) => setFormat(e.target.value as ReportExportFormat)}
              aria-label={t('Format', 'Format')}
            >
              <option value="docx">Word</option>
              <option value="html">HTML</option>
              <option value="pdf">PDF</option>
            </select>
            <button className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100" onClick={() => void handleExport('one')}>
              {t('Export this interview', 'Exporter cet entretien')}
            </button>
            <button className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100" onClick={() => void handleExport('all')}>
              {t('Export every interview', 'Exporter tous les entretiens')}
            </button>
          </span>
        </div>
        {status && <p className="mt-2 text-xs text-slate-500">{status}</p>}

        {attributes.length > 0 && (
          <p className="mt-4 text-xs text-slate-500">{attributes.map(([k, v]) => `${k} : ${v}`).join(' · ')}</p>
        )}

        <section className="mt-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{t('The case', 'Le cas')}</h3>
          {fiche.synthesis.map((note) => (
            <NoteCard key={note.id} note={note} hideAttachment />
          ))}
          {fiche.synthesis.length > 0 && !writing ? (
            <button className="text-xs text-slate-500 hover:text-slate-800" onClick={() => setWriting(true)}>
              + {t('Add to the case', 'Ajouter au cas')}
            </button>
          ) : (
          <div className="rounded border border-slate-200 bg-white p-3">
            <textarea
              autoFocus={writing}
              className="h-20 w-full resize-y rounded border border-slate-300 p-2 text-sm"
              placeholder={t(
                'What organizes this interview, the hypotheses it raises, what to set it against…',
                "Ce qui organise cet entretien, les hypothèses qu'il fait naître, à quoi le confronter…"
              )}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleAddSynthesis()
              }}
            />
            <div className="mt-2 flex justify-end">
              <button
                className="rounded bg-slate-900 px-3 py-1 text-sm text-white disabled:opacity-40"
                disabled={!draft.trim()}
                onClick={handleAddSynthesis}
              >
                {t('Add to the sheet', 'Ajouter à la fiche')}
              </button>
            </div>
          </div>
          )}
        </section>

        <section className="mt-6">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            {t('Commented passages', 'Extraits commentés')} ·{' '}
            {plural(language, fiche.entries.length, t('passage', 'extrait'), t('passages', 'extraits'))}
          </h3>
          {fiche.entries.length === 0 && (
            <p className="text-sm text-slate-400">
              {t(
                'No passage commented yet. In the reader, select a passage, then Code… › Add a note, of the Sheet type.',
                'Aucun extrait commenté pour l’instant. Dans le lecteur, sélectionnez un passage, puis Coder… › Ajouter une note, de type Fiche.'
              )}
            </p>
          )}
          {fiche.entries.map((entry) => (
            <div key={entry.note.id} className="mb-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  className="font-mono font-medium text-slate-600 underline-offset-2 hover:underline"
                  title={t('Show in the interview', "Voir dans l'entretien")}
                  onClick={() =>
                    goToPassage({
                      documentId: entry.segment.documentId,
                      start: entry.segment.start,
                      end: entry.segment.end,
                      text: entry.segment.text
                    })
                  }
                >
                  {entry.location}
                </button>
                <button
                  className={`rounded-full border px-2 py-0.5 ${
                    entry.keyPhrase ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-200 text-slate-400 hover:text-slate-600'
                  }`}
                  title={t(
                    'A striking phrase — vivid, telling, one to keep for the writing (tag “phrase-clé”)',
                    'Une phrase marquante — imagée, parlante, à garder pour la rédaction (étiquette « phrase-clé »)'
                  )}
                  onClick={() => updateNote(entry.note.id, { tags: withKeyPhrase(entry.note.tags, !entry.keyPhrase) })}
                >
                  {entry.keyPhrase ? '★ ' : '☆ '}
                  {t('Striking', 'Marquante')}
                </button>
                <button
                  className={`rounded-full border px-2 py-0.5 ${
                    entry.recurrent ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-400 hover:text-slate-600'
                  }`}
                  title={t(
                    'A recurrent phrase: said again from interview to interview, with the same words (Kaufmann). Analysis › Search finds those words in every interview. Tag “phrase récurrente”.',
                    'Une phrase récurrente : elle revient d’un entretien à l’autre, avec les mêmes mots (Kaufmann). Analyse › Rechercher retrouve ces mots dans tous les entretiens. Étiquette « phrase récurrente ».'
                  )}
                  onClick={() => updateNote(entry.note.id, { tags: withRecurrent(entry.note.tags, !entry.recurrent) })}
                >
                  ↻ {t('Recurrent', 'Récurrente')}
                </button>
                {entry.codeNames.map((name) => (
                  <span key={name} className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                    {name}
                  </span>
                ))}
                {entry.clusters.map((c) => (
                  <span key={c.id} className="rounded px-1.5 py-0.5 text-white" style={{ backgroundColor: c.color }}>
                    {c.name}
                  </span>
                ))}
              </div>
              <NoteCard note={entry.note} hideAttachment />
            </div>
          ))}
        </section>

        {fiche.hypotheses.length > 0 && (
          <section className="mt-6">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              {t('Hypotheses (clusters) this case feeds', 'Hypothèses (clusters) que ce cas nourrit')}
            </h3>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {fiche.hypotheses.map(({ cluster, count }) => (
                <span key={cluster.id} className="rounded px-2 py-0.5 text-white" style={{ backgroundColor: cluster.color }}>
                  {cluster.name} · {count}
                </span>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-400">
              {t(
                'File a note in a cluster (Notes tab or board) to tie it to a hypothesis; Compare cases then sets the hypothesis against every interview.',
                "Rangez une note dans un cluster (onglet Notes ou tableau) pour la rattacher à une hypothèse ; Comparer les cas confronte ensuite l'hypothèse à tous les entretiens."
              )}
            </p>
          </section>
        )}
      </div>
    </div>
  )
}

export default FicheView
