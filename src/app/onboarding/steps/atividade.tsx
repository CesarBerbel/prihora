'use client'

import { useActionState, useState } from 'react'
import { Button, ErrorState, Field, Input } from '@/ui/index'
import { submitAtividade, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

interface CategoryOption {
  id: string
  slug: string
  name: string
  synonyms: string[]
}

/**
 * Passo 2 — Atividade e especialidades.
 *
 * Escolha unica na categoria e deliberado (§13.4): e ela que determina o catalogo de
 * servicos, o horario predefinido e a taxonomia de busca. Quem faz unhas E pestanas
 * escolhe a principal e acrescenta a segunda como especialidade.
 */
export function AtividadeStep({
  categories,
  selectedCategoryId,
  specialties,
}: {
  categories: CategoryOption[]
  selectedCategoryId: string | null
  specialties: string[]
}) {
  const [result, submit, pending] = useActionState(submitAtividade, IDLE)
  const [selected, setSelected] = useState(selectedCategoryId ?? '')
  const [chosen, setChosen] = useState<string[]>(specialties)

  const suggestions = categories.find((c) => c.id === selected)?.synonyms ?? []

  function toggle(value: string) {
    setChosen((current) =>
      current.includes(value)
        ? current.filter((s) => s !== value)
        : // Maximo 6 (§13.4).
          current.length >= 6
          ? current
          : [...current, value],
    )
  }

  return (
    <form action={submit} className="space-y-6">
      <fieldset>
        <legend className="mb-3 text-sm text-ink-soft">Escolhe a tua atividade principal.</legend>
        <ul className="grid grid-cols-2 gap-2">
          {categories.map((category) => {
            const active = selected === category.id
            return (
              <li key={category.id}>
                <label
                  className={
                    'block cursor-pointer rounded-[--radius-card] border px-4 py-3 text-sm font-medium transition-colors ' +
                    (active
                      ? 'border-brand bg-brand-soft text-brand-strong'
                      : 'border-line hover:border-brand')
                  }
                >
                  <input
                    type="radio"
                    name="categoria"
                    value={category.id}
                    checked={active}
                    onChange={() => {
                      setSelected(category.id)
                      setChosen([])
                    }}
                    className="sr-only"
                  />
                  {category.name}
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      {selected && (
        <div>
          <p className="mb-2 text-sm font-medium">No que trabalhas mais?</p>
          <p className="mb-3 text-sm text-ink-soft">Ate seis. Podes acrescentar as tuas.</p>

          <ul className="flex flex-wrap gap-2">
            {suggestions.map((suggestion) => {
              const active = chosen.includes(suggestion)
              return (
                <li key={suggestion}>
                  <button
                    type="button"
                    onClick={() => toggle(suggestion)}
                    aria-pressed={active}
                    className={
                      'rounded-full border px-3 py-1.5 text-sm transition-colors ' +
                      (active
                        ? 'border-brand bg-brand text-white'
                        : 'border-line text-ink-soft hover:border-brand')
                    }
                  >
                    {suggestion}
                  </button>
                </li>
              )
            })}
          </ul>

          {chosen.map((value) => (
            <input key={value} type="hidden" name="especialidades" value={value} />
          ))}

          <div className="mt-3">
            <Field label="Outra especialidade">
              <Input
                name="especialidade_livre"
                maxLength={40}
                placeholder="Escreve e carrega em juntar"
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  const value = event.currentTarget.value.trim()
                  if (value) toggle(value)
                  event.currentTarget.value = ''
                }}
              />
            </Field>
          </div>
        </div>
      )}

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <Button type="submit" disabled={pending || !selected} className="w-full">
        {pending ? 'A guardar…' : 'Continuar'}
      </Button>
    </form>
  )
}
