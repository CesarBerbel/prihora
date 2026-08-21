'use client'

import { useActionState } from 'react'
import { Button, Card, ErrorState, Field, Input, formatEuros } from '@/ui/index'
import { resolveClientAddress, type AddressResult } from './address-actions'

const IDLE: AddressResult = { ok: true }

/**
 * US-023 e RN-141 — morada do cliente antes dos horarios.
 *
 * Ao domicilio, os horarios dependem da morada: o tempo de deslocacao entre atendimentos
 * altera o que esta disponivel (doc 12 §12.6). Pedir a morada depois de mostrar horarios
 * seria mostrar horarios que podem nao existir para aquela morada.
 *
 * RN-142: so a zona fica visivel ate a marcacao estar confirmada.
 */
export function AddressPrompt({
  slug,
  serviceId,
  travelRadiusKm,
  travelFeeCents,
}: {
  slug: string
  serviceId: string
  travelRadiusKm: number | null
  travelFeeCents: number | null
}) {
  const [result, submit, pending] = useActionState(resolveClientAddress, IDLE)

  return (
    <form action={submit} className="space-y-5">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="servico" value={serviceId} />

      <Card>
        <p className="text-sm text-ink-soft">
          Este servico e ao domicilio. Precisamos da morada para confirmar que fica dentro da
          area de deslocacao e para reservar o tempo de viagem.
        </p>
        <ul className="mt-3 space-y-1 text-sm text-ink-faint">
          {travelRadiusKm !== null && <li>· Desloca-se ate {travelRadiusKm} km.</li>}
          {travelFeeCents ? <li>· Taxa de deslocacao: {formatEuros(travelFeeCents)}.</li> : null}
          <li>· A morada completa so e revelada depois de a marcacao ser confirmada.</li>
        </ul>
      </Card>

      <Field label="Morada">
        <Input name="morada" required maxLength={200} autoFocus placeholder="Rua das Flores, 12" />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Codigo postal">
          <Input name="codigo_postal" maxLength={12} placeholder="1700-345" />
        </Field>
        <Field label="Localidade">
          <Input name="cidade" required maxLength={120} placeholder="Lisboa" />
        </Field>
      </div>

      {result.message && !result.ok && <ErrorState title={result.message} />}

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? 'A verificar…' : 'Ver horarios disponiveis'}
      </Button>
    </form>
  )
}
