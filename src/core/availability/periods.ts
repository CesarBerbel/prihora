/**
 * Agrupa horarios em manha, tarde e noite.
 *
 * Existe porque ninguem escolhe uma hora a partir de uma lista de trinta. Escolhe-se
 * primeiro um periodo — "quinta a tarde" — e so depois a hora dentro dele. Uma lista
 * corrida obriga a fazer essa triagem com os olhos, a cada visita.
 *
 * Puro e separado do ecra pela mesma razao que o resto do motor: a fronteira entre tarde
 * e noite e uma decisao de produto, nao um detalhe de apresentacao, e tem de poder ser
 * discutida e testada sem abrir um componente.
 */
import type { Slot } from './types'

export type PeriodKey = 'manha' | 'tarde' | 'noite'

export interface Period {
  readonly key: PeriodKey
  readonly label: string
  /** Hora de relogio a partir da qual o periodo comeca, inclusive. */
  readonly fromHour: number
}

/**
 * As fronteiras.
 *
 * 12h e 19h, e nao 12h e 18h: em Portugal as 18:30 ainda e tarde para toda a gente, e um
 * horario das 18:30 listado sob "Noite" faz a pessoa procurar no sitio errado.
 */
export const PERIODS: readonly Period[] = [
  { key: 'manha', label: 'Manha', fromHour: 0 },
  { key: 'tarde', label: 'Tarde', fromHour: 12 },
  { key: 'noite', label: 'Noite', fromHour: 19 },
] as const

/**
 * So precisa da hora de relogio.
 *
 * Escrito assim de proposito: serve tanto os horarios oferecidos como a grelha completa
 * do ecra de reserva, que inclui os ocupados. Exigir o tipo `Slot` obrigaria a inventar
 * uma ocupacao para horarios que ninguem vai marcar.
 */
export interface HasLocalTime {
  readonly local: string
}

/** A hora de relogio de um horario, lida do texto local que o motor ja produziu. */
export function hourOf(slot: HasLocalTime): number {
  return Number(slot.local.slice(0, 2))
}

export function periodOf(slot: HasLocalTime): PeriodKey {
  const hour = hourOf(slot)
  if (hour >= 19) return 'noite'
  if (hour >= 12) return 'tarde'
  return 'manha'
}

export interface PeriodGroup {
  readonly period: Period
  readonly slots: readonly Slot[]
}

/**
 * Os grupos de um dia, pela ordem do relogio e **sem os que ficaram vazios**.
 *
 * Um cabecalho "Noite" seguido de nada nao informa que nao ha noite: parece um erro de
 * carregamento. O que nao existe nao se anuncia.
 */
export function groupByPeriod(slots: readonly Slot[]): PeriodGroup[] {
  return PERIODS.map((period) => ({
    period,
    slots: slots.filter((slot) => periodOf(slot) === period.key),
  })).filter((group) => group.slots.length > 0)
}
