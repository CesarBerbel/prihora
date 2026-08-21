import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listPendingRequests, professionalTimezone } from '@/server/agenda/queries'
import { formatWallTime, civilDateOf } from '@/core/time/zone'
import { Badge, Card, EmptyState, PageHeader, formatEuros } from '@/ui/index'
import { AppointmentActions } from '../appointment-actions'
import { SOURCE_LABEL } from '../labels'

export const metadata: Metadata = { title: 'Pedidos por responder' }
export const dynamic = 'force-dynamic'

/**
 * P-06 — pedidos a espera de resposta.
 *
 * A lacuna mais seria do painel antigo: aprovar ou recusar so era possivel dentro da
 * agenda do dia. Um pedido para daqui a duas semanas ficava invisivel ate alguem navegar
 * ate esse dia — e entretanto expirava sozinho (RN-063). O cliente recebia um "nao houve
 * resposta" que ninguem escolheu dar.
 *
 * Ordenados pelo PRAZO, e nao pela data do atendimento: o que urge nao e o atendimento
 * mais proximo, e a resposta que esta prestes a expirar.
 */
export default async function PedidosPage() {
  const { professionalId } = await requireProfessional('/painel/pedidos')
  const sql = db()

  const [timezone, pending] = await Promise.all([
    professionalTimezone(sql, professionalId),
    listPendingRequests(sql, professionalId),
  ])

  const now = Date.now()

  return (
    <>
      <PageHeader
        title="Pedidos por responder"
        description={
          pending.length === 0
            ? 'Nada a espera de si.'
            : `${pending.length} pedido(s). O horario fica reservado enquanto decide.`
        }
      />

      {pending.length === 0 ? (
        <EmptyState
          title="Nenhum pedido pendente"
          reason="Em modo de confirmacao automatica nao ha nada para aprovar. Se mudar para aprovacao manual, os pedidos aparecem aqui."
          action={
            <Link href="/painel/definicoes" className="text-sm font-medium text-brand underline">
              Ver definicoes de marcacao
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {pending.map((request) => {
            const hoursLeft = request.approvalDeadlineAt
              ? (request.approvalDeadlineAt.getTime() - now) / 3_600_000
              : null
            // Abaixo de duas horas, o prazo passa a ser a informacao mais importante do
            // cartao — e nao um detalhe em letra pequena.
            const urgent = hoursLeft !== null && hoursLeft < 2

            return (
              <li key={request.id}>
                <Card className={urgent ? 'border-warn' : undefined}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">
                        {request.clientName}
                        <span className="text-ink-soft"> · {request.serviceName}</span>
                      </p>
                      <p className="mt-1 text-sm tabular-nums">
                        {formatLongDate(civilDateOf(request.startsAt.getTime(), timezone))} ·{' '}
                        {formatWallTime(request.startsAt.getTime(), timezone)}–
                        {formatWallTime(request.endsAt.getTime(), timezone)}
                      </p>
                      <p className="mt-1 text-sm text-ink-soft">
                        {formatEuros(request.totalCents)} ·{' '}
                        {SOURCE_LABEL[request.source] ?? request.source} · {request.code}
                      </p>
                      {request.notesClient && (
                        <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
                          {request.notesClient}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <Badge tone={urgent ? 'danger' : 'warn'}>
                        {hoursLeft === null
                          ? 'Sem prazo'
                          : hoursLeft <= 0
                            ? 'Prazo terminado'
                            : `Responder em ${formatCountdown(hoursLeft)}`}
                      </Badge>
                      <p className="mt-2 text-xs text-ink-faint">
                        <Link href={`/painel/agenda/${request.id}` as Route} className="underline">
                          Ver detalhe
                        </Link>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <AppointmentActions id={request.id} status={request.status} />
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

/** "3 h" ou "45 min": abaixo de uma hora, minutos dizem mais do que uma fraccao. */
function formatCountdown(hours: number): string {
  if (hours >= 1) return `${Math.floor(hours)} h`
  return `${Math.max(1, Math.round(hours * 60))} min`
}

function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}
