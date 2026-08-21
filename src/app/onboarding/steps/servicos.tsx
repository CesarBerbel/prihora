'use client'

import { useActionState, useState } from 'react'
import { Button, ErrorState, Input, Notice } from '@/ui/index'
import { submitServicos, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

interface CatalogService {
  id: string
  name: string
  durationMin: number
  priceCents: number
  priceType: 'fixed' | 'from' | 'on_request'
  preselected: boolean
}

/**
 * Passo 4 — Servicos e precos. O passo decisivo (§13.4).
 *
 * A lista chega ja preenchida com os servicos tipicos da categoria, os mais comuns
 * pre-selecionados, com duracao e preco editaveis em linha. A pessoa corrige em vez de
 * criar: e a alavanca mais forte de todo o doc 13, e reduz este passo de ~4 minutos
 * para ~40 segundos.
 *
 * Buffers nao sao pedidos aqui — herdam da categoria. Perguntar por "tempo de limpeza
 * entre clientes" durante o registo perde gente.
 */
export function ServicosStep({
  catalog,
  alreadyCreated,
}: {
  catalog: CatalogService[]
  alreadyCreated: number
}) {
  const [result, submit, pending] = useActionState(submitServicos, IDLE)
  const [chosen, setChosen] = useState<Set<string>>(
    () => new Set(catalog.filter((item) => item.preselected).map((item) => item.id)),
  )

  function toggle(id: string) {
    setChosen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <form action={submit} className="space-y-5">
      <p className="text-sm text-ink-soft">
        Escolhemos os mais comuns. Ajusta os precos ou desliga o que nao fazes.
      </p>

      {alreadyCreated > 0 && (
        <Notice>
          Ja tens {alreadyCreated} servico(s) criado(s). Confirmar outra vez atualiza os precos
          em vez de duplicar.
        </Notice>
      )}

      <ul className="space-y-2">
        {catalog.map((item) => {
          const active = chosen.has(item.id)
          return (
            <li
              key={item.id}
              className={
                'rounded-[--radius-card] border px-4 py-3 transition-colors ' +
                (active ? 'border-brand bg-brand-soft/40' : 'border-line')
              }
            >
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  name="servico"
                  value={item.id}
                  checked={active}
                  onChange={() => toggle(item.id)}
                  className="mt-1"
                />
                <span className="flex-1 text-sm font-medium">
                  {item.name}
                  {item.priceType === 'from' && (
                    <span className="ml-1 text-xs font-normal text-ink-faint">preco desde</span>
                  )}
                </span>
              </label>

              {active && (
                <div className="mt-2 flex flex-wrap items-center gap-3 pl-7 text-sm">
                  <label className="flex items-center gap-2 text-ink-soft">
                    <Input
                      name={`duracao-${item.id}`}
                      type="number"
                      min={5}
                      max={480}
                      step={5}
                      defaultValue={item.durationMin}
                      className="w-20"
                    />
                    min
                  </label>
                  <label className="flex items-center gap-2 text-ink-soft">
                    <Input
                      name={`preco-${item.id}`}
                      type="number"
                      min={0}
                      step="0.5"
                      defaultValue={item.priceCents / 100}
                      className="w-24"
                    />
                    EUR
                  </label>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <Button type="submit" disabled={pending || chosen.size === 0} className="w-full">
        {pending ? 'A guardar…' : `Continuar com ${chosen.size} servico(s)`}
      </Button>

      <p className="text-center text-sm text-ink-faint">
        Podes acrescentar ou mudar tudo isto depois, no painel.
      </p>
    </form>
  )
}
