/**
 * C-09 — As minhas marcacoes (doc 03, M4.1).
 */
import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { listClientAppointments, type ClientAppointment } from '@/server/booking/client-queries'
import { formatLongDateTime } from '@/server/notifications/format'
import { Badge, Card, EmptyState, PageHeader, formatEuros } from '@/ui/index'
import { STATUS_LABEL } from './status'

export const metadata: Metadata = { title: 'As minhas marcacoes', robots: { index: false } }
export const dynamic = 'force-dynamic'


export default async function MinhasMarcacoesPage() {
  const user = await requireUser('/marcacoes')
  const { upcoming, past } = await listClientAppointments(db(), user.id)

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <PageHeader
        title="As minhas marcacoes"
        action={
          <Link href="/conta" className="text-sm text-brand underline">
            Conta e privacidade
          </Link>
        }
      />

      <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
        Proximas
      </h2>

      {upcoming.length === 0 ? (
        <EmptyState
          title="Sem marcacoes por acontecer"
          reason="Quando marcar com alguem, aparece aqui — com a politica de cancelamento e a opcao de remarcar."
        />
      ) : (
        <ul className="space-y-3">
          {upcoming.map((appointment) => (
            <li key={appointment.id}>
              <AppointmentCard appointment={appointment} />
            </li>
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <>
          <h2 className="mt-10 mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
            Anteriores
          </h2>
          <ul className="space-y-3">
            {past.map((appointment) => (
              <li key={appointment.id}>
                <AppointmentCard appointment={appointment} />
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  )
}

function AppointmentCard({ appointment }: { appointment: ClientAppointment }) {
  const status = STATUS_LABEL[appointment.status] ?? { label: appointment.status, tone: 'neutral' as const }

  return (
    <Link href={`/marcacoes/${appointment.code}` as Route} className="block">
      <Card className="transition-colors hover:border-brand">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">
              {appointment.serviceName}
              <span className="text-ink-soft"> · {appointment.professionalName}</span>
            </p>
            <p className="mt-1 text-sm text-ink-soft">
              {formatLongDateTime(appointment.startsAt, appointment.timezone)}
            </p>
            <p className="mt-1 text-sm text-ink-faint">
              {formatEuros(appointment.totalCents)} · {appointment.code}
            </p>
          </div>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </Card>
    </Link>
  )
}
