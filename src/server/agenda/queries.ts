/**
 * Leituras do painel do profissional (doc 03, P1 a P5).
 *
 * Consultas explicitas em vez de um ORM generico: o que a agenda mostra e o que o
 * profissional confia, e a forma da consulta e parte da decisao de produto.
 */
import type { Db, Queryable } from '@/db/client'
import type { Interval } from '@/core/time/interval'
import { getFreeIntervals } from '@/core/availability/engine'
import { civilDateOf, startOfCivilDay, type CivilDate } from '@/core/time/zone'
import { expandWorkingWindows } from '@/core/availability/schedule'
import { loadScheduleSnapshot } from '@/server/availability/repository'

export interface AgendaAppointment {
  id: string
  code: string
  status: string
  source: string
  mode: string
  startsAt: Date
  endsAt: Date
  blockedStartsAt: Date
  blockedEndsAt: Date
  priceCents: number
  totalCents: number
  serviceName: string
  clientName: string
  clientPhone: string | null
  clientRecordId: string
  notesClient: string | null
  approvalDeadlineAt: Date | null
}

export interface AgendaBlock {
  id: string
  type: string
  startsAt: Date
  endsAt: Date
  reason: string | null
}

export interface AgendaDay {
  date: CivilDate
  timezone: string
  appointments: AgendaAppointment[]
  blocks: AgendaBlock[]
  /** Tempo livre bruto, para desenhar os espacos e sugerir encaixes. */
  free: Interval[]
  /** Vazio significa dia sem horario definido. */
  workingWindows: Interval[]
}

export async function professionalTimezone(sql: Queryable, professionalId: string): Promise<string> {
  const [row] = await sql<{ timezone: string }[]>`
    SELECT timezone FROM professionals WHERE id = ${professionalId}
  `
  return row?.timezone ?? 'Europe/Lisbon'
}

/**
 * As colunas de uma marcacao, escritas uma vez.
 *
 * Tres ecras leem a mesma marcacao — a agenda do dia, os pedidos e o detalhe. Repetir a
 * lista tres vezes garantia que um campo novo chegasse a dois deles e faltasse no
 * terceiro, sem erro nenhum a assinala-lo.
 */
interface AppointmentRow {
  id: string
  code: string
  status: string
  source: string
  mode: string
  starts_at: Date
  ends_at: Date
  blocked_starts_at: Date
  blocked_ends_at: Date
  price_cents: number
  total_cents: number
  service_name: string
  client_name: string
  client_phone: string | null
  client_record_id: string
  notes_client: string | null
  approval_deadline_at: Date | null
}

function appointmentSelect(sql: Db) {
  return sql`
    SELECT a.id, a.code, a.status::text AS status, a.source::text AS source, a.mode::text AS mode,
           a.starts_at, a.ends_at, a.blocked_starts_at, a.blocked_ends_at,
           a.price_cents, a.total_cents,
           COALESCE(a.snapshot ->> 'service_name', 'Servico') AS service_name,
           cr.name AS client_name, cr.phone AS client_phone, cr.id AS client_record_id,
           a.notes_client, a.approval_deadline_at
      FROM appointments a
      JOIN client_records cr ON cr.id = a.client_record_id
  `
}

function toAgendaAppointment(row: AppointmentRow): AgendaAppointment {
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    source: row.source,
    mode: row.mode,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    blockedStartsAt: row.blocked_starts_at,
    blockedEndsAt: row.blocked_ends_at,
    priceCents: row.price_cents,
    totalCents: row.total_cents,
    serviceName: row.service_name,
    clientName: row.client_name,
    clientPhone: row.client_phone,
    clientRecordId: row.client_record_id,
    notesClient: row.notes_client,
    approvalDeadlineAt: row.approval_deadline_at,
  }
}

export async function loadAgendaDay(
  sql: Db,
  professionalId: string,
  date: CivilDate,
  now = Date.now(),
): Promise<AgendaDay> {
  const timezone = await professionalTimezone(sql, professionalId)
  const dayStart = startOfCivilDay(date, timezone)
  // Ate ao inicio do dia seguinte, mais folga para turnos que atravessam a meia-noite.
  const dayEnd = startOfCivilDay(nextDate(date), timezone)

  const appointments = await sql<
    {
      id: string
      code: string
      status: string
      source: string
      mode: string
      starts_at: Date
      ends_at: Date
      blocked_starts_at: Date
      blocked_ends_at: Date
      price_cents: number
      total_cents: number
      service_name: string
      client_name: string
      client_phone: string | null
      client_record_id: string
      notes_client: string | null
      approval_deadline_at: Date | null
    }[]
  >`
    SELECT a.id, a.code, a.status::text AS status, a.source::text AS source, a.mode::text AS mode,
           a.starts_at, a.ends_at, a.blocked_starts_at, a.blocked_ends_at,
           a.price_cents, a.total_cents,
           COALESCE(a.snapshot ->> 'service_name', 'Servico') AS service_name,
           cr.name AS client_name, cr.phone AS client_phone, cr.id AS client_record_id,
           a.notes_client, a.approval_deadline_at
      FROM appointments a
      JOIN client_records cr ON cr.id = a.client_record_id
     WHERE a.professional_id = ${professionalId}
       AND a.starts_at >= ${new Date(dayStart)}
       AND a.starts_at < ${new Date(dayEnd)}
     ORDER BY a.starts_at
  `

  const blocks = await sql<
    { id: string; type: string; starts_at: Date; ends_at: Date; reason: string | null }[]
  >`
    SELECT id, type::text AS type, starts_at, ends_at, reason
      FROM time_off
     WHERE professional_id = ${professionalId}
       AND tstzrange(starts_at, ends_at) && tstzrange(${new Date(dayStart)}, ${new Date(dayEnd)})
     ORDER BY starts_at
  `

  const snapshot = await loadScheduleSnapshot(sql, professionalId, date, date)
  const free = getFreeIntervals(snapshot, { from: date, to: date }, { now })
  const workingWindows = expandWorkingWindows(
    date,
    timezone,
    snapshot.workingHours,
    snapshot.exceptions,
  ).windows

  return {
    date,
    timezone,
    appointments: appointments.map((a) => ({
      id: a.id,
      code: a.code,
      status: a.status,
      source: a.source,
      mode: a.mode,
      startsAt: a.starts_at,
      endsAt: a.ends_at,
      blockedStartsAt: a.blocked_starts_at,
      blockedEndsAt: a.blocked_ends_at,
      priceCents: a.price_cents,
      totalCents: a.total_cents,
      serviceName: a.service_name,
      clientName: a.client_name,
      clientPhone: a.client_phone,
      clientRecordId: a.client_record_id,
      notesClient: a.notes_client,
      approvalDeadlineAt: a.approval_deadline_at,
    })),
    blocks: blocks.map((b) => ({
      id: b.id,
      type: b.type,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      reason: b.reason,
    })),
    free,
    workingWindows,
  }
}

export function nextDate(date: CivilDate): CivilDate {
  return civilDateOf(Date.parse(`${date}T12:00:00Z`) + 86_400_000, 'UTC')
}

export function previousDate(date: CivilDate): CivilDate {
  return civilDateOf(Date.parse(`${date}T12:00:00Z`) - 86_400_000, 'UTC')
}

export interface ServiceSummary {
  id: string
  name: string
  durationMin: number
  bufferBeforeMin: number | null
  bufferAfterMin: number | null
  priceType: string
  priceCents: number | null
  modes: string[]
  active: boolean
  /** Marcacoes futuras: bloqueia a eliminacao (RN-030). */
  futureAppointments: number
}

export async function listServices(sql: Db, professionalId: string): Promise<ServiceSummary[]> {
  const rows = await sql<
    {
      id: string
      name: string
      duration_min: number
      buffer_before_min: number | null
      buffer_after_min: number | null
      price_type: string
      price_cents: number | null
      modes: string[]
      active: boolean
      future_appointments: number
    }[]
  >`
    SELECT s.id, s.name, s.duration_min, s.buffer_before_min, s.buffer_after_min,
           s.price_type::text AS price_type, s.price_cents, s.modes::text[] AS modes, s.active,
           (
             SELECT count(*)::int FROM appointments a
              WHERE a.service_id = s.id
                AND a.starts_at >= now()
                AND a.status::text IN ('requested', 'confirmed', 'in_progress')
           ) AS future_appointments
      FROM services s
      JOIN professional_services ps ON ps.service_id = s.id
     WHERE ps.professional_id = ${professionalId}
     ORDER BY s.sort_order, s.name
  `

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    durationMin: r.duration_min,
    bufferBeforeMin: r.buffer_before_min,
    bufferAfterMin: r.buffer_after_min,
    priceType: r.price_type,
    priceCents: r.price_cents,
    modes: r.modes,
    active: r.active,
    futureAppointments: r.future_appointments,
  }))
}

export interface WorkingHourEntry {
  id: string
  weekday: number
  startTime: string
  endTime: string
}

export async function listWorkingHours(sql: Db, professionalId: string): Promise<WorkingHourEntry[]> {
  const rows = await sql<{ id: string; weekday: number; start_time: string; end_time: string }[]>`
    SELECT id, weekday, start_time::text, end_time::text
      FROM working_hours
     WHERE professional_id = ${professionalId}
     ORDER BY weekday, start_time
  `
  return rows.map((r) => ({
    id: r.id,
    weekday: r.weekday,
    startTime: r.start_time.slice(0, 5),
    endTime: r.end_time.slice(0, 5),
  }))
}

export interface ClientSummary {
  id: string
  name: string
  phone: string | null
  email: string | null
  stats: Record<string, unknown>
  notes: string | null
}

export async function listClients(sql: Db, professionalId: string): Promise<ClientSummary[]> {
  const rows = await sql<
    { id: string; name: string; phone: string | null; email: string | null; stats: Record<string, unknown>; notes: string | null }[]
  >`
    SELECT id, name, phone, email, stats, notes
      FROM client_records
     WHERE professional_id = ${professionalId}
     ORDER BY name
  `
  return rows
}

export async function loadClient(
  sql: Db,
  professionalId: string,
  clientRecordId: string,
): Promise<{ client: ClientSummary; history: AgendaAppointment[] } | null> {
  const [client] = await sql<ClientSummary[]>`
    SELECT id, name, phone, email, stats, notes
      FROM client_records
     WHERE id = ${clientRecordId} AND professional_id = ${professionalId}
  `
  if (!client) return null

  const history = await sql<
    {
      id: string
      code: string
      status: string
      source: string
      mode: string
      starts_at: Date
      ends_at: Date
      total_cents: number
      price_cents: number
      service_name: string
    }[]
  >`
    SELECT id, code, status::text AS status, source::text AS source, mode::text AS mode,
           starts_at, ends_at, total_cents, price_cents,
           COALESCE(snapshot ->> 'service_name', 'Servico') AS service_name
      FROM appointments
     WHERE client_record_id = ${clientRecordId}
     ORDER BY starts_at DESC
     LIMIT 100
  `

  return {
    client,
    history: history.map((h) => ({
      id: h.id,
      code: h.code,
      status: h.status,
      source: h.source,
      mode: h.mode,
      startsAt: h.starts_at,
      endsAt: h.ends_at,
      blockedStartsAt: h.starts_at,
      blockedEndsAt: h.ends_at,
      priceCents: h.price_cents,
      totalCents: h.total_cents,
      serviceName: h.service_name,
      clientName: client.name,
      clientPhone: client.phone,
      clientRecordId: client.id,
      notesClient: null,
      approvalDeadlineAt: null,
    })),
  }
}

/**
 * Pedidos a espera de resposta (P-06).
 *
 * Existem separados da agenda por uma razao concreta: um pedido para daqui a duas
 * semanas so aparecia a quem navegasse ate esse dia. Ficava invisivel, expirava sozinho
 * (RN-063) e o cliente levava com um "nao houve resposta" que ninguem escolheu dar.
 *
 * Ordenados pelo PRAZO e nao pela data do atendimento: o que urge nao e o atendimento
 * mais proximo, e a resposta que esta prestes a expirar.
 */
export async function listPendingRequests(
  sql: Db,
  professionalId: string,
): Promise<AgendaAppointment[]> {
  const rows = await sql<AppointmentRow[]>`
    ${appointmentSelect(sql)}
     WHERE a.professional_id = ${professionalId}
       AND a.status = 'requested'
     ORDER BY a.approval_deadline_at NULLS LAST, a.starts_at
  `
  return rows.map(toAgendaAppointment)
}

/** Uma marcacao, para o ecra de detalhe (P-04). */
export async function loadAppointment(
  sql: Db,
  professionalId: string,
  appointmentId: string,
): Promise<AgendaAppointment | null> {
  const [row] = await sql<AppointmentRow[]>`
    ${appointmentSelect(sql)}
     WHERE a.professional_id = ${professionalId} AND a.id = ${appointmentId}
  `
  return row ? toAgendaAppointment(row) : null
}

/** Quantos pedidos estao por responder. Alimenta o contador no menu. */
export async function countPendingRequests(sql: Db, professionalId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int FROM appointments
     WHERE professional_id = ${professionalId} AND status = 'requested'
  `
  return row?.count ?? 0
}

/**
 * Ausencias futuras: bloqueios, folgas e ferias (P-09).
 *
 * As passadas nao entram — sao ruido numa lista cuja unica pergunta e "o que e que me
 * vai tirar da agenda".
 */
export async function listUpcomingTimeOff(
  sql: Db,
  professionalId: string,
  now = Date.now(),
): Promise<AgendaBlock[]> {
  const rows = await sql<
    { id: string; type: string; starts_at: Date; ends_at: Date; reason: string | null }[]
  >`
    SELECT id, type::text AS type, starts_at, ends_at, reason
      FROM time_off
     WHERE professional_id = ${professionalId} AND ends_at >= ${new Date(now)}
     ORDER BY starts_at
     LIMIT 200
  `
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    reason: r.reason,
  }))
}
