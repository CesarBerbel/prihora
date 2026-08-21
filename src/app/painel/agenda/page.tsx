import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { loadAgendaDay, nextDate, previousDate } from '@/server/agenda/queries'
import { civilDateOf, formatWallTime } from '@/core/time/zone'
import { durationMinutes } from '@/core/time/interval'
import { Badge, Card, EmptyState, PageHeader, formatEuros, formatMinutes } from '@/ui/index'
import { AppointmentActions } from '../appointment-actions'
import { SOURCE_LABEL, statusOf } from '../labels'
import { BlockRemoveButton } from '../block-form'

export const metadata: Metadata = { title: 'Agenda' }
export const dynamic = 'force-dynamic'

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string }>
}) {
  const { professionalId } = await requireProfessional()
  const sql = db()
  const params = await searchParams

  const timezone = (await sql<{ timezone: string }[]>`
    SELECT timezone FROM professionals WHERE id = ${professionalId}
  `)[0]!.timezone

  const today = civilDateOf(Date.now(), timezone)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.dia ?? '') ? params.dia! : today

  const day = await loadAgendaDay(sql, professionalId, date)

  const totalConfirmed = day.appointments
    .filter((a) => ['confirmed', 'in_progress', 'completed'].includes(a.status))
    .reduce((sum, a) => sum + a.totalCents, 0)

  return (
    <>
      <PageHeader
        title="Agenda"
        description={`${formatLongDate(date)} · ${day.appointments.length} marcacao(oes) · ${formatEuros(totalConfirmed)}`}
        action={
          <div className="flex gap-2">
            <DayLink date={previousDate(date)} label="Anterior" />
            <DayLink date={today} label="Hoje" />
            <DayLink date={nextDate(date)} label="Seguinte" />
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className="space-y-3">
          {day.workingWindows.length === 0 && (
            <EmptyState
              title="Sem horario definido para este dia"
              reason="Sem horario de trabalho nao ha nada a oferecer aos clientes. Defina os seus dias e horas primeiro."
              action={
                <Link href="/painel/horarios" className="text-sm font-medium text-brand underline">
                  Definir horarios
                </Link>
              }
            />
          )}

          {day.appointments.length === 0 && day.blocks.length === 0 && day.workingWindows.length > 0 && (
            <EmptyState
              title="Dia sem marcacoes"
              reason="Os horarios livres continuam a ser oferecidos aos clientes."
            />
          )}

          {day.blocks.map((block) => (
            <Card key={block.id} className="border-dashed bg-warn-soft/40">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">
                    {formatWallTime(block.startsAt.getTime(), timezone)}–
                    {formatWallTime(block.endsAt.getTime(), timezone)} · Bloqueio
                  </p>
                  <p className="mt-1 text-sm text-ink-soft">{block.reason ?? 'Sem motivo indicado'}</p>
                </div>
                <BlockRemoveButton id={block.id} />
              </div>
            </Card>
          ))}

          {day.appointments.map((appointment) => {
            const status = statusOf(appointment.status)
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

            return (
              <Card key={appointment.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold tabular-nums">
                      {formatWallTime(appointment.startsAt.getTime(), timezone)}
                      <span className="text-ink-faint"> – </span>
                      {formatWallTime(appointment.endsAt.getTime(), timezone)}
                    </p>
                    <p className="mt-1 text-sm">
                      <Link
                        href={`/painel/clientes/${appointment.clientRecordId}`}
                        className="font-medium underline decoration-line-strong underline-offset-2"
                      >
                        {appointment.clientName}
                      </Link>
                      <span className="text-ink-soft"> · {appointment.serviceName}</span>
                    </p>
                    <p className="mt-1 text-sm text-ink-soft">
                      {formatMinutes(serviceMinutes)} · {formatEuros(appointment.totalCents)} ·{' '}
                      {SOURCE_LABEL[appointment.source] ?? appointment.source} · {appointment.code}
                    </p>
                    {/* Os buffers sao visualmente distintos do atendimento (US-060). */}
                    {(bufferBefore > 0 || bufferAfter > 0) && (
                      <p className="mt-1 text-xs text-ink-faint">
                        Ocupa {formatWallTime(appointment.blockedStartsAt.getTime(), timezone)}–
                        {formatWallTime(appointment.blockedEndsAt.getTime(), timezone)} com preparacao
                        {bufferBefore > 0 && ` (${bufferBefore} min antes)`}
                        {bufferAfter > 0 && ` (${bufferAfter} min depois)`}
                      </p>
                    )}
                    {appointment.notesClient && (
                      <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
                        {appointment.notesClient}
                      </p>
                    )}
                  </div>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>

                <div className="mt-4">
                  <AppointmentActions id={appointment.id} status={appointment.status} />
                </div>
              </Card>
            )
          })}
        </section>

        <aside className="space-y-4">
          {/*
            Os formularios sairam daqui. Estavam numa coluna estreita ao lado da agenda,
            onde nenhum dos dois cabia — a nova marcacao pede servico, cliente, data,
            hora e notas, e comprimia-se num sitio onde a pessoa nem estava a olhar.
            Ficam os atalhos, que e o que uma barra lateral faz bem.
          */}
          <Card>
            <h2 className="text-sm font-semibold">Acrescentar a este dia</h2>
            <div className="mt-3 flex flex-col gap-2">
              <Link
                href={`/painel/agenda/nova?dia=${date}` as Route}
                className="rounded-lg bg-brand px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-brand-strong"
              >
                Nova marcacao
              </Link>
              <Link
                href={`/painel/ausencias?dia=${date}` as Route}
                className="rounded-lg border border-line-strong px-4 py-2.5 text-center text-sm font-medium hover:border-brand"
              >
                Bloquear horario
              </Link>
            </div>
          </Card>

          {day.free.length > 0 && (
            <Card>
              <h2 className="text-sm font-semibold">Tempo livre</h2>
              <ul className="mt-2 space-y-1 text-sm text-ink-soft tabular-nums">
                {day.free.map((interval) => (
                  <li key={interval.from}>
                    {formatWallTime(interval.from, timezone)}–{formatWallTime(interval.to, timezone)}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>
    </>
  )
}

function DayLink({ date, label }: { date: string; label: string }) {
  return (
    <Link
      href={`/painel?dia=${date}`}
      className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink-soft hover:border-brand hover:text-ink"
    >
      {label}
    </Link>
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
