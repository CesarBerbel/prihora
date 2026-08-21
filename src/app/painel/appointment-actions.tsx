'use client'

import { useState } from 'react'
import { Button, Field, Input } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { changeAppointmentStatus } from './actions'

/**
 * US-062 e US-063.
 *
 * As accoes disponiveis vem do estado atual: um botao que leva a uma transicao
 * impossivel e um convite a um erro que o servidor teria de recusar de qualquer forma.
 */
const ACTIONS: Record<string, { action: string; label: string; variant?: 'primary' | 'secondary' | 'danger' }[]> = {
  requested: [
    { action: 'aprovar', label: 'Aceitar', variant: 'primary' },
    { action: 'recusar', label: 'Recusar', variant: 'danger' },
  ],
  confirmed: [
    { action: 'iniciar', label: 'Iniciar', variant: 'primary' },
    { action: 'concluir', label: 'Concluir', variant: 'secondary' },
    { action: 'faltou', label: 'Nao compareceu', variant: 'secondary' },
    { action: 'cancelar', label: 'Cancelar', variant: 'danger' },
  ],
  in_progress: [
    { action: 'concluir', label: 'Concluir', variant: 'primary' },
    { action: 'faltou', label: 'Nao compareceu', variant: 'secondary' },
  ],
}

export function AppointmentActions({ id, status }: { id: string; status: string }) {
  const [reasonFor, setReasonFor] = useState<string | null>(null)
  const available = ACTIONS[status] ?? []

  if (available.length === 0) return null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {available.map((item) => {
          // RN-065 e RN-084: recusar e cancelar exigem motivo, que segue para a cliente.
          const needsReason = item.action === 'recusar' || item.action === 'cancelar'

          if (needsReason && reasonFor !== item.action) {
            return (
              <Button
                key={item.action}
                type="button"
                variant={item.variant ?? 'secondary'}
                onClick={() => setReasonFor(item.action)}
              >
                {item.label}
              </Button>
            )
          }
          if (needsReason) return null

          return (
            <ActionForm key={item.action} action={changeAppointmentStatus} successTone="silent">
              {({ pending }) => (
                <>
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="accao" value={item.action} />
                  <Button type="submit" variant={item.variant ?? 'secondary'} disabled={pending}>
                    {pending ? 'A guardar…' : item.label}
                  </Button>
                </>
              )}
            </ActionForm>
          )
        })}
      </div>

      {reasonFor && (
        <ActionForm action={changeAppointmentStatus} className="space-y-2" successTone="silent">
          {({ pending }) => (
            <>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="accao" value={reasonFor} />
              <Field label="Motivo" hint="A cliente recebe este motivo.">
                <Input name="motivo" required maxLength={200} autoFocus placeholder="Imprevisto de saude" />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={pending}>
                  {pending ? 'A guardar…' : 'Confirmar'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setReasonFor(null)}>
                  Voltar
                </Button>
              </div>
            </>
          )}
        </ActionForm>
      )}
    </div>
  )
}
