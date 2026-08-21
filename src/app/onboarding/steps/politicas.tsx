'use client'

import { useActionState } from 'react'
import { Button, ErrorState, Field, Select } from '@/ui/index'
import { skipPoliticas, submitPoliticas, type StepResult } from '../actions'

const IDLE: StepResult = { ok: true }

/**
 * Passo 8 — Politicas. Saltavel, com predefinicoes deliberadas.
 *
 * §13.4: a confirmacao automatica converte muito melhor e cria o habito de confiar na
 * agenda. Quem precisa de aprovar muda em dois toques — mas a maioria nunca altera o
 * predefinido, e o predefinido deve ser o que funciona melhor para ambos os lados.
 *
 * §13.13 tambem proibe perguntar buffers aqui: e vocabulario que a pessoa ainda nao tem.
 * Herdam da categoria e ajustam-se depois, no painel.
 */
export function PoliticasStep({
  bookingMode,
  minNoticeMinutes,
  cancellationWindowHours,
}: {
  bookingMode: 'auto' | 'approval'
  minNoticeMinutes: number
  cancellationWindowHours: number
}) {
  const [result, submit, pending] = useActionState(submitPoliticas, IDLE)

  return (
    <div className="space-y-6">
      <form action={submit} className="space-y-5">
        <Field label="Como aceitas marcacoes">
          <Select name="modo" defaultValue={bookingMode}>
            <option value="auto">Confirmar automaticamente</option>
            <option value="approval">Quero aprovar cada pedido</option>
          </Select>
        </Field>

        <Field label="Antecedencia minima" hint="Quanto tempo antes te podem marcar.">
          <Select name="antecedencia" defaultValue={String(minNoticeMinutes)}>
            <option value="0">Sem antecedencia</option>
            <option value="60">1 hora</option>
            <option value="120">2 horas</option>
            <option value="240">4 horas</option>
            <option value="1440">1 dia</option>
          </Select>
        </Field>

        <Field label="Cancelamento gratuito ate">
          <Select name="cancelamento" defaultValue={String(cancellationWindowHours)}>
            <option value="0">Sempre</option>
            <option value="6">6 horas antes</option>
            <option value="12">12 horas antes</option>
            <option value="24">24 horas antes</option>
            <option value="48">48 horas antes</option>
          </Select>
        </Field>

        {result.message && !result.ok && <ErrorState title={result.message} />}

        <Button type="submit" disabled={pending} className="w-full">
          {pending ? 'A guardar…' : 'Continuar'}
        </Button>
      </form>

      <form action={skipPoliticas}>
        <Button type="submit" variant="ghost" className="w-full">
          Ficar com o predefinido
        </Button>
        <p className="mt-2 text-center text-sm text-ink-faint">
          Confirmacao automatica, 2 horas de antecedencia e 12 horas para cancelar.
        </p>
      </form>
    </div>
  )
}
