'use client'

import { useActionState, useState } from 'react'
import { Button, ErrorState, Field, Input } from '@/ui/index'
import { skipOnde, submitOnde, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

/**
 * Passo 3 — Onde atendes. Saltavel, mas com o custo explicado.
 *
 * §13.4: se for saltado, o perfil e publicavel apenas por link direto, sem
 * geolocalizacao. A interface diz exatamente isso, sem drama e sem bloquear.
 */
export function OndeStep({
  modes,
  city,
  travelRadiusKm,
  travelFeeCents,
}: {
  modes: string[]
  city: string | null
  travelRadiusKm: number | null
  travelFeeCents: number | null
}) {
  const [result, submit, pending] = useActionState(submitOnde, IDLE)
  const [atHome, setAtHome] = useState(modes.includes('at_client_home'))

  return (
    <div className="space-y-6">
      <form action={submit} className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Onde recebes clientes?</legend>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="modalidades"
                value="at_venue"
                defaultChecked={modes.includes('at_venue') || modes.length === 0}
              />
              No meu espaco
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="modalidades"
                value="at_professional_home"
                defaultChecked={modes.includes('at_professional_home')}
              />
              Em minha casa
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="modalidades"
                value="at_client_home"
                defaultChecked={atHome}
                onChange={(event) => setAtHome(event.currentTarget.checked)}
              />
              Em casa do cliente
            </label>
          </div>
        </fieldset>

        <Field label="Morada" hint="So a zona e publica ate haver marcacao confirmada.">
          <Input name="morada" maxLength={200} placeholder="Av. de Roma 12" />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Codigo postal">
            <Input name="codigo_postal" maxLength={12} placeholder="1700-345" />
          </Field>
          <Field label="Localidade">
            <Input name="cidade" defaultValue={city ?? ''} maxLength={120} placeholder="Lisboa" />
          </Field>
        </div>

        {atHome && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ate quantos km te deslocas?">
              <Input name="raio" type="number" min={1} max={30} defaultValue={travelRadiusKm ?? 10} />
            </Field>
            <Field label="Taxa de deslocacao (EUR)">
              <Input
                name="taxa"
                type="number"
                min={0}
                max={200}
                step="0.5"
                defaultValue={travelFeeCents === null ? 0 : travelFeeCents / 100}
              />
            </Field>
          </div>
        )}

        {result.message && !result.ok && <ErrorState title={result.message} />}

        <Button type="submit" disabled={pending} className="w-full">
          {pending ? 'A guardar…' : 'Continuar'}
        </Button>
      </form>

      <form action={skipOnde}>
        <Button type="submit" variant="ghost" className="w-full">
          Saltar por agora
        </Button>
        <p className="mt-2 text-center text-sm text-ink-faint">
          Sem morada nao apareces em buscas por proximidade. O teu link continua a funcionar.
        </p>
      </form>
    </div>
  )
}
