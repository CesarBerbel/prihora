'use client'

import { useState } from 'react'
import { useActionState } from 'react'
import { Button, ErrorState, Field, Input, Notice } from '@/ui/index'
import { cancelAppointment, type ClientActionResult } from '../actions'

const IDLE: ClientActionResult = { ok: true }

/**
 * US-030.
 *
 * Fora da janela livre o aviso da politica aparece ANTES de confirmar, e nao depois —
 * e a diferenca entre informar e justificar-se.
 */
export function CancelForm({
  code,
  withinFreeWindow,
  hoursUntilStart,
  freeWindowHours,
}: {
  code: string
  withinFreeWindow: boolean
  hoursUntilStart: number
  freeWindowHours: number
}) {
  const [confirming, setConfirming] = useState(false)
  const [result, submit, pending] = useActionState(cancelAppointment, IDLE)

  if (result.message && result.ok) return <Notice>{result.message}</Notice>

  if (!confirming) {
    return (
      <Button type="button" variant="danger" onClick={() => setConfirming(true)}>
        Cancelar marcacao
      </Button>
    )
  }

  return (
    <form action={submit} className="space-y-3 rounded-[--radius-card] border border-line p-4">
      <input type="hidden" name="codigo" value={code} />

      {withinFreeWindow ? (
        <p className="text-sm text-ink-soft">
          Faltam {hoursUntilStart} horas. Esta dentro da janela livre de {freeWindowHours} horas:
          cancela sem qualquer penalizacao.
        </p>
      ) : (
        <Notice>
          Faltam apenas {hoursUntilStart} horas e a janela livre e de {freeWindowHours}. Pode
          cancelar na mesma, mas fica registado como cancelamento tardio no seu historico.
        </Notice>
      )}

      <Field label="Motivo" hint="Opcional. Ajuda a profissional a organizar-se.">
        <Input name="motivo" maxLength={500} placeholder="Imprevisto" />
      </Field>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? 'A cancelar…' : 'Confirmar cancelamento'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
          Manter marcacao
        </Button>
      </div>
    </form>
  )
}
