'use client'

import { useActionState } from 'react'
import { rescheduleAppointment, type ClientActionResult } from '../../actions'

const IDLE: ClientActionResult = { ok: true }

/**
 * Cada horario e um formulario proprio.
 *
 * Assim a chave de idempotencia fica presa ao horario escolhido: carregar duas vezes
 * no mesmo slot nunca cria duas marcacoes, e carregar noutro slot e um pedido novo.
 */
export function RescheduleSlot({
  code,
  startsAtIso,
  label,
  requestKey,
}: {
  code: string
  startsAtIso: string
  label: string
  requestKey: string
}) {
  const [result, submit, pending] = useActionState(rescheduleAppointment, IDLE)

  return (
    <form action={submit}>
      <input type="hidden" name="codigo" value={code} />
      <input type="hidden" name="inicio" value={startsAtIso} />
      <input type="hidden" name="chave" value={requestKey} />
      <button
        type="submit"
        disabled={pending}
        title={result.message && !result.ok ? result.message : undefined}
        className={
          'inline-block rounded-lg border px-3 py-1.5 text-sm font-medium tabular-nums transition-colors ' +
          (result.message && !result.ok
            ? 'border-danger text-danger'
            : 'border-line bg-surface-raised hover:border-brand hover:text-brand-strong') +
          (pending ? ' opacity-50' : '')
        }
      >
        {pending ? '…' : label}
      </button>
    </form>
  )
}
