/**
 * Carrega da base de dados o retrato de que o motor precisa.
 *
 * Uma unica consulta por tipo de obstaculo para todo o intervalo pedido, nunca por
 * dia (doc 12, fase 3 do algoritmo). O motor continua puro: nada aqui decide regras.
 */
import type { Queryable } from '@/db/client'
import type {
  AvailabilitySnapshot,
  OccupancyRow,
  ProfessionalSettings,
  ScheduleExceptionRow,
  ScheduleSnapshot,
  ServiceDefinition,
  ServiceMode,
  TimeOffRow,
  WorkingHourRow,
} from '@/core/availability/types'
import { BLOCKING_STATUSES } from '@/core/availability/types'
import { AvailabilityError } from '@/core/availability/errors'
import { startOfCivilDay, type CivilDate } from '@/core/time/zone'
import type { Interval } from '@/core/time/interval'

const MS_PER_DAY = 86_400_000

interface ProfessionalRow {
  id: string
  timezone: string
  status: ProfessionalSettings['status']
  booking_mode: 'auto' | 'approval'
  min_notice_minutes: number
  max_advance_days: number
  slot_granularity_min: number
  default_buffer_before_min: number
  default_buffer_after_min: number
  travel_radius_km: string | null
  travel_buffer_min: number
  buffers_within_working_hours: boolean
  availability_version: number
  primary_location_id: string | null
  base_lat: number | null
  base_lng: number | null
}

export interface LoadedProfessional {
  settings: ProfessionalSettings
  availabilityVersion: number
  primaryLocationId: string | null
}

export async function loadProfessional(sql: Queryable, professionalId: string): Promise<LoadedProfessional> {
  const [row] = await sql<ProfessionalRow[]>`
    SELECT p.id,
           p.timezone,
           p.status,
           p.booking_mode,
           p.min_notice_minutes,
           p.max_advance_days,
           p.slot_granularity_min,
           p.default_buffer_before_min,
           p.default_buffer_after_min,
           p.travel_radius_km,
           p.travel_buffer_min,
           p.buffers_within_working_hours,
           p.availability_version,
           p.primary_location_id,
           ST_Y(l.geo::geometry) AS base_lat,
           ST_X(l.geo::geometry) AS base_lng
      FROM professionals p
      LEFT JOIN locations l ON l.id = p.primary_location_id
     WHERE p.id = ${professionalId}
  `
  if (!row) throw new AvailabilityError('PROFESSIONAL_UNAVAILABLE', { professionalId })

  return {
    availabilityVersion: row.availability_version,
    primaryLocationId: row.primary_location_id,
    settings: {
      id: row.id,
      timezone: row.timezone,
      status: row.status,
      bookingMode: row.booking_mode,
      minNoticeMinutes: row.min_notice_minutes,
      maxAdvanceDays: row.max_advance_days,
      slotGranularityMin: row.slot_granularity_min,
      defaultBufferBeforeMin: row.default_buffer_before_min,
      defaultBufferAfterMin: row.default_buffer_after_min,
      travelRadiusKm: row.travel_radius_km === null ? null : Number(row.travel_radius_km),
      travelBufferMin: row.travel_buffer_min,
      buffersWithinWorkingHours: row.buffers_within_working_hours,
      baseGeo:
        row.base_lat !== null && row.base_lng !== null
          ? { lat: Number(row.base_lat), lng: Number(row.base_lng) }
          : null,
    },
  }
}

/**
 * Intervalo de consulta dos obstaculos.
 *
 * Um dia de folga de cada lado cobre turnos noturnos e o alargamento por deslocacao,
 * cujo efeito atravessa a fronteira do dia.
 */
export function querySpan(from: CivilDate, to: CivilDate, timezone: string): Interval {
  return {
    from: startOfCivilDay(from, timezone) - MS_PER_DAY,
    to: startOfCivilDay(to, timezone) + 2 * MS_PER_DAY,
  }
}

async function loadScheduleParts(
  sql: Queryable,
  professionalId: string,
  span: Interval,
): Promise<Pick<ScheduleSnapshot, 'workingHours' | 'exceptions' | 'timeOff' | 'occupancy'>> {
  const [hours, exceptions, off, appointments] = await Promise.all([
    sql<
      { weekday: number; start_time: string; end_time: string; location_id: string | null; effective_from: Date | null; effective_to: Date | null }[]
    >`
      SELECT weekday, start_time::text, end_time::text, location_id, effective_from, effective_to
        FROM working_hours
       WHERE professional_id = ${professionalId}
    `,
    sql<{ date: Date; is_closed: boolean; start_time: string | null; end_time: string | null; reason: string | null }[]>`
      SELECT date, is_closed, start_time::text, end_time::text, reason
        FROM schedule_exceptions
       WHERE professional_id = ${professionalId}
         AND date BETWEEN ${new Date(span.from)}::date AND ${new Date(span.to)}::date
    `,
    sql<
      {
        id: string
        type: TimeOffRow['type']
        starts_at: Date
        ends_at: Date
        recurrence_rule: string | null
      }[]
    >`
      SELECT id, type, starts_at, ends_at, recurrence_rule
        FROM time_off
       WHERE professional_id = ${professionalId}
         -- Uma ausencia recorrente e filtrada pela PRIMEIRA ocorrencia, que quase nunca
         -- cai no intervalo pedido: filtra-la por sobreposicao fa-la-ia desaparecer em
         -- todos os dias menos naquele em que foi criada. So se exige que ja tenha
         -- comecado; a expansao trata do resto.
         AND (
           (recurrence_rule IS NOT NULL AND starts_at <= ${new Date(span.to)})
           OR tstzrange(starts_at, ends_at) && tstzrange(${new Date(span.from)}, ${new Date(span.to)})
         )
    `,
    sql<
      { id: string; blocked_starts_at: Date; blocked_ends_at: Date; mode: ServiceMode; address_key: string | null }[]
    >`
      SELECT id,
             blocked_starts_at,
             blocked_ends_at,
             mode,
             COALESCE(location_id::text, client_address ->> 'key') AS address_key
        FROM appointments
       WHERE professional_id = ${professionalId}
         AND status::text = ANY (${[...BLOCKING_STATUSES]})
         AND tstzrange(blocked_starts_at, blocked_ends_at) && tstzrange(${new Date(span.from)}, ${new Date(span.to)})
    `,
  ])

  const toCivilDate = (d: Date): CivilDate => d.toISOString().slice(0, 10)

  const workingHours: WorkingHourRow[] = hours.map((h) => ({
    weekday: h.weekday,
    startTime: h.start_time.slice(0, 5),
    endTime: h.end_time.slice(0, 5),
    locationId: h.location_id,
    effectiveFrom: h.effective_from ? toCivilDate(h.effective_from) : null,
    effectiveTo: h.effective_to ? toCivilDate(h.effective_to) : null,
  }))

  const exceptionRows: ScheduleExceptionRow[] = exceptions.map((e) => ({
    date: toCivilDate(e.date),
    isClosed: e.is_closed,
    startTime: e.start_time ? e.start_time.slice(0, 5) : null,
    endTime: e.end_time ? e.end_time.slice(0, 5) : null,
    reason: e.reason,
  }))

  const timeOff: TimeOffRow[] = off.map((o) => ({
    id: o.id,
    type: o.type,
    startsAt: o.starts_at.getTime(),
    endsAt: o.ends_at.getTime(),
    recurrenceRule: o.recurrence_rule,
  }))

  const occupancy: OccupancyRow[] = appointments.map((a) => ({
    appointmentId: a.id,
    blocked: { from: a.blocked_starts_at.getTime(), to: a.blocked_ends_at.getTime() },
    mode: a.mode,
    addressKey: a.address_key,
  }))

  return { workingHours, exceptions: exceptionRows, timeOff, occupancy }
}

/** Agenda do profissional, sem servico: alimenta `getFreeIntervals` e a vista de agenda. */
export async function loadScheduleSnapshot(
  sql: Queryable,
  professionalId: string,
  from: CivilDate,
  to: CivilDate,
): Promise<ScheduleSnapshot> {
  const { settings } = await loadProfessional(sql, professionalId)
  const parts = await loadScheduleParts(sql, professionalId, querySpan(from, to, settings.timezone))
  return { professional: settings, ...parts }
}

interface ServiceRow {
  id: string
  active: boolean
  duration_min: number
  buffer_before_min: number | null
  buffer_after_min: number | null
  modes: ServiceMode[]
  price_type: ServiceDefinition['priceType']
  price_cents: number | null
  travel_fee_cents: number | null
  booking_mode_override: 'auto' | 'approval' | null
  link_active: boolean | null
  price_cents_override: number | null
  duration_min_override: number | null
}

/** Retrato completo para `getSlots` e `checkSlot`. */
export async function loadAvailabilitySnapshot(
  sql: Queryable,
  professionalId: string,
  serviceId: string,
  from: CivilDate,
  to: CivilDate,
): Promise<AvailabilitySnapshot> {
  const { settings } = await loadProfessional(sql, professionalId)

  const [service] = await sql<ServiceRow[]>`
    SELECT s.id,
           s.active,
           s.duration_min,
           s.buffer_before_min,
           s.buffer_after_min,
           s.modes,
           s.price_type,
           s.price_cents,
           s.travel_fee_cents,
           s.booking_mode_override,
           ps.active AS link_active,
           ps.price_cents_override,
           ps.duration_min_override
      FROM services s
      LEFT JOIN professional_services ps
             ON ps.service_id = s.id AND ps.professional_id = ${professionalId}
     WHERE s.id = ${serviceId}
  `
  if (!service) throw new AvailabilityError('SERVICE_UNAVAILABLE', { serviceId })
  // Sem linha em professional_services o profissional nao esta habilitado (RN-020).
  if (service.link_active === null) throw new AvailabilityError('SERVICE_NOT_OFFERED', { serviceId })

  const parts = await loadScheduleParts(sql, professionalId, querySpan(from, to, settings.timezone))

  return {
    professional: settings,
    service: {
      id: service.id,
      active: service.active,
      durationMin: service.duration_min,
      bufferBeforeMin: service.buffer_before_min,
      bufferAfterMin: service.buffer_after_min,
      modes: service.modes,
      priceType: service.price_type,
      priceCents: service.price_cents,
      travelFeeCents: service.travel_fee_cents,
      bookingModeOverride: service.booking_mode_override,
    },
    link: {
      active: service.link_active,
      priceCentsOverride: service.price_cents_override,
      durationMinOverride: service.duration_min_override,
    },
    ...parts,
  }
}
