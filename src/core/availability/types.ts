/**
 * Contrato de entrada e saida do motor de disponibilidade (doc 12, 12.2).
 *
 * O motor e puro: recebe um retrato completo dos dados de que precisa e nao toca
 * em base de dados, cache ou relogio. `ctx.now` e sempre injetado — e o que torna
 * possivel reproduzir qualquer caso de suporte e testar mudancas de hora com datas fixas.
 */
import type { Instant, Interval } from '../time/interval'
import type { CivilDate } from '../time/zone'

export type ServiceMode = 'at_venue' | 'at_professional_home' | 'at_client_home'
export type PriceType = 'fixed' | 'from' | 'on_request'
export type BookingMode = 'auto' | 'approval'
export type ProfessionalStatus = 'draft' | 'active' | 'paused' | 'suspended' | 'dormant'

/** Estados que ocupam agenda (RN-041). Fora desta lista, a marcacao nao bloqueia nada. */
export const BLOCKING_STATUSES = ['requested', 'confirmed', 'in_progress'] as const
export type BlockingStatus = (typeof BLOCKING_STATUSES)[number]

export interface GeoPoint {
  readonly lat: number
  readonly lng: number
}

export interface ProfessionalSettings {
  readonly id: string
  readonly timezone: string
  readonly status: ProfessionalStatus
  /** RN-062: definido globalmente e sobreponivel por servico. */
  readonly bookingMode: BookingMode
  /** RN-046. */
  readonly minNoticeMinutes: number
  readonly maxAdvanceDays: number
  /** RN-045: 15, 30 ou 60. */
  readonly slotGranularityMin: number
  readonly defaultBufferBeforeMin: number
  readonly defaultBufferAfterMin: number
  /** RN-140. `null` = sem limite declarado. */
  readonly travelRadiusKm: number | null
  /** Deslocacao entre moradas diferentes (doc 12, 12.6). */
  readonly travelBufferMin: number
  /** RN-056. Falso por omissao e nao exposto no MVP. */
  readonly buffersWithinWorkingHours: boolean
  readonly baseGeo: GeoPoint | null
}

export interface ServiceDefinition {
  readonly id: string
  readonly active: boolean
  /** RN-021: 5 a 480 minutos, multiplos de 5. */
  readonly durationMin: number
  /** RN-025: `null` herda do profissional. */
  readonly bufferBeforeMin: number | null
  readonly bufferAfterMin: number | null
  readonly modes: readonly ServiceMode[]
  readonly priceType: PriceType
  readonly priceCents: number | null
  readonly travelFeeCents: number | null
  readonly bookingModeOverride: BookingMode | null
}

/** Habilitacao do profissional para o servico, com sobreposicoes (RN-028). */
export interface ProfessionalServiceLink {
  readonly active: boolean
  readonly priceCentsOverride: number | null
  readonly durationMinOverride: number | null
}

export interface WorkingHourRow {
  readonly weekday: number
  /** Hora local `HH:mm`. `endTime <= startTime` significa que termina no dia seguinte (doc 12, 12.8). */
  readonly startTime: string
  readonly endTime: string
  readonly locationId: string | null
  readonly effectiveFrom: CivilDate | null
  readonly effectiveTo: CivilDate | null
}

/** RN-044: prevalece sobre o horario semanal. */
export interface ScheduleExceptionRow {
  readonly date: CivilDate
  readonly isClosed: boolean
  readonly startTime: string | null
  readonly endTime: string | null
  readonly reason: string | null
}

export interface TimeOffRow {
  readonly id: string
  readonly type: 'block' | 'vacation' | 'break'
  readonly startsAt: Instant
  readonly endsAt: Instant
  /**
   * RRULE da ausencia recorrente (P4.4). `null` = ocorrencia unica.
   *
   * A primeira ocorrencia (`startsAt`/`endsAt`) define a hora local e a duracao que
   * se repetem; ver `recurrence.ts`.
   */
  readonly recurrenceRule: string | null
}

/**
 * Intervalo de ocupacao de uma marcacao ja existente (`blocked_starts_at`/`blocked_ends_at`).
 *
 * Nunca o intervalo de servico: confundir os dois e o erro mais provavel do projeto (doc 12, 12.3).
 */
export interface OccupancyRow {
  readonly appointmentId: string
  readonly blocked: Interval
  readonly mode: ServiceMode
  /** Identifica a morada do atendimento; alimenta a regra de deslocacao (doc 12, 12.6). */
  readonly addressKey: string | null
}

/**
 * Agenda do profissional, independente de qualquer servico.
 *
 * E o que `getFreeIntervals` precisa: a agenda e do profissional, nao do estabelecimento
 * nem do servico (caso-limite 14 do doc 12, 12.13).
 */
export interface ScheduleSnapshot {
  readonly professional: ProfessionalSettings
  readonly workingHours: readonly WorkingHourRow[]
  readonly exceptions: readonly ScheduleExceptionRow[]
  readonly timeOff: readonly TimeOffRow[]
  readonly occupancy: readonly OccupancyRow[]
}

/** Retrato completo do que o motor precisa para responder. Montado pelo repositorio. */
export interface AvailabilitySnapshot extends ScheduleSnapshot {
  readonly service: ServiceDefinition
  readonly link: ProfessionalServiceLink | null
}

export interface AvailabilityContext {
  /** Injetado, nunca lido do relogio dentro do motor. */
  readonly now: Instant
  readonly clientGeo?: GeoPoint | null
  readonly clientAddressKey?: string | null
  readonly clientUserId?: string | null
  /** Remove a propria marcacao dos obstaculos, para remarcar (caso-limite 13). */
  readonly ignoreAppointmentId?: string | null
}

export interface DateRange {
  readonly from: CivilDate
  readonly to: CivilDate
}

export type ClosedReason =
  | 'no_working_hours'
  | 'time_off'
  | 'exception'
  | 'fully_booked'
  | 'past'

export interface Slot {
  /** Instante de inicio do servico, em ISO 8601 UTC. */
  readonly start: string
  /** Hora de relogio no fuso do profissional — o que se mostra ao cliente. */
  readonly local: string
  /** Intervalo efetivamente ocupado na agenda (servico + buffers). */
  readonly occupancy: { readonly from: string; readonly to: string }
}

export interface SlotsDay {
  readonly date: CivilDate
  readonly slots: readonly Slot[]
  /** Presente apenas quando `slots` esta vazio. Alimenta os estados vazios do doc 06. */
  readonly closedReason?: ClosedReason
}

export interface EffectiveParams {
  readonly durationMin: number
  readonly bufferBeforeMin: number
  readonly bufferAfterMin: number
  readonly priceCents: number | null
  readonly travelFeeCents: number | null
  readonly granularityMin: number
  readonly timezone: string
  readonly bookingMode: BookingMode
}

export interface SlotsResult {
  readonly timezone: string
  readonly service: {
    readonly durationMin: number
    readonly bufferBeforeMin: number
    readonly bufferAfterMin: number
    readonly priceCents: number | null
    readonly travelFeeCents: number | null
  }
  readonly days: readonly SlotsDay[]
}
