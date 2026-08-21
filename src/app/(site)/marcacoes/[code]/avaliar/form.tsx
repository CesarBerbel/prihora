'use client'

import { useActionState, useState } from 'react'
import { Button, Card, ErrorState, Field, Textarea } from '@/ui/index'
import { submitReview, type ReviewResult } from './actions'

const IDLE: ReviewResult = { ok: true }

/** RN-102: os criterios pontuados de 1 a 5. */
const CRITERIA = [
  { name: 'qualidade', label: 'Qualidade do trabalho' },
  { name: 'atendimento', label: 'Atendimento' },
  { name: 'pontualidade', label: 'Pontualidade' },
  { name: 'ambiente', label: 'Ambiente', venueOnly: true },
  { name: 'resultado', label: 'Resultado final' },
] as const

export function ReviewForm({ code, showAmbience }: { code: string; showAmbience: boolean }) {
  const [result, submit, pending] = useActionState(submitReview, IDLE)
  const [scores, setScores] = useState<Record<string, number>>({})

  const criteria = CRITERIA.filter((c) => !('venueOnly' in c && c.venueOnly) || showAmbience)
  const complete = criteria.every((c) => scores[c.name])

  return (
    <form action={submit} className="space-y-5">
      <input type="hidden" name="codigo" value={code} />

      <Card>
        <ul className="space-y-4">
          {criteria.map((criterion) => (
            <li key={criterion.name}>
              <p className="mb-2 text-sm font-medium">{criterion.label}</p>
              <div className="flex gap-1.5" role="radiogroup" aria-label={criterion.label}>
                {[1, 2, 3, 4, 5].map((value) => {
                  const active = (scores[criterion.name] ?? 0) >= value
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={scores[criterion.name] === value}
                      aria-label={`${value} de 5`}
                      onClick={() => setScores((c) => ({ ...c, [criterion.name]: value }))}
                      className={
                        'size-10 rounded-lg border text-lg transition-colors ' +
                        (active
                          ? 'border-brand bg-brand text-white'
                          : 'border-line text-ink-faint hover:border-brand')
                      }
                    >
                      ★
                    </button>
                  )
                })}
              </div>
              <input type="hidden" name={criterion.name} value={scores[criterion.name] ?? ''} />
            </li>
          ))}
        </ul>
      </Card>

      <Field
        label="Quer acrescentar alguma coisa?"
        hint="Opcional. Comentarios passam por moderacao antes de ficarem publicos."
      >
        <Textarea name="comentario" rows={4} maxLength={1000} />
      </Field>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <Button type="submit" disabled={pending || !complete} className="w-full">
        {pending ? 'A enviar…' : complete ? 'Enviar avaliacao' : 'Pontue todos os criterios'}
      </Button>
    </form>
  )
}
