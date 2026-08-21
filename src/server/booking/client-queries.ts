/**
 * Area do cliente (doc 03, M4 · doc 06, C-09 a C-11).
 *
 * A autorizacao vive nas proprias consultas: uma marcacao so e devolvida a quem e o
 * seu cliente. O codigo publico (RN-067) serve para suporte e para o URL ser legivel,
 * nunca como credencial — quem o adivinhar continua a nao ver nada.
 */
import type { Db } from '@/db/client'

export interface ClientAppointment {
  id: string
  code: string
  status: string
  source: string
  mode: string
  startsAt: Date
  endsAt: Date
  priceCents: number
  travelFeeCents: number
  totalCents: number
  serviceName: string
  serviceId: string | null
  durationMin: number
  notesClient: string | null
  cancellationReason: string | null
  approvalDeadlineAt: Date | null
  rescheduleCount: number
  professionalId: string
  professionalName: string
  professionalSlug: string
  timezone: string
  cancellationWindowHours: number
  cancellationPolicyText: string | null
  locationLine: string | null
}

const SELECT_APPOINTMENT = `
  SELECT a.id, a.code, a.status::text AS status, a.source::text AS source, a.mode::text AS mode,
         a.starts_at, a.ends_at, a.price_cents, a.travel_fee_cents, a.total_cents,
         COALESCE(a.snapshot ->> 'service_name', 'Servico') AS service_name,
         a.service_id,
         COALESCE((a.snapshot ->> 'duration_min')::int,
                  (EXTRACT(EPOCH FROM (a.ends_at - a.starts_at)) / 60)::int) AS duration_min,
         a.notes_client, a.cancellation_reason, a.approval_deadline_at, a.reschedule_count,
         p.id AS professional_id, p.display_name AS professional_name, p.slug AS professional_slug,
         p.timezone, p.cancellation_window_hours, p.cancellation_policy_text,
         CASE
           WHEN l.id IS NULL THEN NULL
           ELSE concat_ws(', ', l.label, l.address_line1, concat_ws(' ', l.postal_code, l.city))
         END AS location_line
    FROM appointments a
    JOIN professionals p ON p.id = a.professional_id
    LEFT JOIN locations l ON l.id = COALESCE(a.location_id, p.primary_location_id)
`

interface Row {
  id: string
  code: string
  status: string
  source: string
  mode: string
  starts_at: Date
  ends_at: Date
  price_cents: number
  travel_fee_cents: number
  total_cents: number
  service_name: string
  service_id: string | null
  duration_min: number
  notes_client: string | null
  cancellation_reason: string | null
  approval_deadline_at: Date | null
  reschedule_count: number
  professional_id: string
  professional_name: string
  professional_slug: string
  timezone: string
  cancellation_window_hours: number
  cancellation_policy_text: string | null
  location_line: string | null
}

function toAppointment(row: Row): ClientAppointment {
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    source: row.source,
    mode: row.mode,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    priceCents: row.price_cents,
    travelFeeCents: row.travel_fee_cents,
    totalCents: row.total_cents,
    serviceName: row.service_name,
    serviceId: row.service_id,
    durationMin: row.duration_min,
    notesClient: row.notes_client,
    cancellationReason: row.cancellation_reason,
    approvalDeadlineAt: row.approval_deadline_at,
    rescheduleCount: row.reschedule_count,
    professionalId: row.professional_id,
    professionalName: row.professional_name,
    professionalSlug: row.professional_slug,
    timezone: row.timezone,
    cancellationWindowHours: row.cancellation_window_hours,
    cancellationPolicyText: row.cancellation_policy_text,
    locationLine: row.location_line,
  }
}

/** RN-041: estados que ainda ocupam agenda, e por isso ainda estao por acontecer. */
const UPCOMING_STATUSES = ['requested', 'confirmed', 'in_progress']

export interface ClientAppointments {
  upcoming: ClientAppointment[]
  past: ClientAppointment[]
}

export async function listClientAppointments(
  sql: Db,
  clientUserId: string,
  now = Date.now(),
): Promise<ClientAppointments> {
  const rows = await sql<Row[]>`
    ${sql.unsafe(SELECT_APPOINTMENT)}
     WHERE a.client_user_id = ${clientUserId}
     ORDER BY a.starts_at DESC
     LIMIT 200
  `

  const all = rows.map(toAppointment)
  const isUpcoming = (a: ClientAppointment) =>
    UPCOMING_STATUSES.includes(a.status) && a.endsAt.getTime() >= now

  return {
    upcoming: all.filter(isUpcoming).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
    past: all.filter((a) => !isUpcoming(a)),
  }
}

export async function loadClientAppointment(
  sql: Db,
  clientUserId: string,
  code: string,
): Promise<ClientAppointment | null> {
  const [row] = await sql<Row[]>`
    ${sql.unsafe(SELECT_APPOINTMENT)}
     WHERE a.code = ${code} AND a.client_user_id = ${clientUserId}
     LIMIT 1
  `
  return row ? toAppointment(row) : null
}

export interface CancellationTerms {
  /** Dentro da janela livre definida pelo profissional (RN-080). */
  withinFreeWindow: boolean
  hoursUntilStart: number
  /** RN-083: no maximo 2 remarcacoes. */
  canReschedule: boolean
  canCancel: boolean
}

/**
 * O que o cliente ainda pode fazer com esta marcacao.
 *
 * RN-081: fora da janela o cancelamento continua possivel — nao ha retencao de valor no
 * MVP — mas o aviso tem de ser explicito e o cancelamento fica registado como tardio.
 */
export function cancellationTerms(
  appointment: ClientAppointment,
  now = Date.now(),
): CancellationTerms {
  const hoursUntilStart = (appointment.startsAt.getTime() - now) / 3_600_000
  const active = UPCOMING_STATUSES.includes(appointment.status)

  return {
    withinFreeWindow: hoursUntilStart >= appointment.cancellationWindowHours,
    hoursUntilStart,
    canCancel: active && appointment.startsAt.getTime() > now,
    canReschedule:
      active &&
      appointment.startsAt.getTime() > now &&
      appointment.rescheduleCount < 2 &&
      appointment.status !== 'in_progress',
  }
}
