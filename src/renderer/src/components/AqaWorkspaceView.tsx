import { useEffect, useMemo, useState } from 'react'
import type { DragEvent } from 'react'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { locateInProject } from '@shared/citation'
import type { NoteRecord } from '@shared/types'
import { buildAqaCanevas, foldQuestion, matchingQuestion, noteDocumentId, type CanevasQuestion } from '../lib/aqaCanevas'
import { shortCaseNames } from '../lib/reportBuilders'
import RenameDialog from './RenameDialog'
import { MergeQuestionDialog, SplitQuestionDialog } from './AqaQuestionDialogs'
import { dateLocale, plural, useLanguage, useT } from '../lib/i18n'

// Analysis → AQA: questions — Paillé & Mucchielli's analysis through analytic
// questioning, where one puts questions to the corpus rather than labels
// on it, and lets the questions change as the answers come. On the left,
// the canevas investigatif: every question, nested, with how much of the
// corpus its answers cover; below it, the answers not filed under any
// question yet, to drag onto one. In the middle, the chosen question's
// answers, interview by interview, with their passages. On the right, the
// synthetic answer to write, which opens the question's section in the
// results draft, and how the question was worded before.

const NOTE_MIME = 'application/x-cadenza-answer'

const SOURCE_MIME = 'application/x-cadenza-answer-source'
const QUESTION_PALETTE = ['#7c3aed', '#0891b2', '#db2777', '#ca8a04', '#16a34a', '#2563eb', '#ea580c', '#4f46e5']

function AqaWorkspaceView(): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const createCategory = useProjectStore((s) => s.createCategory)
  const addNoteToCategory = useProjectStore((s) => s.addNoteToCategoryAndReflowBoard)
  const removeNoteFromCategory = useProjectStore((s) => s.removeNoteFromCategoryAndReflowBoard)
  const withBatch = useProjectStore((s) => s.withBatch)
  const mergeQuestions = useProjectStore((s) => s.mergeQuestions)
  const splitQuestion = useProjectStore((s) => s.splitQuestion)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [newQuestion, setNewQuestion] = useState('')
  const t = useT()

  const canevas = useMemo(() => (data ? buildAqaCanevas(data) : null), [data])
  const shortName = useMemo(() => (data ? shortCaseNames(data.documents) : new Map<string, string>()), [data])

  // Keep a question chosen: the first one, or the one just created.
  useEffect(() => {
    if (!canevas) return
    if (!selectedId || !canevas.questions.some((q) => q.cluster.id === selectedId)) {
      setSelectedId(canevas.questions[0]?.cluster.id ?? null)
    }
  }, [canevas, selectedId])

  if (!data || !canevas) return null
  const selected = canevas.questions.find((q) => q.cluster.id === selectedId) ?? null

  function nextColor(): string {
    return QUESTION_PALETTE[canevas!.questions.length % QUESTION_PALETTE.length]
  }
  function addQuestion(parentId: string | null): void {
    const name = newQuestion.trim()
    if (!name) return
    const id = createCategory(name, 'question', nextColor(), parentId)
    if (id) setSelectedId(id)
    setNewQuestion('')
  }
  function fileAnswer(noteId: string, targetId: string, sourceId: string): void {
    if (sourceId === targetId) return
    withBatch(() => {
      if (sourceId) removeNoteFromCategory(sourceId, noteId)
      addNoteToCategory(targetId, noteId)
    })
  }
  function makeQuestionOf(note: NoteRecord): void {
    const name = note.question?.trim()
    if (!name) return
    withBatch(() => {
      const id = createCategory(name, 'question', nextColor())
      if (id) {
        addNoteToCategory(id, note.id)
        setSelectedId(id)
      }
    })
  }

  return (
    <div className="flex h-full overflow-hidden">
      {/* The canevas, and the answers still to file. */}
      <div className="flex w-80 flex-shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-3">
          <p className="mb-2 text-xs text-slate-500">
            {t(
              'The canevas: the questions you put to the corpus (Paillé & Mucchielli). Reformulate them as the answers come; their earlier wordings are kept.',
              'Le canevas : les questions que vous posez au corpus (Paillé & Mucchielli). Reformulez-les à mesure que viennent les réponses ; leurs formulations antérieures sont conservées.'
            )}
          </p>
          <textarea
            className="w-full resize-none rounded border border-slate-300 px-2 py-1 text-sm"
            rows={2}
            placeholder={t('A new question…', 'Une nouvelle question…')}
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value.replace(/[\r\n]+/g, ' '))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addQuestion(null)
              }
            }}
          />
          <div className="mt-1 flex gap-2">
            <button
              className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
              disabled={!newQuestion.trim()}
              onClick={() => addQuestion(null)}
            >
              {t('Add question', 'Ajouter la question')}
            </button>
            {selected && (
              <button
                className="rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100 disabled:opacity-40"
                disabled={!newQuestion.trim()}
                title={t(`Add it under “${selected.cluster.name}”`, `L'ajouter sous « ${selected.cluster.name} »`)}
                onClick={() => addQuestion(selected.cluster.id)}
              >
                {t('as a sub-question', 'comme sous-question')}
              </button>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {canevas.questions.length === 0 && (
            <p className="p-2 text-xs text-slate-400">
              {t(
                'No question yet. Write the first questions you want to put to your interviews above.',
                'Pas encore de question. Écrivez ci-dessus les premières questions que vous voulez poser à vos entretiens.'
              )}
            </p>
          )}
          {canevas.questions.map((q) => (
            <QuestionRow
              key={q.cluster.id}
              question={q}
              caseCount={canevas.caseCount}
              selected={q.cluster.id === selectedId}
              onSelect={() => setSelectedId(q.cluster.id)}
              onDropAnswer={(noteId, sourceId) => fileAnswer(noteId, q.cluster.id, sourceId)}
            />
          ))}

          <div className="mt-4 border-t border-slate-200 pt-3">
            <p className="px-1 text-xs font-semibold text-slate-600">
              {t('Answers to file', 'Réponses à ranger')} ({canevas.unfiled.length})
            </p>
            <p className="mb-2 px-1 text-[11px] text-slate-400">
              {t(
                'Notes with a question, under no question of the canevas yet: drag one onto its question.',
                'Notes portant une question, encore rangées sous aucune question du canevas : glissez-en une sur sa question.'
              )}
            </p>
            {canevas.unfiled.length === 0 && <p className="px-1 text-[11px] text-slate-400">{t('None — all filed.', 'Aucune — tout est rangé.')}</p>}
            <div className="space-y-1.5">
              {canevas.unfiled.map((note) => (
                <AnswerCard
                  key={note.id}
                  note={note}
                  sourceId=""
                  caseName={(() => {
                    const id = noteDocumentId(data, note)
                    return id ? shortName.get(id) ?? '' : ''
                  })()}
                  compact
                  fileUnder={(() => {
                    const match = matchingQuestion(data, note.question)
                    return match ? { name: match.name, file: () => fileAnswer(note.id, match.id, '') } : undefined
                  })()}
                  onMakeQuestion={() => makeQuestionOf(note)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* The chosen question's answers. */}
      <div className="min-w-0 flex-1 overflow-y-auto bg-slate-50 p-4">
        {selected ? (
          <QuestionAnswers
            question={selected}
            caseCount={canevas.caseCount}
            shortName={shortName}
            onRemove={(noteId) => removeNoteFromCategory(selected.cluster.id, noteId)}
            questions={canevas.questions}
            onMerge={(intoId) => {
              mergeQuestions(selected.cluster.id, intoId)
              setSelectedId(intoId)
            }}
            onSplit={(name, noteIds) => splitQuestion(selected.cluster.id, name, noteIds, nextColor())}
          />
        ) : (
          <p className="text-center text-sm text-slate-400">{t('Choose or write a question on the left.', 'Choisissez ou écrivez une question à gauche.')}</p>
        )}
      </div>

      {/* Its synthetic answer, and how it was worded before. */}
      {selected && <SynthesisPanel key={selected.cluster.id} question={selected} />}
    </div>
  )
}

function QuestionRow({
  question,
  caseCount,
  selected,
  onSelect,
  onDropAnswer
}: {
  question: CanevasQuestion
  caseCount: number
  selected: boolean
  onSelect: () => void
  onDropAnswer: (noteId: string, sourceId: string) => void
}): JSX.Element {
  const [isOver, setIsOver] = useState(false)
  const t = useT()
  const language = useLanguage()
  const covered = question.documentIds.length
  return (
    <button
      className={`mb-1 block w-full rounded border px-2 py-1.5 text-left text-sm ${
        isOver
          ? 'border-blue-400 bg-blue-50 ring-1 ring-blue-300'
          : selected
            ? 'border-slate-400 bg-slate-100'
            : 'border-transparent hover:bg-slate-50'
      }`}
      style={{ marginLeft: question.depth * 14, width: `calc(100% - ${question.depth * 14}px)` }}
      onClick={onSelect}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(NOTE_MIME)) return
        e.preventDefault()
        setIsOver(true)
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => {
        setIsOver(false)
        const noteId = e.dataTransfer.getData(NOTE_MIME)
        if (noteId) onDropAnswer(noteId, e.dataTransfer.getData(SOURCE_MIME))
      }}
    >
      <span className="flex items-start gap-1.5">
        <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: question.cluster.color }} />
        <span className="min-w-0 flex-1">
          <span className="block text-slate-800">{question.cluster.name}</span>
          <span
            className={`block text-[11px] ${question.answers.length === 0 ? 'text-amber-700' : 'text-slate-400'}`}
            title={t(
              'Answers filed here, and the interviews they (or passages filed here) come from',
              "Réponses rangées ici, et les entretiens d'où elles (ou les passages rangés ici) proviennent"
            )}
          >
            {language === 'fr'
              ? `${plural(language, question.answers.length, 'réponse', 'réponses')} · ${covered}/${caseCount} ${caseCount <= 1 ? 'entretien' : 'entretiens'}`
              : `${question.answers.length} answer${question.answers.length === 1 ? '' : 's'} · ${covered}/${caseCount} interview${caseCount === 1 ? '' : 's'}`}
            {question.cluster.synthesis?.trim() ? t(' · synthesis written', ' · synthèse rédigée') : ''}
          </span>
        </span>
      </span>
    </button>
  )
}

/** An answer note, draggable onto a question of the canevas. */
function AnswerCard({
  note,
  sourceId,
  caseName,
  compact,
  location,
  onRemove,
  onMakeQuestion,
  underQuestion,
  fileUnder
}: {
  note: NoteRecord
  sourceId: string
  caseName: string
  compact?: boolean
  location?: string
  onRemove?: () => void
  onMakeQuestion?: () => void
  /** The question it is shown under: its own question isn't repeated if it is the same. */
  underQuestion?: string
  /** A question of the canevas worded like the note's own, to file it under in one click. */
  fileUnder?: { name: string; file: () => void }
}): JSX.Element {
  const data = useProjectStore((s) => s.data)
  const goToPassage = useWorkspaceUiStore((s) => s.goToPassage)
  const setInspectedNoteId = useWorkspaceUiStore((s) => s.setInspectedNoteId)
  const t = useT()
  const segment =
    note.attachedTo.kind === 'segment'
      ? data?.segments.find((s) => s.id === (note.attachedTo as { segmentId: string }).segmentId)
      : undefined
  return (
    <div
      className="rounded border border-slate-200 bg-white p-2 text-xs shadow-sm"
      draggable
      onDragStart={(e: DragEvent) => {
        e.dataTransfer.setData(NOTE_MIME, note.id)
        e.dataTransfer.setData(SOURCE_MIME, sourceId)
        e.dataTransfer.effectAllowed = 'move'
      }}
      title={t('Drag onto a question of the canevas', 'Glissez sur une question du canevas')}
    >
      {(compact || caseName) && (
        <p className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
          {caseName}
          {location ? ` · ${location}` : ''}
        </p>
      )}
      {note.question?.trim() && foldQuestion(note.question) !== foldQuestion(underQuestion ?? '') && (
        <p className="font-medium text-slate-600">{note.question}</p>
      )}
      <p className={`whitespace-pre-wrap text-slate-800 ${compact ? 'line-clamp-3' : ''}`}>{note.answer}</p>
      {segment && !compact && <p className="mt-1 italic text-slate-500">&ldquo;{segment.text}&rdquo;</p>}
      <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-400">
        {segment && (
          <button
            className="hover:text-slate-700 hover:underline"
            onClick={() => goToPassage({ documentId: segment.documentId, start: segment.start, end: segment.end, text: segment.text })}
          >
            {t('Go to passage →', 'Aller au passage →')}
          </button>
        )}
        <button className="hover:text-slate-700 hover:underline" onClick={() => setInspectedNoteId(note.id)}>
          {t('Open', 'Ouvrir')}
        </button>
        {fileUnder && (
          <button className="font-medium text-slate-600 hover:underline" onClick={fileUnder.file} title={t(`File it under “${fileUnder.name}”`, `La ranger sous « ${fileUnder.name} »`)}>
            {t('File under its question', 'Ranger sous sa question')}
          </button>
        )}
        {onMakeQuestion && !fileUnder && (
          <button className="hover:text-slate-700 hover:underline" onClick={onMakeQuestion} title={t('Add its question to the canevas, this note as its first answer', 'Ajouter sa question au canevas, avec cette note comme première réponse')}>
            {t('Make it a question', 'En faire une question')}
          </button>
        )}
        {onRemove && (
          <button className="ml-auto hover:text-red-600" onClick={onRemove} title={t('Take this answer off the question (the note stays)', 'Retirer cette réponse de la question (la note reste)')}>
            {t('Take off', 'Retirer')}
          </button>
        )}
      </div>
    </div>
  )
}

function QuestionAnswers({
  question,
  caseCount,
  shortName,
  onRemove,
  questions,
  onMerge,
  onSplit
}: {
  question: CanevasQuestion
  caseCount: number
  shortName: Map<string, string>
  onRemove: (noteId: string) => void
  questions: CanevasQuestion[]
  onMerge: (intoId: string) => void
  onSplit: (name: string, noteIds: string[]) => void
}): JSX.Element | null {
  const data = useProjectStore((s) => s.data)
  const renameCategory = useProjectStore((s) => s.renameCategory)
  const [isRenaming, setIsRenaming] = useState(false)
  const [dialog, setDialog] = useState<'merge' | 'split' | null>(null)
  const t = useT()
  const language = useLanguage()
  if (!data) return null

  const caseOrder = new Map(data.documents.map((d) => [d.id, d.importedAt]))
  const locationOf = (note: NoteRecord): string | undefined => {
    if (note.attachedTo.kind !== 'segment') return undefined
    const segmentId = note.attachedTo.segmentId
    const segment = data.segments.find((s) => s.id === segmentId)
    return segment ? locateInProject(data, segment.documentId, segment.start, segment.end) : undefined
  }
  const groups = new Map<string, NoteRecord[]>()
  for (const note of question.answers) {
    const key = noteDocumentId(data, note) ?? ''
    groups.set(key, [...(groups.get(key) ?? []), note])
  }
  const ordered = [...groups.entries()].sort(([a], [b]) =>
    a === '' ? 1 : b === '' ? -1 : (caseOrder.get(a) ?? '').localeCompare(caseOrder.get(b) ?? '')
  )
  const silent = data.documents.filter((d) => !question.documentIds.includes(d.id)).map((d) => shortName.get(d.id) ?? d.title)

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-1 flex items-start gap-2">
        <h2 className="flex-1 text-lg font-semibold text-slate-800">{question.cluster.name}</h2>
        <button
          className="flex-shrink-0 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-100"
          title={t(
            "Change the wording; the current one is kept in the question's history",
            "Changer la formulation ; l'actuelle est conservée dans l'historique de la question"
          )}
          onClick={() => setIsRenaming(true)}
        >
          {t('Reformulate', 'Reformuler')}
        </button>
        <button
          className="flex-shrink-0 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-100"
          title={t('Some answers answer another question: move them into a new one', "Certaines réponses répondent à une autre question : les déplacer dans une nouvelle")}
          onClick={() => setDialog('split')}
        >
          {t('Split…', 'Scinder…')}
        </button>
        <button
          className="flex-shrink-0 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-100"
          title={t('This question and another turn out to be one: gather them', "Cette question et une autre n'en font qu'une : les réunir")}
          onClick={() => setDialog('merge')}
        >
          {t('Merge…', 'Fusionner…')}
        </button>
      </div>
      {dialog === 'merge' && (
        <MergeQuestionDialog question={question} questions={questions} onMerge={onMerge} onClose={() => setDialog(null)} />
      )}
      {dialog === 'split' && (
        <SplitQuestionDialog
          question={question}
          caseNameOf={(note) => {
            const id = noteDocumentId(data, note)
            return id ? shortName.get(id) ?? '' : ''
          }}
          onSplit={onSplit}
          onClose={() => setDialog(null)}
        />
      )}
      {isRenaming && (
        <RenameDialog
          title={t('Reformulate the question', 'Reformuler la question')}
          initialName={question.cluster.name}
          onSave={(name) => renameCategory(question.cluster.id, name)}
          onClose={() => setIsRenaming(false)}
        />
      )}
      {question.cluster.definition.trim() && (
        <p className="mb-2 text-sm italic text-slate-500">{question.cluster.definition}</p>
      )}
      <p className="mb-4 text-xs text-slate-500">
        {language === 'fr'
          ? `${plural(language, question.answers.length, 'réponse', 'réponses')}, dans ${question.documentIds.length} ${caseCount <= 1 ? 'entretien' : 'entretiens'} sur ${caseCount}`
          : `${question.answers.length} answer${question.answers.length === 1 ? '' : 's'}, in ${question.documentIds.length} of ${caseCount} interview${caseCount === 1 ? '' : 's'}`}
        {silent.length > 0 &&
          question.documentIds.length > 0 &&
          t(` — not yet asked of: ${silent.join(', ')}`, ` — pas encore posée à : ${silent.join(', ')}`)}
      </p>
      {question.answers.length === 0 && (
        <p className="rounded border border-dashed border-slate-300 p-4 text-center text-sm text-slate-400">
          {t(
            'No answer yet. In the Workspace, highlight a passage and write a note with this question and your answer — or drag one of the answers to file (on the left) onto this question.',
            "Pas encore de réponse. Dans l'Espace de travail, surlignez un passage et écrivez une note avec cette question et votre réponse — ou glissez sur cette question l'une des réponses à ranger (à gauche)."
          )}
        </p>
      )}
      <div className="space-y-4">
        {ordered.map(([documentId, notes]) => (
          <div key={documentId || 'none'}>
            <p className="mb-1.5 text-xs font-semibold text-slate-600">
              {documentId ? shortName.get(documentId) ?? '' : t('On the project or a cluster', 'Sur le projet ou un cluster')}
            </p>
            <div className="space-y-1.5">
              {notes.map((note) => (
                <AnswerCard
                  key={note.id}
                  note={note}
                  sourceId={question.cluster.id}
                  caseName=""
                  location={locationOf(note)}
                  underQuestion={question.cluster.name}
                  onRemove={() => onRemove(note.id)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function SynthesisPanel({ question }: { question: CanevasQuestion }): JSX.Element {
  const setCategorySynthesis = useProjectStore((s) => s.setCategorySynthesis)
  const [draft, setDraft] = useState(question.cluster.synthesis ?? '')
  const former = question.cluster.formerNames ?? []
  const t = useT()
  const language = useLanguage()
  function save(): void {
    if (draft.trim() !== (question.cluster.synthesis ?? '').trim()) setCategorySynthesis(question.cluster.id, draft.trim())
  }
  return (
    <div className="flex w-80 flex-shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-3">
      <p className="text-xs font-semibold text-slate-700">{t('Synthetic answer', 'Réponse synthétique')}</p>
      <p className="mb-1.5 text-[11px] text-slate-400">
        {t(
          "What the answers, taken together, say to this question. It opens the question's section in Export → Results draft → By question.",
          'Ce que les réponses, prises ensemble, disent de cette question. Elle ouvre la section de la question dans Export → Brouillon de résultats → Par question.'
        )}
      </p>
      <textarea
        className="min-h-[12rem] w-full flex-shrink-0 rounded border border-slate-300 px-2 py-1.5 text-sm leading-relaxed"
        placeholder={t(
          'In your own words, the answer this question gets from the corpus…',
          'Avec vos propres mots, la réponse que cette question reçoit du corpus…'
        )}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
      />
      <p className="mt-4 text-xs font-semibold text-slate-700">{t('How the question changed', 'Évolution de la question')}</p>
      {former.length === 0 ? (
        <p className="text-[11px] text-slate-400">
          {t(
            `Worded this way since ${new Date(question.cluster.createdAt).toLocaleDateString(dateLocale(language))}. Use Reformulate to change it: the earlier wordings are kept here, for your method section.`,
            `Formulée ainsi depuis le ${new Date(question.cluster.createdAt).toLocaleDateString(dateLocale(language))}. Utilisez Reformuler pour la changer : les formulations antérieures sont conservées ici, pour votre partie méthode.`
          )}
        </p>
      ) : (
        <ol className="mt-1 space-y-1.5 text-xs">
          {former.map((f, i) => (
            <li key={i} className="text-slate-500">
              {f.kind === 'split' && <span className="block text-[10px] text-slate-400">{t('Split from', 'Issue de')}</span>}
              <span className={f.kind === 'split' ? 'italic' : 'line-through decoration-slate-300'}>{f.name}</span>
              <span className="block text-[10px] text-slate-400">
                {f.kind === 'merged'
                  ? t('merged in on', 'fusionnée ici le')
                  : f.kind === 'split'
                    ? t('split on', 'scindée le')
                    : t('until', "jusqu'au")}{' '}
                {new Date(f.until).toLocaleDateString(dateLocale(language))}
              </span>
            </li>
          ))}
          <li className="font-medium text-slate-800">{question.cluster.name}</li>
        </ol>
      )}
    </div>
  )
}

export default AqaWorkspaceView
