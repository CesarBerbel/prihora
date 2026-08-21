import { describe, expect, it } from 'vitest'
import { civilDatesOf, expandTimeOff, parseRecurrence, weeklyRule } from './recurrence'
import { getSlots } from './engine'
import { at, buildSnapshot, localTimes, timeOff, TZ } from './testing'
import { durationMinutes } from '../time/interval'
import { eachCivilDate, formatWallTime } from '../time/zone'

describe('leitura de regras', () => {
  it('le o subconjunto suportado', () => {
    expect(parseRecurrence('FREQ=WEEKLY;BYDAY=TU,WE,TH,FR,SA')).toEqual({
      freq: 'WEEKLY',
      byDay: [2, 3, 4, 5, 6],
      until: null,
    })
    expect(parseRecurrence('RRULE:FREQ=DAILY;UNTIL=20261231')).toEqual({
      freq: 'DAILY',
      byDay: [],
      until: '2026-12-31',
    })
  })

  it('recusa o que nao sabe expandir, em vez de adivinhar', () => {
    expect(parseRecurrence(null)).toBeNull()
    expect(parseRecurrence('')).toBeNull()
    expect(parseRecurrence('FREQ=MONTHLY;BYMONTHDAY=1')).toBeNull()
    // WEEKLY sem BYDAY nao diz em que dia repete.
    expect(parseRecurrence('FREQ=WEEKLY')).toBeNull()
  })

  it('constroi a regra de uma pausa semanal', () => {
    expect(weeklyRule([2, 3, 4, 5, 6])).toBe('FREQ=WEEKLY;BYDAY=TU,WE,TH,FR,SA')
  })
})

describe('expansao', () => {
  const dates = eachCivilDate('2026-08-17', '2026-08-23') // segunda a domingo

  it('uma ausencia sem regra passa tal e qual', () => {
    const single = timeOff('2026-08-20', '13:00', '14:00')
    const expanded = expandTimeOff([single], dates, TZ)
    expect(expanded).toEqual([{ from: single.startsAt, to: single.endsAt }])
  })

  it('repete a mesma hora local em cada dia abrangido', () => {
    const lunch = timeOff('2026-08-18', '13:00', '14:00', 'FREQ=WEEKLY;BYDAY=TU,WE,TH,FR,SA')
    const expanded = expandTimeOff([lunch], dates, TZ)

    // Terca a sabado: cinco ocorrencias, todas de uma hora.
    expect(expanded).toHaveLength(5)
    for (const interval of expanded) expect(durationMinutes(interval)).toBe(60)
    expect(expanded[0]!.from).toBe(at('2026-08-18', '13:00'))
    expect(expanded[4]!.from).toBe(at('2026-08-22', '13:00'))
  })

  it('nunca ocorre antes da primeira ocorrencia', () => {
    const lunch = timeOff('2026-08-20', '13:00', '14:00', 'FREQ=DAILY')
    const expanded = expandTimeOff([lunch], dates, TZ)
    expect(expanded).toHaveLength(4) // 20, 21, 22 e 23
    expect(expanded[0]!.from).toBe(at('2026-08-20', '13:00'))
  })

  it('para na data de fim', () => {
    const lunch = timeOff('2026-08-17', '13:00', '14:00', 'FREQ=DAILY;UNTIL=20260819')
    expect(expandTimeOff([lunch], dates, TZ)).toHaveLength(3)
  })

  it('mantem a hora local atraves da mudanca de hora', () => {
    // A pausa das 13:00 continua as 13:00 depois do recuo de hora — pela mesma razao
    // que o horario de trabalho continua (doc 12, 12.7).
    const lunch = timeOff('2026-10-24', '13:00', '14:00', 'FREQ=DAILY')
    const [antes, depois] = expandTimeOff([lunch], eachCivilDate('2026-10-24', '2026-10-25'), TZ)

    // O que tem de se manter e a hora de relogio, nao o intervalo entre instantes.
    expect(formatWallTime(antes!.from, TZ)).toBe('13:00')
    expect(formatWallTime(depois!.from, TZ)).toBe('13:00')
    // O dia do recuo de hora tem 25 horas: e essa a distancia entre as duas pausas.
    expect(depois!.from - antes!.from).toBe(25 * 3_600_000)
  })

  it('civilDatesOf cobre todo o intervalo', () => {
    const span = { from: at('2026-08-20', '00:00'), to: at('2026-08-22', '23:00') }
    expect(civilDatesOf(span, TZ)).toEqual(['2026-08-20', '2026-08-21', '2026-08-22'])
  })
})

describe('o motor honra a recorrencia', () => {
  const NOW = at('2026-08-17', '08:00')

  it('a pausa de almoco recorrente tira os slots de todos os dias', () => {
    // Cenario do doc 13: Ter-Sab 10:00-19:00 com pausa 13:00-14:00, servico de 60 min.
    const snapshot = buildSnapshot({
      hours: ['10:00-19:00'],
      weekdays: [2, 3, 4, 5, 6],
      service: { durationMin: 60 },
      timeOff: [timeOff('2026-08-18', '13:00', '14:00', 'FREQ=WEEKLY;BYDAY=TU,WE,TH,FR,SA')],
    })

    const result = getSlots(snapshot, { from: '2026-08-18', to: '2026-08-22' }, 'at_venue', {
      now: NOW,
    })

    for (const day of result.days) {
      const times = day.slots.map((s) => s.local)
      expect(times.length).toBeGreaterThan(0)
      // Nada comeca dentro da pausa, nem a atravessa.
      expect(times).not.toContain('13:00')
      expect(times).not.toContain('13:30')
      expect(times).not.toContain('12:30')
      expect(times).toContain('12:00')
      expect(times).toContain('14:00')
    }
  })

  it('sem regra, o bloqueio afeta apenas o seu dia', () => {
    const snapshot = buildSnapshot({
      hours: ['10:00-19:00'],
      service: { durationMin: 60 },
      timeOff: [timeOff('2026-08-18', '13:00', '14:00')],
    })

    const result = getSlots(snapshot, { from: '2026-08-18', to: '2026-08-19' }, 'at_venue', {
      now: NOW,
    })

    expect(localTimes(result.days, '2026-08-18')).not.toContain('13:00')
    expect(localTimes(result.days, '2026-08-19')).toContain('13:00')
  })

  it('uma regra que o motor nao sabe expandir vale como ocorrencia unica', () => {
    // Nunca se ignora silenciosamente: a ocorrencia base continua a bloquear.
    const snapshot = buildSnapshot({
      hours: ['10:00-19:00'],
      service: { durationMin: 60 },
      timeOff: [timeOff('2026-08-18', '13:00', '14:00', 'FREQ=MONTHLY')],
    })

    const result = getSlots(snapshot, { from: '2026-08-18', to: '2026-08-19' }, 'at_venue', {
      now: NOW,
    })
    expect(localTimes(result.days, '2026-08-18')).not.toContain('13:00')
  })
})
