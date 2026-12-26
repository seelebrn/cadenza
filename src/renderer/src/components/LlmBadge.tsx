import { useT } from '../lib/i18n'

/** Marks what a model proposed, so it is never taken for a person's work. */
function LlmBadge({ model }: { model?: string }): JSX.Element {
  const t = useT()
  return (
    <span
      className="flex-shrink-0 rounded bg-violet-100 px-1 text-[10px] font-semibold text-violet-700"
      title={model ? t(`Proposed by ${model}`, `Proposé par ${model}`) : t('Proposed by an LLM', 'Proposé par un LLM')}
    >
      LLM
    </span>
  )
}

export default LlmBadge
