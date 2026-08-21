/**
 * O motor contra a base real: cache versionada e desempenho (doc 12, 12.15, passos 7 e 9).
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import { availabilityCache, getSlotsFor } from '@/server/availability/service'
import { loadScheduleSnapshot } from '@/server/availability/repository'
import { summarizeDay } from '@/core/availability/engine'
import { createBooking } from '@/server/booking/create'
import { at, closeTestDb, seedProfessional, testDb, truncateAll, type Fixture } from './helpers'

const DAY = '2026-08-20'
const NOW = at('2026-08-19', '10:00')

let sql: Db
let fx: Fixture

beforeEach(async () => {
  sql = await testDb()
  await truncateAll(sql)
  availabilityCache.clear()
  fx = await seedProfessional(sql, { hours: ['09:00-13:00'] })
})

afterAll(async () => {
  await closeTestDb()
})

const slots = (options: { useCache: boolean }) =>
  getSlotsFor(
    sql,
    fx.professionalId,
    fx.serviceId,
    { from: DAY, to: DAY },
    'at_venue',
    { now: NOW },
    options,
  )

describe('cache versionada', () => {
  it('com e sem cache os resultados sao identicos', async () => {
    const cached = await slots({ useCache: true })
    const fresh = await slots({ useCache: false })
    expect(cached).toEqual(fresh)
  })

  it('uma alteracao a agenda passa a frente da cache', async () => {
    const before = await slots({ useCache: true })
    expect(before.days[0]!.slots.map((s) => s.local)).toContain('10:00')

    // O trigger de `availability_version` muda a chave: a entrada antiga fica orfa.
    await createBooking(sql, {
      professionalId: fx.professionalId,
      serviceId: fx.serviceId,
      startsAt: at(DAY, '10:00'),
      mode: 'at_venue',
      source: 'direct_link',
      requestKey: 'invalida-cache',
      actor: { type: 'client', userId: fx.clientUserId },
      client: { userId: fx.clientUserId, name: 'Marta Sousa' },
      now: NOW,
    })

    const after = await slots({ useCache: true })
    expect(after.days[0]!.slots.map((s) => s.local)).not.toContain('10:00')
  })

  it('a segunda leitura nao volta a base para o mesmo retrato', async () => {
    await slots({ useCache: true })
    const size = availabilityCache.size
    await slots({ useCache: true })
    expect(availabilityCache.size).toBe(size)
    expect(size).toBeGreaterThan(0)
  })
})

describe('orcamento de desempenho (RN-048)', () => {
  it('um dia de um profissional fica abaixo de 150 ms', async () => {
    // Aquece ligacao e planos; o alvo e o estado estavel, nao o primeiro pedido.
    await slots({ useCache: false })

    const started = performance.now()
    for (let i = 0; i < 5; i++) await slots({ useCache: false })
    const perCall = (performance.now() - started) / 5

    expect(perCall).toBeLessThan(150)
  })

  it('trinta dias ficam abaixo de 400 ms', async () => {
    const range = { from: DAY, to: '2026-09-18' }
    await getSlotsFor(sql, fx.professionalId, fx.serviceId, range, 'at_venue', { now: NOW }, { useCache: false })

    const started = performance.now()
    const result = await getSlotsFor(
      sql,
      fx.professionalId,
      fx.serviceId,
      range,
      'at_venue',
      { now: NOW },
      { useCache: false },
    )
    const elapsed = performance.now() - started

    expect(result.days).toHaveLength(30)
    expect(elapsed).toBeLessThan(400)
  })
})

describe('resumo do dia para o indice do marketplace', () => {
  it('reflete o que a agenda tem livre', async () => {
    const empty = summarizeDay(
      await loadScheduleSnapshot(sql, fx.professionalId, DAY, DAY),
      DAY,
      { now: NOW },
    )
    expect(empty).toMatchObject({ hasFreeSlot: true, freeMinutes: 240, maxFreeBlockMin: 240 })

    await createBooking(sql, {
      professionalId: fx.professionalId,
      serviceId: fx.serviceId,
      startsAt: at(DAY, '10:00'),
      mode: 'at_venue',
      source: 'direct_link',
      requestKey: 'resumo',
      actor: { type: 'client', userId: fx.clientUserId },
      client: { userId: fx.clientUserId, name: 'Marta Sousa' },
      now: NOW,
    })

    const busy = summarizeDay(
      await loadScheduleSnapshot(sql, fx.professionalId, DAY, DAY),
      DAY,
      { now: NOW },
    )
    expect(busy.freeMinutes).toBe(180)
    expect(busy.maxFreeBlockMin).toBe(120)
  })
})
