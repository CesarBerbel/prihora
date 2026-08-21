/**
 * Horario predefinido por categoria (doc 13, §13.6).
 *
 * A grelha semanal chega ao passo 5 ja preenchida; a pessoa desliga dias e ajusta horas.
 * Segunda fechada e o padrao do setor em Portugal e deve ser o predefinido — quem
 * trabalha a segunda liga o dia num toque, o que e menos trabalho do que desliga-lo.
 */
import { parseTimeToWallMinutes } from '../time/zone'
import { weeklyRule } from '../availability/recurrence'

export interface DefaultSchedule {
  /** Dias da semana (0 = domingo). */
  weekdays: number[]
  start: string
  end: string
  /** Sabado costuma fechar mais cedo. */
  saturdayEnd?: string
  /** Pausa de almoco, como par [inicio, fim]. */
  lunch?: [string, string]
}

export interface WeekdayHours {
  weekday: number
  enabled: boolean
  start: string
  end: string
}

const WEEKDAY_NAMES = ['Domingo', 'Segunda', 'Terca', 'Quarta', 'Quinta', 'Sexta', 'Sabado'] as const

export function weekdayName(weekday: number): string {
  return WEEKDAY_NAMES[weekday] ?? String(weekday)
}

/** Grelha completa dos sete dias, com os da categoria ligados. */
export function defaultWeek(schedule: DefaultSchedule | null): WeekdayHours[] {
  const base = schedule ?? { weekdays: [2, 3, 4, 5, 6], start: '09:00', end: '19:00' }

  return [0, 1, 2, 3, 4, 5, 6].map((weekday) => {
    const enabled = base.weekdays.includes(weekday)
    const end = weekday === 6 && base.saturdayEnd ? base.saturdayEnd : base.end
    return { weekday, enabled, start: base.start, end }
  })
}

export interface LunchBreak {
  start: string
  end: string
  weekdays: number[]
}

export function defaultLunch(schedule: DefaultSchedule | null): LunchBreak | null {
  if (!schedule?.lunch) return null
  const [start, end] = schedule.lunch
  return { start, end, weekdays: schedule.weekdays }
}

/**
 * A pausa e criada como bloqueio recorrente, e nao como duas janelas de trabalho.
 *
 * E mais facil de alterar depois e nao fragmenta o horario no motor (doc 13, §13.5).
 * O motor sabe expandir esta regra — ver `core/availability/recurrence.ts`.
 */
export function lunchRule(lunch: LunchBreak): string {
  return weeklyRule(lunch.weekdays)
}

/**
 * Horas de trabalho por semana, ja descontada a pausa.
 *
 * O doc 13 pede este numero no passo 5 porque torna concreto o que a pessoa acabou de
 * configurar — e e o primeiro sinal de erro: quem ve "4 horas por semana" percebe
 * imediatamente que se enganou.
 */
export function weeklyHours(week: readonly WeekdayHours[], lunch: LunchBreak | null): number {
  let minutes = 0

  for (const day of week) {
    if (!day.enabled) continue

    const start = parseTimeToWallMinutes(day.start)
    const end = parseTimeToWallMinutes(day.end)
    // Turno que atravessa a meia-noite conta ate ao dia seguinte.
    const span = end > start ? end - start : end + 1440 - start
    minutes += span

    if (lunch && lunch.weekdays.includes(day.weekday)) {
      const lunchStart = parseTimeToWallMinutes(lunch.start)
      const lunchEnd = parseTimeToWallMinutes(lunch.end)
      // So desconta a parte da pausa que cai dentro do horario.
      const overlap = Math.min(end, lunchEnd) - Math.max(start, lunchStart)
      if (overlap > 0) minutes -= overlap
    }
  }

  return Math.round((minutes / 60) * 10) / 10
}

/** Sugestao de headline para o passo 6: "Nail designer em Alvalade". */
export function suggestHeadline(categoryName: string, city: string | null): string {
  const base = categoryName.toLowerCase()
  return city ? `${categoryName} em ${city}` : `Especialista em ${base}`
}

/** Tres sugestoes de apresentacao, editaveis. Nenhuma afirma nada que nao se saiba. */
export function suggestBios(categoryName: string, city: string | null): string[] {
  const where = city ? ` em ${city}` : ''
  return [
    `Trabalho${where} com marcacao, sem pressas. Cada atendimento tem o tempo que precisa.`,
    `${categoryName}${where}. Gosto de perceber o que cada pessoa quer antes de comecar.`,
    `Atendo${where} por marcacao. Diz-me o que procuras e combinamos o melhor horario.`,
  ]
}
