'use client'

import { useActionState } from 'react'
import { Button, ErrorState, Field, Textarea } from '@/ui/index'
import { confirmBooking, type ConfirmResult } from './actions'

const IDLE: ConfirmResult = { ok: true }

export function ConfirmForm({
  slug,
  serviceId,
  startsAtIso,
  requestKey,
  approval,
  clientAddress,
  lat,
  lng,
}: {
  slug: string
  serviceId: string
  startsAtIso: string
  /**
   * Chave de idempotencia, gerada no servidor e estavel enquanto este formulario
   * existir: duplo clique ou retentativa de rede nao criam uma segunda marcacao.
   */
  requestKey: string
  approval: boolean
  clientAddress: string | null
  lat: string | null
  lng: string | null
}) {
  const [result, submit, pending] = useActionState(confirmBooking, IDLE)

  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="servico" value={serviceId} />
      <input type="hidden" name="inicio" value={startsAtIso} />
      <input type="hidden" name="chave" value={requestKey} />
      {clientAddress && (
        <>
          <input type="hidden" name="morada" value={clientAddress} />
          <input type="hidden" name="lat" value={lat ?? ''} />
          <input type="hidden" name="lng" value={lng ?? ''} />
        </>
      )}

      <Field label="Alguma nota para a profissional?" hint="Opcional.">
        <Textarea name="notas" rows={3} maxLength={1000} placeholder="Vou com o cabelo lavado." />
      </Field>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? 'A confirmar…' : approval ? 'Enviar pedido' : 'Confirmar marcacao'}
      </Button>
    </form>
  )
}
