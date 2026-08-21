/**
 * Expansao de ausencias recorrentes (P4.4, doc 13 §13.5).
 *
 * O doc 13 exige que a pausa de almoco do onboarding seja criada como bloqueio
 * recorrente, e nao como duas janelas de trabalho — e mais facil de alterar depois e nao
 * fragmenta o horario. Isso so e verdade se o motor souber expandir a recorrencia:
 * guardar uma regra que o calculo ignora produziria disponibilidade errada, que e a
 * pior falha possivel neste produto.
 *
 * Subconjunto suportado do RFC 5545, deliberadamente pequeno:
 *
 *   FREQ=DAILY
 *   FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA,SU
 *   ...;UNTIL=AAAAMMDD
 *
 * Chega para pausas de almoco e folgas semanais, que e o que o MVP cria. Regras exoticas
 * ficam para quando existir um caso real que as peca — o doc 11 (R-08) avisa que resistir
 * a regras exoticas no motor e o que impede que ele se torne inauditavel.
 */
import type { Interval } from '../time/interval'
import {
  civilDateOf,
  eachCivilDate,
  localWindowToUtc,
  wallMinutesSince,
  weekdayOf,
  type CivilDate,
} from '../time/zone'
import type { TimeOffRow } from './types'

/** RFC 5545: 0 = domingo, para casar com `working_hours.weekday`. */
const BYDAY: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
}

export interface RecurrenceRule {
  freq: 'DAILY' | 'WEEKLY'
  /** Dias da semana (0 = domingo). Vazio em FREQ=DAILY. */
  byDay: number[]
  /** Ultima data civil em que a regra ainda se aplica. */
  until: CivilDate | null
}

/** Devolve `null` para regras vazias ou fora do subconjunto suportado. */
export function parseRecurrence(rule: string | null | undefined): RecurrenceRule | null {
  if (!rule) return null

  const parts = new Map<string, string>()
  for (const chunk of rule.replace(/^RRULE:/i, '').split(';')) {
    const [key, value] = chunk.split('=')
    if (key && value) parts.set(key.trim().toUpperCase(), value.trim().toUpperCase())
  }

  const freq = parts.get('FREQ')
  if (freq !== 'DAILY' && freq !== 'WEEKLY') return null

  const byDay = (parts.get('BYDAY') ?? '')
    .split(',')
    .map((token) => BYDAY[token])
    .filter((day): day is number => day !== undefined)

  // FREQ=WEEKLY sem BYDAY nao diz em que dia repete: seria adivinhar.
  if (freq === 'WEEKLY' && byDay.length === 0) return null

  const untilRaw = parts.get('UNTIL')
  const until =
    untilRaw && /^\d{8}/.test(untilRaw)
      ? `${untilRaw.slice(0, 4)}-${untilRaw.slice(4, 6)}-${untilRaw.slice(6, 8)}`
      : null

  return { freq, byDay, until }
}

/**
 * Expande uma lista de ausencias para os intervalos que ocorrem nas datas indicadas.
 *
 * As nao recorrentes passam tal e qual. As recorrentes repetem a MESMA HORA LOCAL em
 * cada dia que a regra abrange — nao o mesmo instante UTC. Uma pausa de almoco das
 * 13:00 continua as 13:00 depois da mudanca de hora, pela mesma razao que o horario de
 * trabalho continua (doc 12, 12.7).
 */
export function expandTimeOff(
  rows: readonly TimeOffRow[],
  dates: readonly CivilDate[],
  timezone: string,
): Interval[] {
  const out: Interval[] = []

  for (const row of rows) {
    const rule = parseRecurrence(row.recurrenceRule)

    if (!rule) {
      out.push({ from: row.startsAt, to: row.endsAt })
      continue
    }

    // A primeira ocorrencia define a hora local e a duracao que se repetem.
    const firstDate = civilDateOf(row.startsAt, timezone)
    const startMinutes = wallMinutesSince(firstDate, row.startsAt, timezone)
    const endMinutes = wallMinutesSince(firstDate, row.endsAt, timezone)

    for (const date of dates) {
      // A regra nunca comeca antes da primeira ocorrencia.
      if (date < firstDate) continue
      if (rule.until && date > rule.until) continue
      if (rule.freq === 'WEEKLY' && !rule.byDay.includes(weekdayOf(date, timezone))) continue

      const interval = localWindowToUtc(date, startMinutes, endMinutes, timezone)
      if (interval) out.push(interval)
    }
  }

  return out
}

/** Datas civis abrangidas por um intervalo UTC, no fuso indicado. */
export function civilDatesOf(span: Interval, timezone: string): CivilDate[] {
  return eachCivilDate(civilDateOf(span.from, timezone), civilDateOf(span.to, timezone))
}

/** Constroi a regra de uma pausa que se repete nos dias indicados. */
export function weeklyRule(weekdays: readonly number[]): string {
  const days = weekdays
    .map((day) => Object.keys(BYDAY).find((token) => BYDAY[token] === day))
    .filter(Boolean)
  return `FREQ=WEEKLY;BYDAY=${days.join(',')}`
}
