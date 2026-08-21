/**
 * P1 e P9 — Dashboard e relatorios (E-12).
 *
 * "Previsto" e o que ainda pode acontecer; "realizado" e o que aconteceu. Sao colunas
 * separadas de proposito: misturá-las faria o profissional planear com dinheiro que
 * ainda pode ser cancelado.
 */
import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { professionalTimezone } from '@/server/agenda/queries'
import { loadPeriodReport, loadToday } from '@/server/reports/queries'
import { loadAvailableNowState } from '@/server/marketplace/available-now'
import { addCivilDays, civilDateOf } from '@/core/time/zone'
import { formatShortDateTime } from '@/server/notifications/format'
import { Badge, Card, EmptyState, PageHeader, formatEuros, formatMinutes } from '@/ui/index'
import { AvailableNowControl } from './available-now'

export const metadata: Metadata = { title: 'Relatorios' }
export const dynamic = 'force-dynamic'

const PERIODS = [
  { value: '7', label: 'Ultimos 7 dias' },
  { value: '30', label: 'Ultimos 30 dias' },
  { value: '90', label: 'Ultimos 90 dias' },
] as const

const SOURCE_LABEL: Record<string, string> = {
  marketplace: 'Marketplace',
  direct_link: 'Link direto',
  manual: 'Criadas por si',
  repeat: 'Clientes que voltaram',
}

export default async function RelatoriosPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>
}) {
  const { professionalId } = await requireProfessional('/painel/relatorios')
  const query = await searchParams
  const sql = db()

  const timezone = await professionalTimezone(sql, professionalId)
  const days = Number(query.periodo ?? 30)
  const to = civilDateOf(Date.now(), timezone)
  const from = addCivilDays(to, -(Number.isFinite(days) ? days : 30) + 1)

  const [today, report, availableNow] = await Promise.all([
    loadToday(sql, professionalId, timezone),
    loadPeriodReport(sql, professionalId, timezone, from, to),
    loadAvailableNowState(sql, professionalId),
  ])

  const totalBySource = report.bySource.reduce((sum, row) => sum + row.count, 0)

  return (
    <>
      <PageHeader title="Hoje e o balanco" description="Os mesmos numeros que a agenda, somados." />

      {/* P1.5 — pendentes de accao, primeiro que tudo. */}
      {(today.pendingRequests > 0 || today.unansweredReviews > 0) && (
        <Card className="mb-6 border-warn/40 bg-warn-soft/40">
          <p className="text-sm font-medium">A precisar de si</p>
          <ul className="mt-2 space-y-1 text-sm">
            {today.pendingRequests > 0 && (
              <li>
                <Link href="/painel" className="text-brand underline">
                  {today.pendingRequests} pedido(s) a aguardar resposta
                </Link>
              </li>
            )}
            {today.unansweredReviews > 0 && (
              <li>
                <Link href="/painel/avaliacoes" className="text-brand underline">
                  {today.unansweredReviews} avaliacao(oes) por responder
                </Link>
              </li>
            )}
          </ul>
        </Card>
      )}

      <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Atendimentos hoje" value={String(today.appointments)} />
        <Tile label="Previsto hoje" value={formatEuros(today.expectedCents)} />
        <Tile label="Clientes novas hoje" value={String(today.newClients)} />
        <Tile label="Tempo livre hoje" value={formatMinutes(today.freeSlots)} />
      </section>

      {/* P1.2 — proximo atendimento em destaque. */}
      {today.next && (
        <Card className="mb-6">
          <p className="text-sm text-ink-soft">A seguir</p>
          <p className="mt-1 font-medium">
            {formatShortDateTime(today.next.startsAt, timezone)} · {today.next.clientName} ·{' '}
            {today.next.serviceName}
          </p>
          <Link href="/painel" className="mt-2 inline-block text-sm text-brand underline">
            Ver na agenda
          </Link>
        </Card>
      )}

      {/* E-17 — a vaga livre e o gatilho natural para o "disponivel agora". */}
      <Card className="mb-8">
        <AvailableNowControl
          active={availableNow.active}
          endsAt={availableNow.endsAt}
          remaining={availableNow.remainingThisWeek}
          freeMinutesToday={today.freeSlots}
        />
      </Card>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold tracking-wide text-ink-faint uppercase">Balanco</h2>
        <nav className="flex gap-2 text-sm">
          {PERIODS.map((period) => (
            <Link
              key={period.value}
              href={`/painel/relatorios?periodo=${period.value}` as Route}
              className={
                'rounded-lg px-3 py-1.5 ' +
                ((query.periodo ?? '30') === period.value
                  ? 'bg-brand-soft text-brand-strong'
                  : 'text-ink-soft hover:text-ink')
              }
            >
              {period.label}
            </Link>
          ))}
        </nav>
      </div>

      <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Realizado" value={formatEuros(report.realizedCents)} hint={`${report.completed} concluidos`} />
        <Tile label="Previsto" value={formatEuros(report.expectedCents)} hint="ainda por acontecer" />
        <Tile label="Ocupacao" value={`${report.occupancyRate}%`} hint="do horario disponivel" />
        <Tile
          label="Clientes"
          value={`${report.newClients} novas`}
          hint={`${report.returningClients} recorrentes`}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          {/* P1.4 e RN-096 — a origem, com o criterio explicado. */}
          <h3 className="text-sm font-semibold">Origem das marcacoes</h3>
          <p className="mt-1 mb-3 text-xs text-ink-faint">
            Determinada pelo servidor a partir de como a cliente chegou ao seu perfil.
          </p>

          {report.bySource.length === 0 ? (
            <p className="text-sm text-ink-faint">Sem marcacoes neste periodo.</p>
          ) : (
            <ul className="space-y-2">
              {report.bySource.map((row) => (
                <li key={row.source} className="text-sm">
                  <div className="flex justify-between gap-3">
                    <span>{SOURCE_LABEL[row.source] ?? row.source}</span>
                    <span className="text-ink-soft tabular-nums">
                      {row.count} · {formatEuros(row.cents)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full bg-brand"
                      style={{ width: `${totalBySource ? (row.count / totalBySource) * 100 : 0}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className="text-sm font-semibold">Por servico</h3>
          {report.byService.length === 0 ? (
            <p className="mt-3 text-sm text-ink-faint">Sem marcacoes neste periodo.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {report.byService.map((row) => (
                <li key={row.name} className="flex flex-wrap justify-between gap-2">
                  <span>{row.name}</span>
                  <span className="text-ink-soft tabular-nums">
                    {row.count} · {formatEuros(row.cents)} · {formatMinutes(row.minutes)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className="text-sm font-semibold">Cancelamentos e faltas</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <Row label="Cancelamentos" value={String(report.cancellations)} />
            <Row
              label="Dos quais tardios"
              value={String(report.lateCancellations)}
              hint="fora da janela livre"
            />
            <Row label="Nao compareceram" value={String(report.noShows)} />
          </dl>
          {report.appointments > 0 && (
            <p className="mt-3 text-xs text-ink-faint">
              {Math.round((report.cancellations / report.appointments) * 100)}% das marcacoes do
              periodo.
            </p>
          )}
        </Card>

        <Card>
          <h3 className="text-sm font-semibold">Exportar</h3>
          <p className="mt-1 mb-3 text-sm text-ink-soft">
            A exportacao em CSV chega com o plano Pro (doc 03, P9.6).
          </p>
          <EmptyState title="Ainda nao disponivel" />
        </Card>
      </div>
    </>
  )
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-faint">{hint}</p>}
    </Card>
  )
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>
        {label}
        {hint && <span className="block text-xs text-ink-faint">{hint}</span>}
      </dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  )
}
