import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { loadAppointment, professionalTimezone } from '@/server/agenda/queries'
import { civilDateOf, formatWallTime } from '@/core/time/zone'
import { durationMinutes } from '@/core/time/interval'
import { Badge, Card, PageHeader, formatEuros, formatMinutes } from '@/ui/index'
import { AppointmentActions } from '../../appointment-actions'
import { SOURCE_LABEL, statusOf } from '../../labels'

export const metadata: Metadata = { title: 'Marcacao' }
export const dynamic = 'force-dynamic'

/**
 * P-04 — o detalhe de uma marcacao.
 *
 * Nao existia: tudo o que se sabia sobre uma marcacao cabia no cartao da agenda, e o que
 * nao cabia nao existia em lado nenhum. Um pedido listado noutro ecra tambem nao tinha
 * para onde apontar.
 *
 * RN-142: o telemovel da cliente so aparece em marcacoes confirmadas. Aqui e o unico
 * sitio do painel onde ele e mostrado, e continua a depender do estado.
 */
export default async function MarcacaoPage({ params }: { params: Promise<{ id: string }> }) {
  const { professionalId } = await requireProfessional()
  const sql = db()
  const { id } = await params

  const [timezone, appointment] = await Promise.all([
    professionalTimezone(sql, professionalId),
    loadAppointment(sql, professionalId, id),
  ])

  if (!appointment) notFound()

  const status = statusOf(appointment.status)
  const date = civilDateOf(appointment.startsAt.getTime(), timezone)
  const serviceMinutes = durationMinutes({
    from: appointment.startsAt.getTime(),
    to: appointment.endsAt.getTime(),
  })
  const bufferBefore = durationMinutes({
    from: appointment.blockedStartsAt.getTime(),
    to: appointment.startsAt.getTime(),
  })
  const bufferAfter = durationMinutes({
    from: appointment.endsAt.getTime(),
    to: appointment.blockedEndsAt.getTime(),
  })

  // RN-142: so em marcacoes confirmadas. Um pedido por aprovar ainda nao e um contrato.
  const revealPhone = ['confirmed', 'in_progress', 'completed'].includes(appointment.status)

  return (
    <>
      <PageHeader
        title={appointment.serviceName}
        description={`${formatLongDate(date)} · ${formatWallTime(appointment.startsAt.getTime(), timezone)} · ${appointment.code}`}
        action={
          <Link
            href={`/painel/agenda?dia=${date}` as Route}
            className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
          >
            Voltar a agenda
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="text-2xl font-semibold tabular-nums">
                {formatWallTime(appointment.startsAt.getTime(), timezone)}
                <span className="text-ink-faint"> – </span>
                {formatWallTime(appointment.endsAt.getTime(), timezone)}
              </p>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>

            <dl className="mt-4 space-y-2 text-sm">
              <Row label="Servico">{appointment.serviceName}</Row>
              <Row label="Duracao">{formatMinutes(serviceMinutes)}</Row>
              <Row label="Total">{formatEuros(appointment.totalCents)}</Row>
              <Row label="Origem">{SOURCE_LABEL[appointment.source] ?? appointment.source}</Row>
              {(bufferBefore > 0 || bufferAfter > 0) && (
                <Row label="Ocupa">
                  {formatWallTime(appointment.blockedStartsAt.getTime(), timezone)}–
                  {formatWallTime(appointment.blockedEndsAt.getTime(), timezone)}
                  {bufferBefore > 0 && ` · ${bufferBefore} min antes`}
                  {bufferAfter > 0 && ` · ${bufferAfter} min depois`}
                </Row>
              )}
              {appointment.approvalDeadlineAt && appointment.status === 'requested' && (
                <Row label="Responder ate">
                  {formatWallTime(appointment.approvalDeadlineAt.getTime(), timezone)} de{' '}
                  {formatLongDate(civilDateOf(appointment.approvalDeadlineAt.getTime(), timezone))}
                </Row>
              )}
            </dl>
          </Card>

          {appointment.notesClient && (
            <Card>
              <h2 className="text-sm font-semibold">Nota da cliente</h2>
              <p className="mt-2 text-sm text-ink-soft">{appointment.notesClient}</p>
            </Card>
          )}

          <Card>
            <h2 className="text-sm font-semibold">Acoes</h2>
            <div className="mt-3">
              <AppointmentActions id={appointment.id} status={appointment.status} />
            </div>
          </Card>
        </div>

        <aside>
          <Card>
            <h2 className="text-sm font-semibold">Cliente</h2>
            <p className="mt-2">
              <Link
                href={`/painel/clientes/${appointment.clientRecordId}` as Route}
                className="font-medium underline decoration-line-strong underline-offset-2"
              >
                {appointment.clientName}
              </Link>
            </p>
            {revealPhone ? (
              appointment.clientPhone ? (
                <p className="mt-2 text-sm tabular-nums">
                  <a href={`tel:${appointment.clientPhone}`} className="text-brand underline">
                    {appointment.clientPhone}
                  </a>
                </p>
              ) : (
                <p className="mt-2 text-sm text-ink-faint">Sem telemovel registado.</p>
              )
            ) : (
              <p className="mt-2 text-sm text-ink-faint">
                O contacto fica visivel depois de a marcacao estar confirmada.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}

function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}
