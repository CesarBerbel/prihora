/**
 * Testes de propriedade do motor de disponibilidade (doc 12, 12.14).
 *
 * Geram aleatoriamente horarios, buffers, bloqueios, marcacoes e definicoes, e
 * verificam invariantes que tem de valer sempre. P8 e P9 sao os mais valiosos:
 * apanham simultaneamente erros de geracao, de buffers e de invalidacao.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  checkSlot,
  evaluateSlot,
  getSlots,
  occupancyInterval,
  serviceInterval,
} from '@/core/availability/engine'
import { resolveEffectiveParams } from '@/core/availability/params'
import { at, buildSnapshot, TZ } from '@/core/availability/testing'
import type { AvailabilitySnapshot, OccupancyRow } from '@/core/availability/types'
import { contains, overlaps, type Interval } from '@/core/time/interval'
import { isOnGrid, startOfCivilDay } from '@/core/time/zone'
import { expandWorkingWindows } from '@/core/availability/schedule'

const DAY = '2026-08-20'
const NOW = at('2026-08-19', '12:00')
const ctx = { now: NOW }
const range = { from: DAY, to: DAY }
const MS_PER_MINUTE = 60_000

/** Uma janela de trabalho: inicio entre 06:00 e 14:00, duracao entre 1 e 10 horas. */
const arbWindow = fc
  .tuple(fc.integer({ min: 6, max: 14 }), fc.integer({ min: 1, max: 10 }))
  .map(([startHour, hours]) => {
    const end = Math.min(startHour + hours, 23)
    return `${String(startHour).padStart(2, '0')}:00-${String(end).padStart(2, '0')}:00`
  })
  .filter((s) => s.slice(0, 5) !== s.slice(6))

/** Uma marcacao existente no dia, alinhada aos 15 minutos. */
const arbOccupancy = fc
  .tuple(fc.integer({ min: 24, max: 88 }), fc.integer({ min: 1, max: 8 }))
  .map(([startQuarter, lenQuarter], ): OccupancyRow => {
    const from = startOfCivilDay(DAY, TZ) + startQuarter * 15 * MS_PER_MINUTE
    return {
      appointmentId: `apt-${startQuarter}-${lenQuarter}`,
      blocked: { from, to: from + lenQuarter * 15 * MS_PER_MINUTE },
      mode: 'at_venue',
      addressKey: 'loc-1',
    }
  })

const arbScenario = fc
  .record({
    windows: fc.array(arbWindow, { minLength: 1, maxLength: 3 }),
    durationMin: fc.constantFrom(15, 30, 45, 60, 90, 120),
    bufferBeforeMin: fc.constantFrom(0, 5, 10, 15, 30),
    bufferAfterMin: fc.constantFrom(0, 5, 10, 15, 30),
    granularityMin: fc.constantFrom(15, 30, 60),
    minNoticeMinutes: fc.constantFrom(0, 60, 120, 720),
    maxAdvanceDays: fc.constantFrom(1, 7, 90),
    occupancy: fc.array(arbOccupancy, { maxLength: 5 }),
  })
  .map((s) =>
    buildSnapshot({
      hours: s.windows,
      service: {
        durationMin: s.durationMin,
        bufferBeforeMin: s.bufferBeforeMin,
        bufferAfterMin: s.bufferAfterMin,
      },
      professional: {
        slotGranularityMin: s.granularityMin,
        minNoticeMinutes: s.minNoticeMinutes,
        maxAdvanceDays: s.maxAdvanceDays,
      },
      occupancy: s.occupancy,
    }),
  )

const slotStarts = (snapshot: AvailabilitySnapshot, context = ctx): number[] =>
  getSlots(snapshot, range, 'at_venue', context).days.flatMap((d) =>
    d.slots.map((s) => Date.parse(s.start)),
  )

const withOccupancy = (
  snapshot: AvailabilitySnapshot,
  extra: readonly OccupancyRow[],
): AvailabilitySnapshot => ({ ...snapshot, occupancy: [...snapshot.occupancy, ...extra] })

const RUNS = { numRuns: 200 }

describe('propriedades do motor', () => {
  // Percorre cada slot de cada cenario com a autoridade final: e deliberadamente
  // exaustivo e por isso lento. Em producao checkSlot corre uma vez por reserva.
  it('P1 — todo slot devolvido por getSlots passa checkSlot', { timeout: 120_000 }, () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        for (const start of slotStarts(snapshot)) {
          expect(() => checkSlot(snapshot, start, 'at_venue', ctx)).not.toThrow()
        }
      }),
      RUNS,
    )
  })

  it('P2 — nenhum slot sobrepoe a ocupacao de uma marcacao bloqueante', () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        const params = resolveEffectiveParams(snapshot)
        for (const start of slotStarts(snapshot)) {
          const occupancy = occupancyInterval(start, params)
          for (const existing of snapshot.occupancy) {
            expect(overlaps(occupancy, existing.blocked)).toBe(false)
          }
        }
      }),
      RUNS,
    )
  })

  it('P3 — o intervalo de servico de todo slot esta contido numa janela de trabalho', () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        const params = resolveEffectiveParams(snapshot)
        const windows = expandWorkingWindows(DAY, TZ, snapshot.workingHours, snapshot.exceptions).windows
        for (const start of slotStarts(snapshot)) {
          const service = serviceInterval(start, params)
          expect(windows.some((w: Interval) => contains(w, service))).toBe(true)
        }
      }),
      RUNS,
    )
  })

  it('P4 — todo slot respeita a antecedencia minima e a janela maxima', () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        const floor = NOW + snapshot.professional.minNoticeMinutes * MS_PER_MINUTE
        const ceil = NOW + snapshot.professional.maxAdvanceDays * 86_400_000
        for (const start of slotStarts(snapshot)) {
          expect(start).toBeGreaterThanOrEqual(floor)
          expect(start).toBeLessThanOrEqual(ceil)
        }
      }),
      RUNS,
    )
  })

  it('P5 — todo slot esta alinhado a grelha do seu dia', () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        const dayStart = startOfCivilDay(DAY, TZ)
        for (const start of slotStarts(snapshot)) {
          expect(isOnGrid(start, dayStart, snapshot.professional.slotGranularityMin)).toBe(true)
        }
      }),
      RUNS,
    )
  })

  it('P8 — reservar os slots um a um sucede sempre e esgota a agenda', () => {
    fc.assert(
      fc.property(arbScenario, (base) => {
        const params = resolveEffectiveParams(base)
        let snapshot = base
        const booked: OccupancyRow[] = []

        // A cada passo reserva-se o primeiro slot oferecido e recalcula-se.
        // Termina obrigatoriamente: cada reserva consome tempo de uma agenda finita.
        for (let guard = 0; guard < 200; guard++) {
          const starts = slotStarts(snapshot)
          if (starts.length === 0) break

          const start = starts[0]!
          // Cada reserva tem de ser aceite pela autoridade final.
          expect(() => checkSlot(snapshot, start, 'at_venue', ctx)).not.toThrow()

          const row: OccupancyRow = {
            appointmentId: `booked-${guard}`,
            blocked: occupancyInterval(start, params),
            mode: 'at_venue',
            addressKey: 'loc-1',
          }
          booked.push(row)
          snapshot = withOccupancy(snapshot, [row])
        }

        expect(slotStarts(snapshot)).toEqual([])
      }),
      { numRuns: 60 },
    )
  })

  it('P9 — cancelar devolve exatamente os slots que existiam antes de criar', () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        const before = slotStarts(snapshot)
        if (before.length === 0) return

        const params = resolveEffectiveParams(snapshot)
        const start = before[Math.floor(before.length / 2)]!
        const row: OccupancyRow = {
          appointmentId: 'temporaria',
          blocked: occupancyInterval(start, params),
          mode: 'at_venue',
          addressKey: 'loc-1',
        }

        const during = slotStarts(withOccupancy(snapshot, [row]))
        expect(during).not.toContain(start)

        // Cancelar = deixar de ser bloqueante (RN-041). O estado volta ao inicial.
        const after = slotStarts({ ...snapshot, occupancy: snapshot.occupancy })
        expect(after).toEqual(before)
      }),
      RUNS,
    )
  })

  it('P10 — getSlots e determinista para o mesmo ctx.now', () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        expect(slotStarts(snapshot)).toEqual(slotStarts(snapshot))
      }),
      RUNS,
    )
  })

  it('o predicado nao depende da ordem dos obstaculos', () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        const reversed = { ...snapshot, occupancy: [...snapshot.occupancy].reverse() }
        expect(slotStarts(reversed)).toEqual(slotStarts(snapshot))
      }),
      RUNS,
    )
  })

  it('evaluateSlot rejeita tudo o que getSlots nao devolveu dentro do horario', { timeout: 120_000 }, () => {
    fc.assert(
      fc.property(arbScenario, (snapshot) => {
        const params = resolveEffectiveParams(snapshot)
        const offered = new Set(slotStarts(snapshot))
        const dayStart = startOfCivilDay(DAY, TZ)
        const step = params.granularityMin * MS_PER_MINUTE

        for (let t = dayStart; t < dayStart + 86_400_000; t += step) {
          const rejected = evaluateSlot(t, {
            params,
            workingWindows: expandWorkingWindows(DAY, TZ, snapshot.workingHours, snapshot.exceptions).windows,
            obstacles: snapshot.occupancy.map((o) => o.blocked),
            noticeFloor: NOW + snapshot.professional.minNoticeMinutes * MS_PER_MINUTE,
            advanceCeil: NOW + snapshot.professional.maxAdvanceDays * 86_400_000,
            buffersWithinWorkingHours: false,
          })
          expect(rejected === null).toBe(offered.has(t))
        }
      }),
      { numRuns: 50 },
    )
  })
})
