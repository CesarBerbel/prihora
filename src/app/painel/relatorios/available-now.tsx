'use client'

import { Button, Badge, Select } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { formatMinutes } from '@/ui/index'
import { activateNow, deactivateNow } from './actions'

/** US-054 e RN-051 a RN-055. */
export function AvailableNowControl({
  active,
  endsAt,
  remaining,
  freeMinutesToday,
}: {
  active: boolean
  endsAt: Date | null
  remaining: number
  freeMinutesToday: number
}) {
  if (active && endsAt) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium">
            <Badge tone="positive">Disponivel agora</Badge>
            ate as{' '}
            {new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' }).format(endsAt)}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            Aparece em destaque nas buscas por &laquo;agora&raquo; e &laquo;hoje&raquo; na sua zona.
          </p>
        </div>

        <ActionForm action={deactivateNow} successTone="silent">
          {({ pending }) => (
            <Button type="submit" variant="secondary" disabled={pending}>
              Terminar
            </Button>
          )}
        </ActionForm>
      </div>
    )
  }

  return (
    <ActionForm action={activateNow} className="flex flex-wrap items-end gap-3">
      {({ pending }) => (
        <>
          <div className="flex-1">
            <p className="text-sm font-medium">Disponivel agora</p>
            <p className="mt-1 text-sm text-ink-soft">
              {freeMinutesToday > 0
                ? `Tem ${formatMinutes(freeMinutesToday)} livres hoje. Destaque-os nas buscas.`
                : 'Destaca as vagas que ja tem — nao cria vagas novas.'}
            </p>
            <p className="mt-1 text-xs text-ink-faint">
              {remaining > 0
                ? `${remaining} ativacao(oes) esta semana no plano gratuito.`
                : 'Sem ativacoes disponiveis esta semana.'}
            </p>
          </div>

          <label className="text-xs text-ink-faint">
            Durante
            <Select name="horas" defaultValue="3" className="mt-1 w-28">
              <option value="1">1 hora</option>
              <option value="2">2 horas</option>
              <option value="3">3 horas</option>
              <option value="4">4 horas</option>
              <option value="6">6 horas</option>
            </Select>
          </label>

          <Button type="submit" disabled={pending || remaining === 0}>
            {pending ? 'A ativar…' : 'Ativar'}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
