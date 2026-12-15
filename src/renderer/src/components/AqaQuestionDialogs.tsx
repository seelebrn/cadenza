import { useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { NoteRecord } from '@shared/types'
import { useT } from '../lib/i18n'
import type { CanevasQuestion } from '../lib/aqaCanevas'

// The canevas reworked (AQA, Paillé & Mucchielli): two questions that turn
// out to be one are merged; a question whose answers answer two things is
// split. Both moves are kept in the questions' history, like reformulations.

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }): JSX.Element {
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="flex max-h-full w-full max-w-xl flex-col rounded-lg bg-white p-4 shadow-xl">
        <h2 className="mb-2 text-sm font-semibold text-slate-800">{title}</h2>
        {children}
      </div>
    </div>,
    document.body
  )
}

function Buttons({ disabled, label, onConfirm, onClose }: { disabled: boolean; label: string; onConfirm: () => void; onClose: () => void }): JSX.Element {
  const t = useT()
  return (
    <div className="mt-3 flex justify-end gap-2">
      <button className="rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100" onClick={onClose}>
        {t('Cancel', 'Annuler')}
      </button>
      <button
        className="rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
        disabled={disabled}
        onClick={onConfirm}
      >
        {label}
      </button>
    </div>
  )
}

export function MergeQuestionDialog({
  question,
  questions,
  onMerge,
  onClose
}: {
  question: CanevasQuestion
  /** The canevas, in order: the candidates to merge into. */
  questions: CanevasQuestion[]
  onMerge: (intoId: string) => void
  onClose: () => void
}): JSX.Element {
  const t = useT()
  // Not itself, nor one of its own sub-questions.
  const descendants = new Set<string>([question.cluster.id])
  for (const q of questions) {
    if (q.cluster.parentCategoryId && descendants.has(q.cluster.parentCategoryId)) descendants.add(q.cluster.id)
  }
  const candidates = questions.filter((q) => !descendants.has(q.cluster.id))
  const [intoId, setIntoId] = useState(candidates[0]?.cluster.id ?? '')
  return (
    <Dialog title={t('Merge into another question', 'Fusionner avec une autre question')} onClose={onClose}>
      <p className="mb-2 text-xs text-slate-500">
        {t(
          `“${question.cluster.name}” joins the question chosen below: its ${question.answers.length} answer(s), sub-questions and synthetic answer go there, and its wording is kept in that question's history. It is then removed from the canevas.`,
          `« ${question.cluster.name} » rejoint la question choisie ci-dessous : ses ${question.answers.length} réponse(s), ses sous-questions et sa réponse synthétique y passent, et sa formulation est conservée dans l'historique de cette question. Elle disparaît ensuite du canevas.`
        )}
      </p>
      {candidates.length === 0 ? (
        <p className="text-sm text-slate-400">{t('No other question to merge into.', 'Aucune autre question avec laquelle fusionner.')}</p>
      ) : (
        <div className="min-h-0 space-y-1 overflow-y-auto">
          {candidates.map((q) => (
            <label key={q.cluster.id} className="flex items-start gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-50">
              <input
                type="radio"
                className="mt-1"
                name="merge-into"
                checked={intoId === q.cluster.id}
                onChange={() => setIntoId(q.cluster.id)}
              />
              <span style={{ paddingLeft: q.depth * 12 }} className="text-slate-700">
                {q.cluster.name} <span className="text-xs text-slate-400">({q.answers.length})</span>
              </span>
            </label>
          ))}
        </div>
      )}
      <Buttons
        disabled={!intoId}
        label={t('Merge', 'Fusionner')}
        onConfirm={() => {
          onMerge(intoId)
          onClose()
        }}
        onClose={onClose}
      />
    </Dialog>
  )
}

export function SplitQuestionDialog({
  question,
  caseNameOf,
  onSplit,
  onClose
}: {
  question: CanevasQuestion
  caseNameOf: (note: NoteRecord) => string
  onSplit: (name: string, noteIds: string[]) => void
  onClose: () => void
}): JSX.Element {
  const t = useT()
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  // Only the answers filed right under this question can move.
  const answers = question.answers.filter((n) => question.cluster.noteIds.includes(n.id))
  return (
    <Dialog title={t('Split the question', 'Scinder la question')} onClose={onClose}>
      <p className="mb-2 text-xs text-slate-500">
        {t(
          `A new question, beside “${question.cluster.name}”, takes the answers ticked below. Its history notes the question it came out of.`,
          `Une nouvelle question, à côté de « ${question.cluster.name} », reçoit les réponses cochées ci-dessous. Son historique garde la question dont elle est issue.`
        )}
      </p>
      <textarea
        className="mb-2 w-full resize-none rounded border border-slate-300 px-2 py-1 text-sm"
        rows={2}
        autoFocus
        placeholder={t('The new question…', 'La nouvelle question…')}
        value={name}
        onChange={(e) => setName(e.target.value.replace(/[\r\n]+/g, ' '))}
      />
      <div className="min-h-0 space-y-1 overflow-y-auto">
        {answers.length === 0 && <p className="text-sm text-slate-400">{t('No answer to move.', 'Aucune réponse à déplacer.')}</p>}
        {answers.map((note) => (
          <label key={note.id} className="flex items-start gap-2 rounded px-1 py-0.5 text-xs hover:bg-slate-50">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={chosen.has(note.id)}
              onChange={() =>
                setChosen((prev) => {
                  const next = new Set(prev)
                  if (next.has(note.id)) next.delete(note.id)
                  else next.add(note.id)
                  return next
                })
              }
            />
            <span className="min-w-0">
              {caseNameOf(note) && <span className="font-medium text-slate-500">{caseNameOf(note)} — </span>}
              <span className="text-slate-700">{note.answer.trim().replace(/\s+/g, ' ') || note.question}</span>
            </span>
          </label>
        ))}
      </div>
      <Buttons
        disabled={!name.trim()}
        label={t('Split', 'Scinder')}
        onConfirm={() => {
          onSplit(name.trim(), [...chosen])
          onClose()
        }}
        onClose={onClose}
      />
    </Dialog>
  )
}
