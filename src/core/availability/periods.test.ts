import { describe, expect, it } from 'vitest'
import { groupByPeriod, periodOf, PERIODS } from './periods'
import type { Slot } from './types'

const slot = (local: string): Slot => ({
  start: `2026-08-20T${local}:00.000Z`,
  local,
  occupancy: { from: '', to: '' },
})

describe('periodos do dia', () => {
  it('as fronteiras sao 12h e 19h', () => {
    expect(periodOf(slot('00:00'))).toBe('manha')
    expect(periodOf(slot('11:59'))).toBe('manha')
    expect(periodOf(slot('12:00'))).toBe('tarde')
    // 18:30 e tarde, e nao noite: quem procura "a tarde" tem de o encontrar la.
    expect(periodOf(slot('18:30'))).toBe('tarde')
    expect(periodOf(slot('18:59'))).toBe('tarde')
    expect(periodOf(slot('19:00'))).toBe('noite')
    expect(periodOf(slot('23:45'))).toBe('noite')
  })

  it('os grupos saem pela ordem do relogio', () => {
    const groups = groupByPeriod([slot('20:00'), slot('09:00'), slot('15:00')])
    expect(groups.map((g) => g.period.key)).toEqual(['manha', 'tarde', 'noite'])
  })

  it('um periodo sem horarios nao aparece', () => {
    // Um cabecalho "Noite" seguido de nada parece um erro de carregamento.
    const groups = groupByPeriod([slot('09:00'), slot('10:30')])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.period.key).toBe('manha')
    expect(groups[0]!.slots.map((s) => s.local)).toEqual(['09:00', '10:30'])
  })

  it('sem horarios nenhuns nao ha grupos', () => {
    expect(groupByPeriod([])).toEqual([])
  })

  it('todo o horario cai exactamente num periodo', () => {
    // Sem isto, um horario podia desaparecer do ecra sem ninguem dar por ela.
    for (let hour = 0; hour < 24; hour++) {
      const local = `${String(hour).padStart(2, '0')}:00`
      const groups = groupByPeriod([slot(local)])
      expect(groups, local).toHaveLength(1)
      expect(PERIODS.some((p) => p.key === groups[0]!.period.key)).toBe(true)
    }
  })
})
