/**
 * C-11 — Remarcar (doc 06, 6.4).
 *
 * Os horarios sao calculados com `ignore_appointment_id`: a propria marcacao nao pode
 * bloquear o seu novo horario, o que permite mover para um slot adjacente ao atual
 * (caso-limite 13 do doc 12).
 */
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { randomUUID } from 'node:crypto'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { cancellationTerms, loadClientAppointment } from '@/server/booking/client-queries'
import { getSlotsFor } from '@/server/availability/service'
import { addCivilDays, civilDateOf, type CivilDate } from '@/core/time/zone'
import type { ClosedReason, ServiceMode } from '@/core/availability/types'
import { Card, EmptyState, Notice, PageHeader, formatMinutes } from '@/ui/index'
import { formatLongDateTime } from '@/server/notifications/format'
import { RescheduleSlot } from './reschedule-slot'

export const metadata: Metadata = { title: 'Remarcar', robots: { index: false } }
export const dynamic = 'force-dynamic'

const WINDOW_DAYS = 14

const CLOSED_REASON_LABEL: Record<ClosedReason, string> = {
  no_working_hours: 'Nao trabalha',
  time_off: 'Ausente',
  exception: 'Fechado',
  fully_booked: 'Sem horarios livres',
  past: 'Fora do prazo',
}

export default async function AlterarPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>
  searchParams: Promise<{ de?: string; erro?: string }>
}) {
  const [{ code }, query] = await Promise.all([params, searchParams])
  const user = await requireUser(`/marcacoes/${code}/alterar`)

  const sql = db()
  const appointment = await loadClientAppointment(sql, user.id, decodeURIComponent(code))
  if (!appointment) notFound()

  const terms = cancellationTerms(appointment)
  if (!terms.canReschedule || !appointment.serviceId) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-8">
        <PageHeader title="Remarcar" description={appointment.code} />
        <EmptyState
          title="Esta marcacao ja nao pode ser remarcada"
          reason={
            appointment.rescheduleCount >= 2
              ? 'Ja foi remarcada duas vezes. Para mudar de novo, cancele e crie uma nova marcacao.'
              : 'O estado atual da marcacao nao permite remarcar.'
          }
          action={
            <Link href={`/marcacoes/${appointment.code}` as Route} className="text-sm font-medium text-brand underline">
              Voltar a marcacao
            </Link>
          }
        />
      </main>
    )
  }

  const today = civilDateOf(Date.now(), appointment.timezone)
  const from: CivilDate =
    /^\d{4}-\d{2}-\d{2}$/.test(query.de ?? '') && query.de! >= today ? query.de! : today

  const availability = await getSlotsFor(
    sql,
    appointment.professionalId,
    appointment.serviceId,
    { from, to: addCivilDays(from, WINDOW_DAYS - 1) },
    appointment.mode as ServiceMode,
    { now: Date.now(), ignoreAppointmentId: appointment.id },
  )

  const requestKey = randomUUID()
  const anySlot = availability.days.some((day) => day.slots.length > 0)

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <p className="mb-2 text-sm">
        <Link href={`/marcacoes/${appointment.code}` as Route} className="text-brand underline">
          Voltar a marcacao
        </Link>
      </p>

      <PageHeader
        title="Escolher novo horario"
        description={`${appointment.serviceName} · ${formatMinutes(appointment.durationMin)}`}
      />

      <Card className="mb-5">
        <p className="text-sm text-ink-soft">
          Atualmente: <strong className="text-ink">{formatLongDateTime(appointment.startsAt, appointment.timezone)}</strong>
          {appointment.rescheduleCount === 1 && ' · esta sera a segunda e ultima remarcacao'}
        </p>
      </Card>

      {query.erro === 'SLOT_TAKEN' && (
        <div className="mb-5">
          <Notice>
            Esse horario foi ocupado entretanto. A sua marcacao mantem-se como estava; escolha
            outro horario abaixo.
          </Notice>
        </div>
      )}

      {!anySlot ? (
        <EmptyState
          title="Sem horarios neste periodo"
          action={
            <Link
              href={`/marcacoes/${appointment.code}/alterar?de=${addCivilDays(from, WINDOW_DAYS)}` as Route}
              className="text-sm font-medium text-brand underline"
            >
              Ver as duas semanas seguintes
            </Link>
          }
        />
      ) : (
        <ol className="space-y-4">
          {availability.days.map((day) => (
            <li key={day.date}>
              <p className="mb-2 text-sm font-medium">{formatDayLabel(day.date, today)}</p>
              {day.slots.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {day.slots.map((slot) => (
                    <li key={slot.start}>
                      <RescheduleSlot
                        code={appointment.code}
                        startsAtIso={slot.start}
                        label={slot.local}
                        requestKey={`${requestKey}-${slot.start}`}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-faint">
                  {CLOSED_REASON_LABEL[day.closedReason ?? 'fully_booked']}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      <nav className="mt-6 flex items-center justify-end border-t border-line pt-4 text-sm">
        <Link
          href={`/marcacoes/${appointment.code}/alterar?de=${addCivilDays(from, WINDOW_DAYS)}` as Route}
          className="font-medium text-brand underline"
        >
          Periodo seguinte
        </Link>
      </nav>
    </main>
  )
}

function formatDayLabel(date: CivilDate, today: CivilDate): string {
  if (date === today) return 'Hoje'
  if (date === addCivilDays(today, 1)) return 'Amanha'
  return new Intl.DateTimeFormat('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}
