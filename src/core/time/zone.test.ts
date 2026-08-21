import { describe, expect, it } from 'vitest'
import {
  addCivilDays,
  ceilToGrid,
  civilDateOf,
  eachCivilDate,
  formatWallTime,
  isOnGrid,
  localWindowToUtc,
  parseTimeToWallMinutes,
  startOfCivilDay,
  wallMinutesToTime,
  wallTimeToInstants,
  weekdayOf,
} from './zone'
import { durationMinutes } from './interval'

const TZ = 'Europe/Lisbon'

/**
 * Datas fixas, nunca derivadas do ano corrente (doc 12, 12.7).
 * Lisboa: WET (UTC+0) no inverno, WEST (UTC+1) no verao.
 *   2026-03-29 — as 01:00 o relogio salta para 02:00: a hora 01:00-02:00 nao existe.
 *   2026-10-25 — as 02:00 o relogio recua para 01:00: a hora 01:00-02:00 ocorre duas vezes.
 */
const SPRING_FORWARD = '2026-03-29'
const FALL_BACK = '2026-10-25'

const utc = (iso: string) => Date.parse(iso)

describe('conversoes basicas', () => {
  it('le e escreve horas de relogio', () => {
    expect(parseTimeToWallMinutes('09:00')).toBe(540)
    expect(parseTimeToWallMinutes('14:30:00')).toBe(870)
    expect(wallMinutesToTime(870)).toBe('14:30')
    expect(() => parseTimeToWallMinutes('25:00')).toThrow()
  })

  it('usa 0=domingo, como working_hours.weekday', () => {
    expect(weekdayOf('2026-08-16', TZ)).toBe(0) // domingo
    expect(weekdayOf('2026-08-17', TZ)).toBe(1) // segunda
    expect(weekdayOf('2026-08-22', TZ)).toBe(6) // sabado
  })

  it('itera datas pelo calendario, nao por somas de 24 h', () => {
    expect(eachCivilDate('2026-03-28', '2026-03-30')).toEqual([
      '2026-03-28',
      '2026-03-29',
      '2026-03-30',
    ])
    expect(addCivilDays('2026-03-01', -1)).toBe('2026-02-28')
    // Caso-limite 16: ano bissexto sem tratamento especial.
    expect(addCivilDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('o dia civil de um instante e o do fuso do profissional', () => {
    // 23:30 UTC de 24 de outubro ja e dia 25 em Lisboa (WEST, UTC+1).
    expect(civilDateOf(utc('2026-10-24T23:30:00Z'), TZ)).toBe('2026-10-25')
  })
})

describe('avanco de hora (a hora que nao existe)', () => {
  it('nenhum instante corresponde a uma hora inexistente', () => {
    expect(wallTimeToInstants(SPRING_FORWARD, 90, TZ)).toEqual([]) // 01:30
  })

  it('o dia 00:00-08:00 tem 7 horas reais, nao 8', () => {
    const window = localWindowToUtc(SPRING_FORWARD, 0, 480, TZ)!
    expect(window.from).toBe(utc('2026-03-29T00:00:00Z'))
    expect(window.to).toBe(utc('2026-03-29T07:00:00Z'))
    expect(durationMinutes(window)).toBe(420)
  })

  it('uma janela que comeca numa hora inexistente arranca na transicao', () => {
    const window = localWindowToUtc(SPRING_FORWARD, 90, 480, TZ)! // 01:30-08:00
    expect(window.from).toBe(utc('2026-03-29T01:00:00Z')) // local 02:00
    expect(formatWallTime(window.from, TZ)).toBe('02:00')
  })
})

describe('recuo de hora (a hora que acontece duas vezes)', () => {
  it('a hora ambigua corresponde a dois instantes, a uma hora de distancia', () => {
    const instants = wallTimeToInstants(FALL_BACK, 90, TZ) // 01:30
    expect(instants).toHaveLength(2)
    expect(instants[1]! - instants[0]!).toBe(3_600_000)
    expect(instants[0]).toBe(utc('2026-10-25T00:30:00Z')) // ainda WEST
    expect(instants[1]).toBe(utc('2026-10-25T01:30:00Z')) // ja WET
  })

  it('o dia 00:00-08:00 tem 9 horas reais e cobre as duas passagens', () => {
    const window = localWindowToUtc(FALL_BACK, 0, 480, TZ)!
    expect(window.from).toBe(utc('2026-10-24T23:00:00Z'))
    expect(window.to).toBe(utc('2026-10-25T08:00:00Z'))
    expect(durationMinutes(window)).toBe(540)
  })

  it('a exibicao desambigua as duas ocorrencias pela hora UTC', () => {
    const [primeira, segunda] = wallTimeToInstants(FALL_BACK, 90, TZ)
    expect(formatWallTime(primeira!, TZ)).toBe('01:30')
    expect(formatWallTime(segunda!, TZ)).toBe('01:30')
    expect(new Date(primeira!).toISOString()).not.toBe(new Date(segunda!).toISOString())
  })
})

describe('turnos que atravessam a meia-noite', () => {
  it('endTime <= startTime significa que termina no dia seguinte', () => {
    const window = localWindowToUtc('2026-08-21', 22 * 60, 2 * 60, TZ)! // sexta 22:00-02:00
    expect(window.from).toBe(utc('2026-08-21T21:00:00Z'))
    expect(window.to).toBe(utc('2026-08-22T01:00:00Z'))
    expect(durationMinutes(window)).toBe(240)
  })

  it('um turno que atravessa a mudanca de hora muda de duracao real', () => {
    // 23:00-03:00 na noite do recuo de hora: 5 horas reais, nao 4.
    const window = localWindowToUtc('2026-10-24', 23 * 60, 3 * 60, TZ)!
    expect(durationMinutes(window)).toBe(300)
  })
})

describe('grelha de slots', () => {
  it('alinha a partir da meia-noite local', () => {
    const dayStart = startOfCivilDay('2026-08-20', TZ)
    const t = dayStart + 47 * 60_000 // 00:47 local
    expect(ceilToGrid(t, dayStart, 15)).toBe(dayStart + 60 * 60_000)
    expect(isOnGrid(ceilToGrid(t, dayStart, 15), dayStart, 15)).toBe(true)
  })

  it('mantem o alinhamento atraves da mudanca de hora', () => {
    // Um slot no dia seguinte continua alinhado a grelha do seu proprio dia,
    // porque a mudanca de hora e um multiplo de 60 minutos.
    const friday = startOfCivilDay('2026-10-24', TZ)
    const saturday = startOfCivilDay(FALL_BACK, TZ)
    expect((saturday - friday) % (15 * 60_000)).toBe(0)
    expect(durationMinutes({ from: friday, to: saturday })).toBe(24 * 60)
  })
})
