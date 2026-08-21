import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listPendingRequests, listServices, loadAgendaDay, professionalTimezone } from '@/server/agenda/queries'
import { civilDateOf, formatWallTime } from '@/core/time/zone'
import { activationTasks, shouldShowTasks } from '@/core/onboarding/tasks'
import { computeCompleteness } from '@/core/profile/completeness'
import { loadCompletenessInput } from '@/server/profile/queries'
import { Badge, Card, EmptyState, PageHeader, formatEuros } from '@/ui/index'
import { TaskList } from './task-list'
import { statusOf } from './labels'

export const metadata: Metadata = { title: 'Painel' }
export const dynamic = 'force-dynamic'

/**
 * P-02 — o resumo do dia.
 *
 * Estava misturado com a agenda: a lista de atendimentos empurrava os numeros e a lista
 * de ativacao para fora do ecra, e quem abria o painel de manha via primeiro a lista e
 * nunca o resumo. Sao duas perguntas diferentes — "como esta o dia" e "o que tenho a
 * seguir" — e cada uma tem agora o seu ecra.
 *
 * O que aqui esta e o que se decide num relance: quanto se espera receber, quantos
 * pedidos estao a expirar, o que vem a seguir e onde ha buracos.
 */
export default async function PainelPage() {
  const { professionalId } = await requireProfessional()
  const sql = db()

  const timezone = await professionalTimezone(sql, professionalId)
  const today = civilDateOf(Date.now(), timezone)

  const [day, services, pending, completenessInput, activation] = await Promise.all([
    loadAgendaDay(sql, professionalId, today),
    listServices(sql, professionalId),
    listPendingRequests(sql, professionalId),
    loadCompletenessInput(sql, professionalId),
    sql<{ published: boolean; appointments: number; from_link: number; client_records: number }[]>`
      SELECT (p.published_at IS NOT NULL) AS published,
             (SELECT count(*)::int FROM appointments a WHERE a.professional_id = p.id) AS appointments,
             (SELECT count(*)::int FROM appointments a
               WHERE a.professional_id = p.id AND a.source = 'direct_link') AS from_link,
             (SELECT count(*)::int FROM client_records cr WHERE cr.professional_id = p.id)
               AS client_records
        FROM professionals p WHERE p.id = ${professionalId}
    `,
  ])

  // §13.8: a lista de ativacao vive aqui, e desaparece quando cumpriu o seu papel.
  const activationInput = {
    completeness: computeCompleteness(completenessInput),
    published: activation[0]?.published ?? false,
    hasServices: services.some((s) => s.active),
    appointments: activation[0]?.appointments ?? 0,
    bookingsFromLink: activation[0]?.from_link ?? 0,
    clientRecords: activation[0]?.client_records ?? 0,
  }

  const counted = day.appointments.filter((a) =>
    ['confirmed', 'in_progress', 'completed'].includes(a.status),
  )
  const expected = counted.reduce((sum, a) => sum + a.totalCents, 0)

  const now = Date.now()

  /**
   * "A seguir" e o que ainda esta por acontecer.
   *
   * Nao basta olhar para a hora de fim: uma marcacao concluida as 15:00 continuava a
   * aparecer como a proxima ate as 16:00, com o rotulo "Concluida" ao lado. O que decide
   * e o ESTADO — o que ja foi tratado saiu da lista, tenha a hora que tiver.
   */
  const settled = new Set([
    'completed',
    'no_show',
    'declined',
    'expired',
    'cancelled_by_client',
    'cancelled_by_professional',
  ])
  const next = day.appointments.find(
    (a) => a.endsAt.getTime() > now && !settled.has(a.status),
  )

  /**
   * Buracos que ainda se conseguem preencher.
   *
   * Cortados no instante actual, e nao apenas filtrados: um intervalo das 14:30 as 16:15
   * anunciado as 16:00 promete uma hora e meia que ja nao existe. O que sobra e o que
   * resta dele.
   */
  const freeAhead = day.free
    .filter((interval) => interval.to > now)
    .map((interval) => ({ from: Math.max(interval.from, now), to: interval.to }))
    // Menos de cinco minutos nao e um buraco, e um arredondamento.
    .filter((interval) => interval.to - interval.from >= 5 * 60_000)

  return (
    <>
      <PageHeader
        title="Hoje"
        description={formatLongDate(today)}
        action={
          <Link
            href={`/painel/agenda?dia=${today}` as Route}
            className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
          >
            Ver a agenda
          </Link>
        }
      />

      {shouldShowTasks(activationInput) && <TaskList tasks={activationTasks(activationInput)} />}

      {/*
        Os pedidos por responder vem primeiro, e nao entre os numeros. Um pedido expira
        sozinho (RN-063): e a unica coisa neste ecra que se perde por nao se olhar.
      */}
      {pending.length > 0 && (
        <Link
          href="/painel/pedidos"
          className="mb-6 flex items-center justify-between gap-4 rounded-[--radius-card] border border-warn bg-warn-soft px-5 py-4 transition-colors hover:border-brand"
        >
          <span>
            <span className="font-medium">
              {pending.length} pedido{pending.length > 1 ? 's' : ''} a aguardar resposta
            </span>
            <span className="mt-0.5 block text-sm text-ink-soft">
              O horario fica reservado enquanto decide, e liberta-se sozinho se o prazo passar.
            </span>
          </span>
          <span className="shrink-0 text-sm font-medium text-brand">Responder</span>
        </Link>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Atendimentos hoje" value={String(counted.length)} />
        <Stat label="Previsto" value={formatEuros(expected)} />
        <Stat
          label="Tempo livre"
          value={freeAhead.length === 0 ? '—' : `${freeAhead.length} intervalo(s)`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <h2 className="text-sm font-semibold">A seguir</h2>
          {next ? (
            <div className="mt-3">
              <p className="text-2xl font-semibold tabular-nums">
                {formatWallTime(next.startsAt.getTime(), timezone)}
                <span className="text-ink-faint"> – </span>
                {formatWallTime(next.endsAt.getTime(), timezone)}
              </p>
              <p className="mt-1">
                <Link
                  href={`/painel/agenda/${next.id}` as Route}
                  className="font-medium underline decoration-line-strong underline-offset-2"
                >
                  {next.clientName}
                </Link>
                <span className="text-ink-soft"> · {next.serviceName}</span>
              </p>
              <p className="mt-2">
                <Badge tone={statusOf(next.status).tone}>{statusOf(next.status).label}</Badge>
              </p>
            </div>
          ) : day.workingWindows.length === 0 ? (
            <p className="mt-3 text-sm text-ink-soft">
              Hoje nao e dia de trabalho.{' '}
              <Link href="/painel/horarios" className="text-brand underline">
                Ver horario da semana
              </Link>
            </p>
          ) : (
            <p className="mt-3 text-sm text-ink-soft">
              Nada mais marcado para hoje. Os horarios livres continuam a ser oferecidos.
            </p>
          )}
        </Card>

        <aside className="space-y-4">
          {freeAhead.length > 0 && (
            <Card>
              <h2 className="text-sm font-semibold">Ainda livre hoje</h2>
              <ul className="mt-2 space-y-1 text-sm text-ink-soft tabular-nums">
                {freeAhead.map((interval) => (
                  <li key={interval.from}>
                    {formatWallTime(interval.from, timezone)}–{formatWallTime(interval.to, timezone)}
                  </li>
                ))}
              </ul>
              <Link
                href={`/painel/agenda/nova?dia=${today}` as Route}
                className="mt-3 inline-block text-sm font-medium text-brand underline"
              >
                Marcar alguem
              </Link>
            </Card>
          )}

          {services.filter((s) => s.active).length === 0 && (
            <EmptyState
              title="Sem servicos activos"
              reason="Sem servicos nao ha nada para marcar, nem no seu link nem na busca."
              action={
                <Link href="/painel/servicos/novo" className="text-sm font-medium text-brand underline">
                  Criar um servico
                </Link>
              }
            />
          )}
        </aside>
      </div>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </Card>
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
