import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import LlmBadge from './LlmBadge'
import { useFeatures } from '../lib/methods'
import { createPortal } from 'react-dom'
import { useProjectStore } from '../store/projectStore'
import { useWorkspaceUiStore } from '../store/workspaceUiStore'
import { filterCodes, hasExactName, quoteForClipboard } from '../lib/passageMenu'
import { isStatementCategory, statementCategory } from '@shared/ipaStatements'
import { useLanguage, useT } from '../lib/i18n'

const PALETTE = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899']
const MENU_WIDTH = 320

export interface MenuPassage {
  documentId: string
  start: number
  end: number
  text: string
}

/** The reader's menu for one passage — opened by double-clicking a coded
 * passage (or its name in the margin), or with the "Code…" button after
 * selecting text — so that coding, uncoding and annotating happen where
 * one is reading, not in a side panel. */
function PassageMenu({
  passage,
  codingIds,
  x,
  y,
  onClose,
  onAdjust
}: {
  passage: MenuPassage
  /** Codings to list besides those on the passage itself — the others
   * overlapping the spot that was double-clicked. */
  codingIds: string[]
  /** Where it was opened, in window coordinates. */
  x: number
  y: number
  onClose: () => void
  /** "Adjust the passage": the reader waits for a new selection. */
  onAdjust: (segmentId: string) => void
}): JSX.Element | null {
  const t = useT()
  const language = useLanguage()
  const data = useProjectStore((s) => s.data)
  const addCode = useProjectStore((s) => s.addCode)
  const applyCodeToSelection = useProjectStore((s) => s.applyCodeToSelection)
  const removeCoding = useProjectStore((s) => s.removeCoding)
  const addNoteToSelection = useProjectStore((s) => s.addNoteToSelection)
  const fileNoteUnder = useProjectStore((s) => s.addNoteToCategoryAndReflowBoard)
  const withBatch = useProjectStore((s) => s.withBatch)
  const setInspectedCodeId = useWorkspaceUiStore((s) => s.setInspectedCodeId)

  const [query, setQuery] = useState('')
  const features = useFeatures()
  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  // AQA: the question of the canevas the note answers, picked from a list.
  const [answerTo, setAnswerTo] = useState<{ id: string; name: string } | null>(null)
  const [pickingQuestion, setPickingQuestion] = useState(false)
  // IPA: an experiential statement, drawn from the passage's exploratory notes.
  const [statementDraft, setStatementDraft] = useState<string | null>(null)
  const [sourceIds, setSourceIds] = useState<string[]>([])
  const [questionQuery, setQuestionQuery] = useState('')
  const [flash, setFlash] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y + 8 })

  const segment = useMemo(
    () =>
      data?.segments.find(
        (s) => s.documentId === passage.documentId && s.start === passage.start && s.end === passage.end
      ) ?? null,
    [data, passage]
  )

  // Live: a code just applied or removed shows at once.
  const applied = useMemo(() => {
    if (!data) return []
    const wanted = new Set(codingIds)
    return data.codings
      .filter((c) => c.segmentId === segment?.id || wanted.has(c.id))
      .map((coding) => ({
        coding,
        code: data.codes.find((c) => c.id === coding.codeId),
        elsewhere: coding.segmentId !== segment?.id ? data.segments.find((s) => s.id === coding.segmentId) : undefined
      }))
  }, [data, codingIds, segment])

  const appliedHere = new Set(applied.filter((a) => !a.elsewhere).map((a) => a.coding.codeId))
  const choices = useMemo(() => (data ? filterCodes(data.codes, query) : []), [data, query])
  const canCreate = query.trim() !== '' && data !== null && !hasExactName(data.codes, query)

  // Keep the whole menu on screen.
  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const height = menu.offsetHeight
    setPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8)),
      top: y + 8 + height > window.innerHeight - 8 ? Math.max(8, y - height - 8) : y + 8
    })
  }, [x, y, noteDraft !== null, pickingQuestion, statementDraft !== null])

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onClose()
    }
    function onDown(e: MouseEvent): void {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  if (!data) return null

  function say(message: string): void {
    setFlash(message)
    window.setTimeout(() => setFlash(null), 1500)
  }

  function apply(codeId: string): void {
    applyCodeToSelection(passage.documentId, passage.start, passage.end, passage.text, codeId)
    setQuery('')
  }

  function create(kind: 'code' | 'item'): void {
    const name = query.trim()
    if (!name || !data) return
    withBatch(() => {
      const codeId = addCode({ name, kind, color: PALETTE[data.codes.length % PALETTE.length] })
      if (codeId) applyCodeToSelection(passage.documentId, passage.start, passage.end, passage.text, codeId)
    })
    setQuery('')
  }

  function onFilterKey(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const first = choices.find((c) => !appliedHere.has(c.code.id))
    if (first) apply(first.code.id)
    else if (canCreate) create('code')
  }

  async function copyQuote(): Promise<void> {
    if (!data) return
    const french = language === 'fr'
    await navigator.clipboard.writeText(quoteForClipboard(data, passage, french))
    say(t('Quote copied', 'Citation copiée'))
  }

  function saveNote(): void {
    const answer = noteDraft?.trim()
    if (!answer) return
    withBatch(() => {
      const noteId = addNoteToSelection(passage.documentId, passage.start, passage.end, passage.text, answerTo?.name ?? null, answer, [], null)
      if (noteId && answerTo) fileNoteUnder(answerTo.id, noteId)
    })
    setNoteDraft(null)
    say(answerTo ? t('Answer filed under its question', 'Réponse classée sous sa question') : t('Note added', 'Note ajoutée'))
    setAnswerTo(null)
  }

  const statementType = statementCategory(data)
  const statementTypeIds = new Set(data.noteCategories.filter(isStatementCategory).map((c) => c.id))
  // The passage's own notes a statement can be drawn from (not other statements).
  const passageNotes = segment
    ? data.notes.filter(
        (n) =>
          n.attachedTo.kind === 'segment' &&
          n.attachedTo.segmentId === segment.id &&
          !(n.noteCategoryId && statementTypeIds.has(n.noteCategoryId))
      )
    : []
  function startStatement(): void {
    setSourceIds(passageNotes.map((n) => n.id))
    setStatementDraft('')
  }
  function saveStatement(): void {
    const text = statementDraft?.trim()
    if (!text || !statementType) return
    addNoteToSelection(passage.documentId, passage.start, passage.end, passage.text, null, text, [], statementType.id, sourceIds)
    setStatementDraft(null)
    say(t('Statement added', 'Énoncé ajouté'))
  }

  const questions = data.categories.filter((c) => c.kind === 'question')
  const foldedQuery = questionQuery.trim().toLowerCase()
  const questionChoices = questions.filter((q) => !foldedQuery || q.name.toLowerCase().includes(foldedQuery))

  const excerpt = passage.text.length > 140 ? `${passage.text.slice(0, 140)}…` : passage.text

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-50 rounded-md border border-slate-200 bg-white text-sm shadow-lg"
      style={{ left: position.left, top: position.top, width: MENU_WIDTH }}
      onMouseUp={(e) => e.stopPropagation()}
      role="dialog"
      aria-label={t('Passage menu', 'Menu du passage')}
    >
      <p className="border-b border-slate-100 px-3 py-2 text-xs italic text-slate-500">
        {language === 'fr' ? `«\u00a0${excerpt}\u00a0»` : <>&ldquo;{excerpt}&rdquo;</>}
      </p>

      {applied.length > 0 && (
        <div className="border-b border-slate-100 px-3 py-2">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">{t('On this passage', 'Sur ce passage')}</p>
          <ul className="space-y-1">
            {applied.map(({ coding, code, elsewhere }) => (
              <li key={coding.id} className="flex items-center gap-2 text-xs">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: code?.color ?? '#999' }} />
                <span
                  className="min-w-0 flex-1 break-words"
                  title={
                    elsewhere
                      ? t(
                          `On an overlapping passage: “${elsewhere.text}”`,
                          `Sur un passage chevauchant : «\u00a0${elsewhere.text}\u00a0»`
                        )
                      : undefined
                  }
                >
                  {code?.name ?? t('(deleted code)', '(code supprimé)')}
                  {coding.origin === 'llm' && <LlmBadge model={coding.model} />}
                  {elsewhere && <span className="text-slate-400"> {t('(overlapping)', '(chevauchant)')}</span>}
                </span>
                {code && (
                  <button className="shrink-0 text-slate-500 hover:underline" onClick={() => setInspectedCodeId(code.id)}>
                    {t('Open', 'Ouvrir')}
                  </button>
                )}
                <button
                  className="shrink-0 text-red-600 hover:underline"
                  title={t(
                    'Remove this code from this passage (the code itself is kept)',
                    'Retirer ce code de ce passage (le code lui-même est conservé)'
                  )}
                  onClick={() => removeCoding(coding.id)}
                >
                  {t('Remove from passage', 'Retirer de ce passage')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Coding — not in IPA, which works with notes only. */}
      {features.codes && (
        <div className="border-b border-slate-100 px-3 py-2">
          <input
            autoFocus
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder={t('Add a code: type to filter, or a new name', 'Ajouter un code : tapez pour filtrer, ou un nouveau nom')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onFilterKey}
          />
          <ul className="mt-1 max-h-48 overflow-y-auto">
            {choices.map(({ code, depth, path }) => {
              const done = appliedHere.has(code.id)
              return (
                <li key={code.id}>
                  <button
                    className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs hover:bg-slate-100 disabled:cursor-default disabled:text-slate-400 disabled:hover:bg-transparent"
                    style={{ paddingLeft: 4 + depth * 12 }}
                    disabled={done}
                    title={done ? t('Already on this passage', 'Déjà sur ce passage') : path}
                    onClick={() => apply(code.id)}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: code.color }} />
                    <span className="truncate">{code.name}</span>
                    {code.kind === 'item' && <span className="shrink-0 text-[10px] uppercase text-slate-400">{t('item', 'item')}</span>}
                    {done && <span className="ml-auto shrink-0">✓</span>}
                  </button>
                </li>
              )
            })}
            {choices.length === 0 && !canCreate && <li className="px-1 py-0.5 text-xs text-slate-400">{t('No codes yet.', 'Aucun code pour l\'instant.')}</li>}
          </ul>
          {canCreate && (
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
              <button className="text-blue-700 hover:underline" onClick={() => create('code')}>
                {language === 'fr' ? <>Créer le code «&nbsp;{query.trim()}&nbsp;»</> : <>Create code &ldquo;{query.trim()}&rdquo;</>}
              </button>
              {features.items && (
                <button className="text-blue-700 hover:underline" onClick={() => create('item')}>
                  {language === 'fr' ? <>Créer l&apos;item «&nbsp;{query.trim()}&nbsp;»</> : <>Create item &ldquo;{query.trim()}&rdquo;</>}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {pickingQuestion && (
        <div className="border-b border-slate-100 px-3 py-2">
          <input
            autoFocus
            className="mb-1 w-full rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder={t('Which question does this passage answer?', 'À quelle question ce passage répond-il ?')}
            value={questionQuery}
            onChange={(e) => setQuestionQuery(e.target.value)}
          />
          <ul className="max-h-48 overflow-y-auto text-xs">
            {questionChoices.map((q) => (
              <li key={q.id}>
                <button
                  className="block w-full rounded px-1.5 py-1 text-left hover:bg-slate-100"
                  onClick={() => {
                    setAnswerTo({ id: q.id, name: q.name })
                    setPickingQuestion(false)
                    setQuestionQuery('')
                    setNoteDraft('')
                  }}
                >
                  {q.name}
                </button>
              </li>
            ))}
            {questionChoices.length === 0 && <li className="px-1.5 py-1 text-slate-400">{t('No question matches.', 'Aucune question ne correspond.')}</li>}
          </ul>
        </div>
      )}

      {statementDraft !== null && (
        <div className="border-b border-slate-100 px-3 py-2">
          <textarea
            autoFocus
            rows={2}
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder={t('The experience, in a few words', "L'expérience, en quelques mots")}
            value={statementDraft}
            onChange={(e) => setStatementDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveStatement()
            }}
          />
          {passageNotes.length > 0 && (
            <div className="mt-1">
              <p className="text-[11px] text-slate-500">{t('Drawn from:', 'Tiré de :')}</p>
              <ul className="max-h-32 overflow-y-auto">
                {passageNotes.map((n) => {
                  const type = data.noteCategories.find((c) => c.id === n.noteCategoryId)
                  return (
                    <li key={n.id}>
                      <label className="flex items-start gap-1.5 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={sourceIds.includes(n.id)}
                          onChange={(e) =>
                            setSourceIds((ids) => (e.target.checked ? [...ids, n.id] : ids.filter((id) => id !== n.id)))
                          }
                        />
                        <span className="line-clamp-2">
                          {type && <span className="font-semibold" style={{ color: type.color }}>{type.name} </span>}
                          {n.answer}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          <div className="mt-1 flex justify-end gap-3 text-xs">
            <button className="text-slate-500 hover:underline" onClick={() => setStatementDraft(null)}>
              {t('Cancel', 'Annuler')}
            </button>
            <button
              className="font-medium text-slate-900 hover:underline disabled:text-slate-300"
              disabled={!statementDraft.trim()}
              onClick={saveStatement}
            >
              {t('Save statement', 'Enregistrer l\'énoncé')}
            </button>
          </div>
        </div>
      )}

      {noteDraft !== null ? (
        <div className="border-b border-slate-100 px-3 py-2">
          {answerTo && (
            <p className="mb-1 text-[11px] text-slate-500">
              {t('Answer to', 'Réponse à')} <span className="font-medium text-slate-700">{answerTo.name}</span>
            </p>
          )}
          <textarea
            autoFocus
            rows={3}
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
            placeholder={
              answerTo
                ? t('What this passage answers', 'Ce à quoi ce passage répond')
                : t('Your analytic note on this passage', 'Votre note analytique sur ce passage')
            }
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveNote()
            }}
          />
          <div className="mt-1 flex justify-end gap-3 text-xs">
            <button
              className="text-slate-500 hover:underline"
              onClick={() => {
                setNoteDraft(null)
                setAnswerTo(null)
              }}
            >
              {t('Cancel', 'Annuler')}
            </button>
            <button className="font-medium text-slate-900 hover:underline disabled:text-slate-300" disabled={!noteDraft.trim()} onClick={saveNote}>
              {answerTo ? t('Save answer', 'Enregistrer la réponse') : t('Save note', 'Enregistrer la note')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col py-1 text-xs">
        {noteDraft === null && (
          <button className="px-3 py-1 text-left hover:bg-slate-100" onClick={() => setNoteDraft('')}>
            {t('Add a note…', 'Ajouter une note…')}
          </button>
        )}
        {noteDraft === null && statementDraft === null && features.ipa && statementType && (
          <button
            className="px-3 py-1 text-left hover:bg-slate-100"
            title={t(
              'IPA: a note of the experiential statement type, drawn from the exploratory notes on this passage',
              'IPA : une note de type énoncé expérientiel, tirée des notes exploratoires sur ce passage'
            )}
            onClick={startStatement}
          >
            {t('Write an experiential statement…', 'Écrire un énoncé expérientiel…')}
          </button>
        )}
        {noteDraft === null && features.questions && questions.length > 0 && (
          <button
            className="px-3 py-1 text-left hover:bg-slate-100"
            title={t(
              "AQA: write what this passage answers to one of your canevas's questions; the answer is filed under it",
              "AQA : écrivez ce que ce passage répond à l'une des questions de votre canevas ; la réponse est classée sous celle-ci"
            )}
            onClick={() => setPickingQuestion((v) => !v)}
          >
            {t('Answer a question…', 'Répondre à une question…')}
          </button>
        )}
        <button className="px-3 py-1 text-left hover:bg-slate-100" onClick={() => void copyQuote()}>
          {t('Copy the quote, with who said it', 'Copier la citation, avec qui l\'a dite')}
        </button>
        {segment && (
          <button
            className="px-3 py-1 text-left hover:bg-slate-100"
            title={t(
              "Then select the passage's new extent in the text; its codes and notes follow",
              'Sélectionnez ensuite la nouvelle étendue du passage dans le texte ; ses codes et ses notes suivent'
            )}
            onClick={() => onAdjust(segment.id)}
          >
            {t('Adjust the passage…', 'Ajuster le passage…')}
          </button>
        )}
      </div>
      {flash && <p className="border-t border-slate-100 px-3 py-1 text-xs text-green-700">{flash}</p>}
    </div>,
    window.document.body
  )
}

export default PassageMenu
