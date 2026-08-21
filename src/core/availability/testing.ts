/**
 * Construtores de cenarios para os testes do motor.
 *
 * Existe para que um teste se leia como a regra que verifica, e nao como uma
 * montagem de objetos. Nao e usado em producao.
 */
import type { Instant } from '../time/interval'
import { startOfCivilDay, wallTimeToInstants, type CivilDate } from '../time/zone'
import type {
  AvailabilitySnapshot,
  OccupancyRow,
  ProfessionalSettings,
  ScheduleExceptionRow,
  ServiceDefinition,
  ServiceMode,
  TimeOffRow,
  WorkingHourRow,
} from './types'

export const TZ = 'Europe/Lisbon'

export const DEFAULT_PROFESSIONAL: ProfessionalSettings = {
  id: 'prof-1',
  timezone: TZ,
  status: 'active',
  bookingMode: 'auto',
  minNoticeMinutes: 120,
  maxAdvanceDays: 90,
  slotGranularityMin: 15,
  defaultBufferBeforeMin: 0,
  defaultBufferAfterMin: 0,
  travelRadiusKm: 15,
  travelBufferMin: 30,
  buffersWithinWorkingHours: false,
  baseGeo: { lat: 38.7566, lng: -9.1442 },
}

export const DEFAULT_SERVICE: ServiceDefinition = {
  id: 'svc-1',
  active: true,
  durationMin: 60,
  bufferBeforeMin: null,
  bufferAfterMin: null,
  modes: ['at_venue'],
  priceType: 'fixed',
  priceCents: 2800,
  travelFeeCents: null,
  bookingModeOverride: null,
}

export interface ScenarioOptions {
  professional?: Partial<ProfessionalSettings>
  service?: Partial<ServiceDefinition>
  /** `['09:00-13:00', '14:30-19:00']` aplicado a todos os dias da semana indicados. */
  hours?: readonly string[]
  weekdays?: readonly number[]
  workingHours?: readonly WorkingHourRow[]
  exceptions?: readonly ScheduleExceptionRow[]
  timeOff?: readonly TimeOffRow[]
  occupancy?: readonly OccupancyRow[]
  linkActive?: boolean
}

export function buildSnapshot(options: ScenarioOptions = {}): AvailabilitySnapshot {
  const weekdays = options.weekdays ?? [0, 1, 2, 3, 4, 5, 6]
  const hours = options.hours ?? ['09:00-19:00']

  const workingHours: WorkingHourRow[] =
    options.workingHours !== undefined
      ? [...options.workingHours]
      : weekdays.flatMap((weekday) =>
          hours.map((range) => {
            const [startTime, endTime] = range.split('-')
            return {
              weekday,
              startTime: startTime!,
              endTime: endTime!,
              locationId: null,
              effectiveFrom: null,
              effectiveTo: null,
            }
          }),
        )

  return {
    professional: { ...DEFAULT_PROFESSIONAL, ...options.professional },
    service: { ...DEFAULT_SERVICE, ...options.service },
    link: { active: options.linkActive ?? true, priceCentsOverride: null, durationMinOverride: null },
    workingHours,
    exceptions: options.exceptions ?? [],
    timeOff: options.timeOff ?? [],
    occupancy: options.occupancy ?? [],
  }
}

/**
 * Instante correspondente a uma HORA DE RELOGIO local do dia indicado.
 *
 * Mapeia a hora de relogio, e nao minutos somados a meia-noite: num dia de mudanca de
 * hora as duas coisas diferem, e somar produziria instantes que nao correspondem ao que
 * o relogio diz. Em horas ambiguas devolve a primeira ocorrencia; em horas inexistentes
 * cai para a soma, que e o unico valor razoavel para um instante que nunca acontece.
 */
export function at(date: CivilDate, time: string, zone: string = TZ): Instant {
  const [h, m] = time.split(':').map(Number)
  const minutes = (h ?? 0) * 60 + (m ?? 0)
  const candidates = wallTimeToInstants(date, minutes, zone)
  return candidates[0] ?? startOfCivilDay(date, zone) + minutes * 60_000
}

let counter = 0

/** Marcacao existente, descrita pelo intervalo que efetivamente ocupa. */
export function occupied(
  date: CivilDate,
  from: string,
  to: string,
  extra: Partial<OccupancyRow> = {},
): OccupancyRow {
  return {
    appointmentId: `apt-${++counter}`,
    blocked: { from: at(date, from), to: at(date, to) },
    mode: 'at_venue' as ServiceMode,
    addressKey: 'loc-1',
    ...extra,
  }
}

export function timeOff(
  date: CivilDate,
  from: string,
  to: string,
  recurrenceRule: string | null = null,
): TimeOffRow {
  return {
    id: `off-${++counter}`,
    type: 'block',
    startsAt: at(date, from),
    endsAt: at(date, to),
    recurrenceRule,
  }
}

export function exceptionClosed(date: CivilDate, reason = 'Feriado'): ScheduleExceptionRow {
  return { date, isClosed: true, startTime: null, endTime: null, reason }
}

export function exceptionHours(date: CivilDate, startTime: string, endTime: string): ScheduleExceptionRow {
  return { date, isClosed: false, startTime, endTime, reason: null }
}

/** Horas locais dos slots de um dia — a forma mais legivel de afirmar um resultado. */
export function localTimes(days: readonly { date: CivilDate; slots: readonly { local: string }[] }[], date: CivilDate): string[] {
  return days.find((d) => d.date === date)?.slots.map((s) => s.local) ?? []
}
