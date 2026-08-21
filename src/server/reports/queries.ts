/**
 * Dashboard e relatorios do profissional (E-12, doc 03 P1 e P9).
 *
 * Os numeros vem todos das mesmas tabelas que a agenda: nao ha copia nem agregado
 * paralelo. Um relatorio que discorde da agenda destroi a confianca nos dois.
 *
 * "Faturacao prevista" conta o que ainda pode acontecer; "realizada" conta o que
 * aconteceu. Misturar as duas — que e o erro comum — faz o profissional planear com
 * dinheiro que ainda pode ser cancelado.
 */
import type { Db } from '@/db/client'
import { startOfCivilDay, addCivilDays, civilDateOf, type CivilDate } from '@/core/time/zone'

export interface TodaySummary {
  appointments: number
  expectedCents: number
  newClients: number
  freeSlots: number
  pendingRequests: number
  unansweredReviews: number
  next: {
    code: string
    clientName: string
    serviceName: string
    startsAt: Date
    status: string
  } | null
}

export async function loadToday(
  sql: Db,
  professionalId: string,
  timezone: string,
  now = Date.now(),
): Promise<TodaySummary> {
  const today = civilDateOf(now, timezone)
  const dayStart = new Date(startOfCivilDay(today, timezone))
  const dayEnd = new Date(startOfCivilDay(addCivilDays(today, 1), timezone))

  const [row] = await sql<
    {
      appointments: number
      expected_cents: number
      new_clients: number
      pending_requests: number
      unanswered_reviews: number
    }[]
  >`
    SELECT
      count(*) FILTER (WHERE a.status::text IN ('requested','confirmed','in_progress','completed'))::int
        AS appointments,
      COALESCE(sum(a.total_cents) FILTER (
        WHERE a.status::text IN ('confirmed','in_progress','completed')), 0)::int AS expected_cents,
      count(DISTINCT a.client_record_id) FILTER (
        WHERE cr.created_at >= ${dayStart})::int AS new_clients,
      (SELECT count(*)::int FROM appointments p
        WHERE p.professional_id = ${professionalId} AND p.status = 'requested') AS pending_requests,
      (SELECT count(*)::int FROM reviews r
        WHERE r.professional_id = ${professionalId} AND r.status = 'published'
          AND r.reply_text IS NULL) AS unanswered_reviews
      FROM appointments a
      JOIN client_records cr ON cr.id = a.client_record_id
     WHERE a.professional_id = ${professionalId}
       AND a.starts_at >= ${dayStart} AND a.starts_at < ${dayEnd}
  `

  const [next] = await sql<
    { code: string; client_name: string; service_name: string; starts_at: Date; status: string }[]
  >`
    SELECT a.code, cr.name AS client_name,
           COALESCE(a.snapshot ->> 'service_name', 'Servico') AS service_name,
           a.starts_at, a.status::text AS status
      FROM appointments a JOIN client_records cr ON cr.id = a.client_record_id
     WHERE a.professional_id = ${professionalId}
       AND a.status::text IN ('requested', 'confirmed', 'in_progress')
       AND a.ends_at >= ${new Date(now)}
     ORDER BY a.starts_at
     LIMIT 1
  `

  const [free] = await sql<{ free: number }[]>`
    SELECT COALESCE(sum(free_minutes), 0)::int AS free
      FROM availability_day_index
     WHERE professional_id = ${professionalId} AND date = ${today}::date
  `

  return {
    appointments: row?.appointments ?? 0,
    expectedCents: row?.expected_cents ?? 0,
    newClients: row?.new_clients ?? 0,
    freeSlots: free?.free ?? 0,
    pendingRequests: row?.pending_requests ?? 0,
    unansweredReviews: row?.unanswered_reviews ?? 0,
    next: next
      ? {
          code: next.code,
          clientName: next.client_name,
          serviceName: next.service_name,
          startsAt: next.starts_at,
          status: next.status,
        }
      : null,
  }
}

export interface PeriodReport {
  from: CivilDate
  to: CivilDate
  appointments: number
  completed: number
  /** O que ainda pode acontecer: confirmado mas por realizar. */
  expectedCents: number
  /** O que aconteceu mesmo. */
  realizedCents: number
  newClients: number
  returningClients: number
  cancellations: number
  lateCancellations: number
  noShows: number
  /** Minutos ocupados sobre minutos de horario disponivel. */
  occupancyRate: number
  bySource: { source: string; count: number; cents: number }[]
  byService: { name: string; count: number; cents: number; minutes: number }[]
}

export async function loadPeriodReport(
  sql: Db,
  professionalId: string,
  timezone: string,
  from: CivilDate,
  to: CivilDate,
): Promise<PeriodReport> {
  const start = new Date(startOfCivilDay(from, timezone))
  const end = new Date(startOfCivilDay(addCivilDays(to, 1), timezone))

  const [totals] = await sql<
    {
      appointments: number
      completed: number
      expected_cents: number
      realized_cents: number
      cancellations: number
      late_cancellations: number
      no_shows: number
      busy_minutes: number
    }[]
  >`
    SELECT
      count(*)::int AS appointments,
      count(*) FILTER (WHERE status = 'completed')::int AS completed,
      COALESCE(sum(total_cents) FILTER (
        WHERE status::text IN ('requested','confirmed','in_progress')), 0)::int AS expected_cents,
      COALESCE(sum(total_cents) FILTER (WHERE status = 'completed'), 0)::int AS realized_cents,
      count(*) FILTER (
        WHERE status::text IN ('cancelled_by_client','cancelled_by_professional'))::int AS cancellations,
      -- RN-081: cancelamento tardio fica marcado no evento.
      (SELECT count(*)::int FROM appointment_events e
         JOIN appointments a2 ON a2.id = e.appointment_id
        WHERE a2.professional_id = ${professionalId}
          AND a2.starts_at >= ${start} AND a2.starts_at < ${end}
          AND e.type = 'cancelled' AND (e.payload ->> 'late')::boolean) AS late_cancellations,
      count(*) FILTER (WHERE status = 'no_show')::int AS no_shows,
      COALESCE(sum(
        EXTRACT(EPOCH FROM (blocked_ends_at - blocked_starts_at)) / 60
      ) FILTER (WHERE status::text IN ('confirmed','in_progress','completed')), 0)::int AS busy_minutes
      FROM appointments
     WHERE professional_id = ${professionalId} AND starts_at >= ${start} AND starts_at < ${end}
  `

  const [clients] = await sql<{ new_clients: number; returning_clients: number }[]>`
    SELECT
      count(*) FILTER (WHERE first_at >= ${start})::int AS new_clients,
      count(*) FILTER (WHERE first_at < ${start})::int AS returning_clients
      FROM (
        SELECT a.client_record_id,
               (SELECT min(a2.starts_at) FROM appointments a2
                 WHERE a2.client_record_id = a.client_record_id) AS first_at
          FROM appointments a
         WHERE a.professional_id = ${professionalId}
           AND a.starts_at >= ${start} AND a.starts_at < ${end}
         GROUP BY a.client_record_id
      ) periodo
  `

  const bySource = await sql<{ source: string; count: number; cents: number }[]>`
    SELECT source::text AS source, count(*)::int AS count,
           COALESCE(sum(total_cents) FILTER (WHERE status = 'completed'), 0)::int AS cents
      FROM appointments
     WHERE professional_id = ${professionalId} AND starts_at >= ${start} AND starts_at < ${end}
     GROUP BY source ORDER BY count DESC
  `

  const byService = await sql<{ name: string; count: number; cents: number; minutes: number }[]>`
    SELECT COALESCE(snapshot ->> 'service_name', 'Servico') AS name,
           count(*)::int AS count,
           COALESCE(sum(total_cents) FILTER (WHERE status = 'completed'), 0)::int AS cents,
           COALESCE(sum(EXTRACT(EPOCH FROM (ends_at - starts_at)) / 60), 0)::int AS minutes
      FROM appointments
     WHERE professional_id = ${professionalId} AND starts_at >= ${start} AND starts_at < ${end}
     GROUP BY 1 ORDER BY count DESC
  `

  // Ocupacao: minutos ocupados sobre minutos de horario. Usa o indice de dias, que ja
  // conhece o horario real de cada dia, incluindo excecoes e ausencias.
  const [capacity] = await sql<{ free_minutes: number }[]>`
    SELECT COALESCE(sum(free_minutes), 0)::int AS free_minutes
      FROM availability_day_index
     WHERE professional_id = ${professionalId}
       AND date BETWEEN ${from}::date AND ${to}::date
  `

  const busy = totals?.busy_minutes ?? 0
  const free = capacity?.free_minutes ?? 0
  const total = busy + free

  return {
    from,
    to,
    appointments: totals?.appointments ?? 0,
    completed: totals?.completed ?? 0,
    expectedCents: totals?.expected_cents ?? 0,
    realizedCents: totals?.realized_cents ?? 0,
    newClients: clients?.new_clients ?? 0,
    returningClients: clients?.returning_clients ?? 0,
    cancellations: totals?.cancellations ?? 0,
    lateCancellations: totals?.late_cancellations ?? 0,
    noShows: totals?.no_shows ?? 0,
    occupancyRate: total > 0 ? Math.round((busy / total) * 100) : 0,
    bySource,
    byService,
  }
}
