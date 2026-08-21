/**
 * Fase 2 do algoritmo (doc 12, 12.5): expansao do horario de trabalho de um dia civil.
 *
 * Regras que esta fase implementa:
 *  - RN-043: multiplos intervalos por dia, por (profissional, local, dia da semana).
 *  - RN-044: excecao por data prevalece sobre o horario semanal.
 *  - doc 12, 12.8: `endTime <= startTime` significa turno que termina no dia seguinte.
 *  - doc 12, 12.7: a conversao para UTC acontece uma unica vez, aqui, com base IANA.
 */
import { merge, type Interval } from '../time/interval'
import {
  localWindowToUtc,
  parseTimeToWallMinutes,
  weekdayOf,
  type CivilDate,
} from '../time/zone'
import type { ClosedReason, ScheduleExceptionRow, WorkingHourRow } from './types'

export interface DayWindows {
  readonly date: CivilDate
  /** Janelas de trabalho em UTC, normalizadas. Vazio significa dia fechado. */
  readonly windows: Interval[]
  /** Preenchido apenas quando `windows` esta vazio. */
  readonly closedReason?: ClosedReason
}

function isEffectiveOn(row: WorkingHourRow, date: CivilDate): boolean {
  if (row.effectiveFrom && date < row.effectiveFrom) return false
  if (row.effectiveTo && date > row.effectiveTo) return false
  return true
}

/**
 * Janelas de trabalho do dia `date`, ja em UTC.
 *
 * Janelas contiguas (09:00-13:00 e 13:00-19:00) sao fundidas pelo `merge`, pelo que
 * um servico pode atravessar as 13:00 — caso-limite 3 do doc 12, 12.13. Janelas com
 * intervalo real (09:00-13:00 e 14:30-19:00) permanecem separadas: o servico nao pode
 * atravessar o almoco (caso-limite 4).
 */
export function expandWorkingWindows(
  date: CivilDate,
  timezone: string,
  workingHours: readonly WorkingHourRow[],
  exceptions: readonly ScheduleExceptionRow[],
): DayWindows {
  const exception = exceptions.find((e) => e.date === date)

  if (exception) {
    if (exception.isClosed || !exception.startTime || !exception.endTime) {
      return { date, windows: [], closedReason: 'exception' }
    }
    const window = localWindowToUtc(
      date,
      parseTimeToWallMinutes(exception.startTime),
      parseTimeToWallMinutes(exception.endTime),
      timezone,
    )
    return window
      ? { date, windows: [window] }
      : { date, windows: [], closedReason: 'exception' }
  }

  const weekday = weekdayOf(date, timezone)
  const rows = workingHours.filter((r) => r.weekday === weekday && isEffectiveOn(r, date))
  if (rows.length === 0) return { date, windows: [], closedReason: 'no_working_hours' }

  const windows: Interval[] = []
  for (const row of rows) {
    const window = localWindowToUtc(
      date,
      parseTimeToWallMinutes(row.startTime),
      parseTimeToWallMinutes(row.endTime),
      timezone,
    )
    if (window) windows.push(window)
  }

  const merged = merge(windows)
  return merged.length > 0
    ? { date, windows: merged }
    : { date, windows: [], closedReason: 'no_working_hours' }
}
