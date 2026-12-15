import { useMemo, useState } from 'react'
import { useProjectStore } from '../store/projectStore'
import { dateLocale, plural, useLanguage, useT } from '../lib/i18n'
import { journalEntries, reflexiveTypeId } from '../lib/journal'
import { NoteCard } from './NotesPanel'

// The reflexive journal (every method): reflexive notes and notes on the
// whole project, in the order they were written, grouped by month — the
// trace of how the analysis was led, for the methods chapter.
function JournalView(): JSX.Element {
  const t = useT()
  const language = useLanguage()
  const data = useProjectStore((s) => s.data)
  const addNote = useProjectStore((s) => s.addNote)
  const addNoteCategory = useProjectStore((s) => s.addNoteCategory)
  const [draft, setDraft] = useState('')

  const entries = useMemo(() => (data ? journalEntries(data) : []), [data])
  const months = useMemo(() => {
    const groups: Array<{ label: string; notes: typeof entries }> = []
    const format = new Intl.DateTimeFormat(dateLocale(language), { month: 'long', year: 'numeric' })
    for (const note of entries) {
      const label = format.format(new Date(note.createdAt))
      const last = groups[groups.length - 1]
      if (last && last.label === label) last.notes.push(note)
      else groups.push({ label, notes: [note] })
    }
    return groups
  }, [entries, language])

  if (!data) return <div />

  function handleAdd(): void {
    const text = draft.trim()
    if (!text || !data) return
    let typeId = reflexiveTypeId(data)
    if (!typeId) {
      addNoteCategory('Note réflexive', '#0ea5e9')
      typeId = reflexiveTypeId(useProjectStore.getState().data!)
    }
    addNote({ kind: 'project' }, null, text, [], typeId)
    setDraft('')
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl p-6">
        <h2 className="text-lg font-semibold text-slate-900">{t('Reflexive journal', 'Journal réflexif')}</h2>
        <p className="mt-1 text-sm text-slate-500">
          {t(
            'Your reflexive notes and the notes written on the whole project, in the order you wrote them: your position, doubts and decisions — the trace of how the analysis was led.',
            "Vos notes réflexives et les notes écrites sur l'ensemble du projet, dans l'ordre où vous les avez écrites : votre position, vos doutes, vos décisions — la trace de la conduite de l'analyse."
          )}
        </p>
        <div className="mt-4 rounded border border-slate-200 bg-white p-3">
          <textarea
            className="h-20 w-full resize-y rounded border border-slate-300 p-2 text-sm"
            placeholder={t('A new journal entry…', 'Une nouvelle entrée du journal…')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleAdd()
            }}
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {plural(language, entries.length, t('entry', 'entrée'), t('entries', 'entrées'))}
            </span>
            <button
              className="rounded bg-slate-900 px-3 py-1 text-sm text-white disabled:opacity-40"
              disabled={!draft.trim()}
              onClick={handleAdd}
            >
              {t('Add to the journal', 'Ajouter au journal')}
            </button>
          </div>
        </div>
        {entries.length === 0 && (
          <p className="mt-6 text-center text-sm text-slate-400">
            {t(
              'Nothing yet. Any note of the reflexive type, wherever it is written, also lands here.',
              "Rien pour l'instant. Toute note de type réflexif, où qu'elle soit écrite, arrive aussi ici."
            )}
          </p>
        )}
        {months.map((month) => (
          <section key={month.label} className="mt-6">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{month.label}</h3>
            {month.notes.map((note) => (
              <NoteCard key={note.id} note={note} />
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

export default JournalView
