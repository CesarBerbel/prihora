import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { loadClient, professionalTimezone } from '@/server/agenda/queries'
import { formatWallTime } from '@/core/time/zone'
import { Badge, Card, EmptyState, PageHeader, formatEuros } from '@/ui/index'
import { ClientNotesForm } from './notes-form'

export const metadata: Metadata = { title: 'Ficha de cliente' }
export const dynamic = 'force-dynamic'

const STATUS_LABEL: Record<string, string> = {
  requested: 'Por aprovar',
  confirmed: 'Confirmada',
  in_progress: 'A decorrer',
  completed: 'Concluida',
  cancelled_by_client: 'Cancelada pela cliente',
  cancelled_by_professional: 'Cancelada por si',
  declined: 'Recusada',
  no_show: 'Nao compareceu',
  expired: 'Expirada',
}

export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { professionalId } = await requireProfessional('/painel/clientes')
  const { id } = await params
  const sql = db()

  const result = await loadClient(sql, professionalId, id)
  if (!result) notFound()

  const timezone = await professionalTimezone(sql, professionalId)
  const { client, history } = result
  const stats = client.stats as Record<string, unknown>

  return (
    <>
      <PageHeader
        title={client.name}
        description={[client.phone, client.email].filter(Boolean).join(' · ') || 'Sem contacto registado'}
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="space-y-3">
          <Card>
            {/* US-070: total gasto, ultimo e proximo atendimento, cancelamentos e faltas. */}
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <Stat label="Atendimentos" value={String(stats.total_appointments ?? 0)} />
              <Stat label="Total gasto" value={formatEuros(Number(stats.total_spent_cents ?? 0))} />
              <Stat label="Cancelamentos" value={String(stats.cancellations ?? 0)} />
              <Stat label="Faltas" value={String(stats.no_shows ?? 0)} />
              <Stat label="Ultimo" value={formatDate(stats.last_at, timezone)} />
              <Stat label="Proximo" value={formatDate(stats.next_at, timezone)} />
            </dl>
          </Card>

          <h2 className="pt-2 text-sm font-semibold">Historico</h2>

          {history.length === 0 ? (
            <EmptyState title="Sem atendimentos registados" />
          ) : (
            history.map((appointment) => (
              <Card key={appointment.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium tabular-nums">
                      {formatDate(appointment.startsAt.toISOString(), timezone)} ·{' '}
                      {formatWallTime(appointment.startsAt.getTime(), timezone)}
                    </p>
                    <p className="mt-1 text-sm text-ink-soft">
                      {appointment.serviceName} · {formatEuros(appointment.totalCents)} · {appointment.code}
                    </p>
                  </div>
                  <Badge tone={appointment.status === 'no_show' ? 'danger' : 'neutral'}>
                    {STATUS_LABEL[appointment.status] ?? appointment.status}
                  </Badge>
                </div>
              </Card>
            ))
          )}
        </section>

        <aside>
          <Card>
            <h2 className="text-sm font-semibold">Notas privadas</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              Formulas, alergias, preferencias. A cliente nunca as ve.
            </p>
            <ClientNotesForm id={client.id} notes={client.notes ?? ''} />
          </Card>
        </aside>
      </div>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  )
}

function formatDate(value: unknown, timezone: string): string {
  if (typeof value !== 'string' || value === '') return '—'
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) return '—'
  return new Intl.DateTimeFormat('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: timezone,
  }).format(parsed)
}
