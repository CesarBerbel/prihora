/**
 * Conversao entre o calendario civil do profissional e instantes UTC.
 *
 * Regras inviolaveis (doc 12, 12.7):
 *  1. Persistir sempre em UTC; apresentar no fuso do profissional.
 *  2. Horarios de trabalho vivem como hora local + dia da semana, nunca como UTC.
 *  3. A iteracao de dias faz-se no calendario civil do profissional: um dia pode ter 23 ou 25 horas.
 *  4. A conversao local -> UTC usa a base IANA, nunca aritmetica de offsets fixos.
 *
 * Consequencias exigidas e cobertas aqui:
 *  - Hora inexistente (avanco de hora): nenhum instante corresponde; a janela e cortada na transicao.
 *  - Hora ambigua (recuo de hora): dois instantes correspondem; ambos sao servidos.
 */
import { DateTime } from 'luxon'
import type { Instant, Interval } from './interval'

/** Data civil no formato ISO `YYYY-MM-DD`, sempre no fuso do profissional. */
export type CivilDate = string

/** Minutos desde a meia-noite local. Pode exceder 1440 em turnos que atravessam a meia-noite. */
export type WallMinutes = number

const MS_PER_MINUTE = 60_000
const MS_PER_DAY = 86_400_000

export function isValidZone(zone: string): boolean {
  return DateTime.local().setZone(zone).isValid
}

export function parseTimeToWallMinutes(time: string): WallMinutes {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time)
  if (!match) throw new Error(`Hora invalida: ${time}`)
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 24 || minutes > 59) throw new Error(`Hora invalida: ${time}`)
  return hours * 60 + minutes
}

export function wallMinutesToTime(minutes: WallMinutes): string {
  const normalized = ((minutes % 1440) + 1440) % 1440
  const h = Math.floor(normalized / 60)
  const m = normalized % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Instante em que comeca o dia civil `date` no fuso `zone`. */
export function startOfCivilDay(date: CivilDate, zone: string): Instant {
  const dt = DateTime.fromISO(date, { zone }).startOf('day')
  if (!dt.isValid) throw new Error(`Data ou fuso invalidos: ${date} / ${zone}`)
  return dt.toMillis()
}

/** Dia civil (0 = domingo .. 6 = sabado), como esperado por `working_hours.weekday`. */
export function weekdayOf(date: CivilDate, zone: string): number {
  const dt = DateTime.fromISO(date, { zone })
  if (!dt.isValid) throw new Error(`Data ou fuso invalidos: ${date} / ${zone}`)
  return dt.weekday % 7 // Luxon: 1 = segunda .. 7 = domingo
}

/** Data civil a que pertence um instante. */
export function civilDateOf(instant: Instant, zone: string): CivilDate {
  return DateTime.fromMillis(instant, { zone }).toISODate()!
}

export function addCivilDays(date: CivilDate, days: number): CivilDate {
  return DateTime.fromISO(date, { zone: 'utc' }).plus({ days }).toISODate()!
}

/** Datas civis de `from` ate `to`, inclusive. Iteracao por calendario, nunca por soma de 24 h. */
export function eachCivilDate(from: CivilDate, to: CivilDate, maxDays = 400): CivilDate[] {
  const out: CivilDate[] = []
  let cursor = DateTime.fromISO(from, { zone: 'utc' })
  const end = DateTime.fromISO(to, { zone: 'utc' })
  if (!cursor.isValid || !end.isValid) throw new Error(`Intervalo de datas invalido: ${from}..${to}`)
  for (let i = 0; cursor <= end && i < maxDays; i++) {
    out.push(cursor.toISODate()!)
    cursor = cursor.plus({ days: 1 })
  }
  return out
}

/** Hora local formatada (`HH:mm`) de um instante — o que se mostra ao utilizador. */
export function formatWallTime(instant: Instant, zone: string): string {
  return DateTime.fromMillis(instant, { zone }).toFormat('HH:mm')
}

/** Deslocacao do fuso, em minutos, no instante dado. */
export function offsetMinutesAt(instant: Instant, zone: string): number {
  return DateTime.fromMillis(instant, { zone }).offset
}

/** Minutos de relogio decorridos desde a meia-noite local de `date` ate ao instante. */
export function wallMinutesSince(date: CivilDate, instant: Instant, zone: string): WallMinutes {
  const dt = DateTime.fromMillis(instant, { zone })
  const dayDelta = Math.round(
    (DateTime.fromISO(dt.toISODate()!, { zone: 'utc' }).toMillis() -
      DateTime.fromISO(date, { zone: 'utc' }).toMillis()) /
      MS_PER_DAY,
  )
  return dayDelta * 1440 + dt.hour * 60 + dt.minute
}

/** Deslocacoes distintas observadas num intervalo: uma no caso normal, duas num dia de mudanca de hora. */
function offsetsInSpan(fromUtc: Instant, toUtc: Instant, zone: string): number[] {
  const seen = new Set<number>()
  for (let t = fromUtc; t < toUtc; t += 3_600_000) seen.add(offsetMinutesAt(t, zone))
  seen.add(offsetMinutesAt(toUtc, zone))
  return [...seen].sort((a, b) => a - b)
}

/**
 * Instantes UTC que correspondem a uma hora de relogio local.
 *
 * Devolve:
 *  - 1 instante no caso normal;
 *  - 0 instantes se a hora nao existe (avanco de hora);
 *  - 2 instantes se a hora ocorre duas vezes (recuo de hora), ordenados.
 */
export function wallTimeToInstants(
  date: CivilDate,
  wallMinutes: WallMinutes,
  zone: string,
): Instant[] {
  const civilMidnightAsUtc = DateTime.fromISO(date, { zone: 'utc' }).toMillis()
  const naive = civilMidnightAsUtc + wallMinutes * MS_PER_MINUTE
  const dayStart = startOfCivilDay(date, zone)
  const candidates = new Set<Instant>()

  for (const offset of offsetsInSpan(dayStart - MS_PER_DAY, dayStart + 2 * MS_PER_DAY, zone)) {
    const candidate = naive - offset * MS_PER_MINUTE
    // So conta se o fuso confirma: a conversao inversa tem de reproduzir a hora de relogio pedida.
    if (offsetMinutesAt(candidate, zone) !== offset) continue
    if (wallMinutesSince(date, candidate, zone) !== wallMinutes) continue
    candidates.add(candidate)
  }

  return [...candidates].sort((a, b) => a - b)
}

/**
 * Primeiro instante cuja hora de relogio local atinge `wallMinutes`.
 *
 * Usado quando a hora pedida nao existe (avanco de hora): a janela e cortada
 * exatamente na transicao, em vez de gerar slots numa hora que nunca acontece.
 */
function firstInstantReaching(date: CivilDate, wallMinutes: WallMinutes, zone: string): Instant {
  const dayStart = startOfCivilDay(date, zone)
  let lo = dayStart - MS_PER_DAY
  let hi = dayStart + 3 * MS_PER_DAY
  while (hi - lo > MS_PER_MINUTE) {
    const mid = lo + Math.floor((hi - lo) / 2 / MS_PER_MINUTE) * MS_PER_MINUTE
    if (mid <= lo || mid >= hi) break
    if (wallMinutesSince(date, mid, zone) >= wallMinutes) hi = mid
    else lo = mid
  }
  return hi
}

/**
 * Converte uma janela de hora local do dia `date` para um intervalo UTC.
 *
 * `endMinutes <= startMinutes` significa que a janela termina no dia civil seguinte
 * (turnos noturnos, doc 12, 12.8: persistidos como weekday=5, 22:00 -> 02:00).
 *
 * No recuo de hora escolhe-se a primeira ocorrencia do inicio e a ultima do fim,
 * o que faz a janela cobrir as duas passagens pela hora ambigua — exigencia do doc 12, 12.7.
 */
export function localWindowToUtc(
  date: CivilDate,
  startMinutes: WallMinutes,
  endMinutes: WallMinutes,
  zone: string,
): Interval | null {
  const normalizedEnd = endMinutes <= startMinutes ? endMinutes + 1440 : endMinutes
  const startCandidates = wallTimeToInstants(date, startMinutes, zone)
  const endCandidates = wallTimeToInstants(date, normalizedEnd, zone)

  const from = startCandidates.length
    ? startCandidates[0]!
    : firstInstantReaching(date, startMinutes, zone)
  const to = endCandidates.length
    ? endCandidates[endCandidates.length - 1]!
    : firstInstantReaching(date, normalizedEnd, zone)

  return to > from ? { from, to } : null
}

/**
 * Primeiro instante alinhado a grelha, a partir de `t`.
 *
 * A grelha conta-se em multiplos de `granularityMin` desde a meia-noite local (doc 12, nota da fase 5):
 * alinhar ao inicio de cada intervalo livre produziria horarios como 13:47 depois de um cancelamento,
 * e os profissionais leem isso imediatamente como avaria.
 */
export function ceilToGrid(t: Instant, dayStart: Instant, granularityMin: number): Instant {
  const step = granularityMin * MS_PER_MINUTE
  if (step <= 0) throw new Error('Granularidade da grelha tem de ser positiva')
  const delta = t - dayStart
  return dayStart + Math.ceil(delta / step) * step
}

export function isOnGrid(t: Instant, dayStart: Instant, granularityMin: number): boolean {
  const step = granularityMin * MS_PER_MINUTE
  return (t - dayStart) % step === 0
}
