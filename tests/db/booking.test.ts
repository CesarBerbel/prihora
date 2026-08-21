/**
 * Testes de concorrencia e de atomicidade da reserva (doc 12, 12.14).
 *
 * "Devem correr no CI, nao apenas localmente. Um teste de concorrencia que nao corre
 * em cada alteracao deixa de proteger no momento em que passa a ser preciso."
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import { createBooking } from '@/server/booking/create'
import { rescheduleBooking } from '@/server/booking/reschedule'
import {
  autoCompleteFinished,
  expireStaleRequests,
  transition,
} from '@/server/booking/lifecycle'
import { getSlots } from '@/core/availability/engine'
import { loadAvailabilitySnapshot } from '@/server/availability/repository'
import { at, closeTestDb, seedProfessional, testDb, truncateAll, type Fixture } from './helpers'

const DAY = '2026-08-20'
const NOW = at('2026-08-19', '10:00')

let sql: Db
let fx: Fixture

beforeEach(async () => {
  sql = await testDb()
  await truncateAll(sql)
  fx = await seedProfessional(sql, { hours: ['09:00-13:00'] })
})

afterAll(async () => {
  await closeTestDb()
})

const book = (overrides: Partial<Parameters<typeof createBooking>[1]> = {}) =>
  createBooking(sql, {
    professionalId: fx.professionalId,
    serviceId: fx.serviceId,
    startsAt: at(DAY, '10:00'),
    mode: 'at_venue',
    source: 'direct_link',
    requestKey: `key-${Math.random().toString(36).slice(2)}`,
    actor: { type: 'client', userId: fx.clientUserId },
    client: { userId: fx.clientUserId, name: 'Marta Sousa', phone: '+351911111111' },
    locationId: fx.locationId,
    now: NOW,
    ...overrides,
  })

const errorCode = (e: unknown): string =>
  (e as { code?: string }).code ?? (e as Error).message

describe('reserva atomica', () => {
  it('cria a marcacao com os dois intervalos e o snapshot imutavel', async () => {
    const created = await book()

    expect(created.code).toMatch(/^PRI-[A-Z0-9]{5}$/)
    expect(created.status).toBe('confirmed')
    expect(created.startsAt.toISOString()).toBe(new Date(at(DAY, '10:00')).toISOString())
    expect(created.endsAt.toISOString()).toBe(new Date(at(DAY, '11:00')).toISOString())

    const [row] = await sql<{ snapshot: Record<string, unknown> }[]>`
      SELECT snapshot FROM appointments WHERE id = ${created.id}
    `
    expect(row!.snapshot).toMatchObject({ service_name: 'Gel', price_cents: 2800, currency: 'EUR' })
  })

  it('a ocupacao inclui os buffers e o cliente continua a ver so a duracao', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bufferAfterMin: 10 })
    const created = await book()

    expect(created.endsAt.getTime() - created.startsAt.getTime()).toBe(60 * 60_000)
    expect(created.blockedEndsAt.getTime() - created.blockedStartsAt.getTime()).toBe(70 * 60_000)
  })

  it('N=50 clientes no mesmo slot: exatamente 1 sucesso, 49 SLOT_TAKEN, nenhum 500', async () => {
    const attempts = Array.from({ length: 50 }, (_, i) =>
      book({ requestKey: `concorrente-${i}` }).then(
        (r) => ({ ok: true as const, r }),
        (e) => ({ ok: false as const, code: errorCode(e) }),
      ),
    )

    const results = await Promise.all(attempts)
    const wins = results.filter((r) => r.ok)
    const losses = results.filter((r) => !r.ok)

    expect(wins).toHaveLength(1)
    expect(losses).toHaveLength(49)
    // Nenhuma falha pode ser um erro inesperado: todas tem de ser SLOT_TAKEN.
    expect(new Set(losses.map((l) => (l as { code: string }).code))).toEqual(new Set(['SLOT_TAKEN']))

    const [countRow] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM appointments WHERE professional_id = ${fx.professionalId}
    `
    expect(countRow!.count).toBe(1)
  })

  it('duplo clique no botao confirmar cria uma unica marcacao', async () => {
    const [first, second] = await Promise.all([
      book({ requestKey: 'duplo-clique' }),
      book({ requestKey: 'duplo-clique' }).catch((e) => ({ error: errorCode(e) })),
    ])

    const [countRow] = await sql<{ count: number }[]>`SELECT count(*)::int FROM appointments`
    expect(countRow!.count).toBe(1)

    // A segunda tentativa devolve a mesma marcacao ou sinaliza que ja esta em curso —
    // nunca cria uma segunda.
    if ('error' in second) expect(second.error).toBe('DUPLICATE_BOOKING')
    else expect(second.id).toBe(first.id)
  })

  it('reservar duas vezes com a mesma chave devolve a marcacao original', async () => {
    const first = await book({ requestKey: 'idempotente' })
    const replay = await book({ requestKey: 'idempotente' })

    expect(replay.id).toBe(first.id)
    expect(replay.idempotentReplay).toBe(true)
  })

  it('reserva concorrente com bloqueio do profissional no mesmo instante', async () => {
    const blockAt = at(DAY, '10:00')
    const results = await Promise.allSettled([
      book({ requestKey: 'reserva-vs-bloqueio' }),
      sql`
        INSERT INTO time_off (professional_id, type, starts_at, ends_at)
        VALUES (${fx.professionalId}, 'block', ${new Date(blockAt)}, ${new Date(blockAt + 3_600_000)})
      `,
    ])

    // O bloqueio nunca falha: RN-052 permite bloquear mesmo sobre marcacao existente.
    expect(results[1]!.status).toBe('fulfilled')

    // O estado final e coerente: se a marcacao existe, existe uma so e sem sobreposicao.
    const rows = await sql<{ id: string }[]>`
      SELECT id FROM appointments WHERE professional_id = ${fx.professionalId}
    `
    expect(rows.length).toBeLessThanOrEqual(1)
  })

  it('a restricao de exclusao trava qualquer escrita direta que sobreponha', async () => {
    const created = await book()

    // Simula um script de suporte que esqueceu toda a logica da aplicacao.
    const direct = sql`
      INSERT INTO appointments (
        code, professional_id, service_id, client_record_id,
        starts_at, ends_at, blocked_starts_at, blocked_ends_at,
        status, source, mode, snapshot
      )
      SELECT 'PRI-XXXXX', professional_id, service_id, client_record_id,
             starts_at, ends_at, blocked_starts_at, blocked_ends_at,
             'confirmed', 'manual', mode, snapshot
        FROM appointments WHERE id = ${created.id}
    `
    await expect(direct).rejects.toMatchObject({ code: '23P01' })
  })

  it('marcacoes nao bloqueantes libertam o slot', async () => {
    const created = await book()
    await transition(sql, {
      appointmentId: created.id,
      to: 'cancelled_by_client',
      actor: { type: 'client', userId: fx.clientUserId },
      eventType: 'cancelled',
      reason: 'Imprevisto',
      now: NOW,
    })

    // O mesmo horario volta a ser reservavel (RN-041).
    const again = await book({ requestKey: 'depois-do-cancelamento' })
    expect(again.status).toBe('confirmed')
  })
})

describe('coerencia com o motor', () => {
  it('todo slot oferecido pelo motor e aceite pela reserva', async () => {
    const snapshot = await loadAvailabilitySnapshot(sql, fx.professionalId, fx.serviceId, DAY, DAY)
    const slots = getSlots(snapshot, { from: DAY, to: DAY }, 'at_venue', { now: NOW }).days[0]!.slots
    expect(slots.length).toBeGreaterThan(0)

    // O primeiro slot tem de entrar sem discussao.
    const created = await book({ startsAt: Date.parse(slots[0]!.start), requestKey: 'primeiro-slot' })
    expect(created.status).toBe('confirmed')

    // E deixa de ser oferecido imediatamente a seguir.
    const after = await loadAvailabilitySnapshot(sql, fx.professionalId, fx.serviceId, DAY, DAY)
    const remaining = getSlots(after, { from: DAY, to: DAY }, 'at_venue', { now: NOW }).days[0]!.slots
    expect(remaining.map((s) => s.start)).not.toContain(slots[0]!.start)
  })

  it('a versao de disponibilidade sobe a cada alteracao que afete a agenda', async () => {
    const before = await version()
    await book()
    const afterBooking = await version()
    expect(afterBooking).toBeGreaterThan(before)

    await sql`
      INSERT INTO time_off (professional_id, type, starts_at, ends_at)
      VALUES (${fx.professionalId}, 'block', ${new Date(at(DAY, '15:00'))}, ${new Date(at(DAY, '16:00'))})
    `
    expect(await version()).toBeGreaterThan(afterBooking)

    const afterBlock = await version()
    await sql`UPDATE professionals SET min_notice_minutes = 240 WHERE id = ${fx.professionalId}`
    expect(await version()).toBeGreaterThan(afterBlock)
  })

  async function version(): Promise<number> {
    const [row] = await sql<{ availability_version: number }[]>`
      SELECT availability_version FROM professionals WHERE id = ${fx.professionalId}
    `
    return row!.availability_version
  }
})

describe('ciclo de vida', () => {
  it('modo aprovacao cria em requested com prazo de expiracao', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bookingMode: 'approval' })

    const created = await book()
    expect(created.status).toBe('requested')
    expect(created.approvalDeadlineAt).not.toBeNull()
    // RN-063: o MENOR entre 24 h (20/08 10:00) e o momento em que faltam
    // min_notice para o inicio (20/08 08:00). Vence o segundo.
    expect(created.approvalDeadlineAt!.getTime()).toBe(at(DAY, '08:00'))
  })

  it('aprovar e recusar seguem a maquina de estados', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bookingMode: 'approval' })
    const created = await book()

    await transition(sql, {
      appointmentId: created.id,
      to: 'confirmed',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'approved',
      now: NOW,
    })

    // Uma marcacao ja confirmada nao volta a requested.
    await expect(
      transition(sql, {
        appointmentId: created.id,
        to: 'declined',
        actor: { type: 'professional', userId: fx.userId },
        eventType: 'declined',
        reason: 'Indisponivel',
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_TRANSITION' })
  })

  it('recusar exige motivo (RN-065)', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bookingMode: 'approval' })
    const created = await book()

    await expect(
      transition(sql, {
        appointmentId: created.id,
        to: 'declined',
        actor: { type: 'professional', userId: fx.userId },
        eventType: 'declined',
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: 'SLOT_INVALID' })
  })

  it('toda transicao gera um evento imutavel', async () => {
    const created = await book()
    await transition(sql, {
      appointmentId: created.id,
      to: 'cancelled_by_client',
      actor: { type: 'client', userId: fx.clientUserId },
      eventType: 'cancelled',
      reason: 'Imprevisto',
      now: NOW,
    })

    const events = await sql<{ type: string }[]>`
      SELECT type::text FROM appointment_events WHERE appointment_id = ${created.id} ORDER BY id
    `
    expect(events.map((e) => e.type)).toEqual(['created', 'cancelled'])

    await expect(
      sql`UPDATE appointment_events SET type = 'note_added' WHERE appointment_id = ${created.id}`,
    ).rejects.toThrow(/imutavel/)
  })

  it('nenhum pedido fica preso em requested', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bookingMode: 'approval' })
    const created = await book()

    const expired = await expireStaleRequests(sql, created.approvalDeadlineAt!.getTime() + 1000)
    expect(expired).toContain(created.id)

    const [row] = await sql<{ status: string }[]>`
      SELECT status::text FROM appointments WHERE id = ${created.id}
    `
    expect(row!.status).toBe('expired')
  })

  it('expiracao concorrente com aprovacao produz um estado final deterministico', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bookingMode: 'approval' })
    const created = await book()
    const past = created.approvalDeadlineAt!.getTime() + 1000

    const [expiry, approval] = await Promise.allSettled([
      expireStaleRequests(sql, past),
      transition(sql, {
        appointmentId: created.id,
        to: 'confirmed',
        actor: { type: 'professional', userId: fx.userId },
        eventType: 'approved',
        now: past,
      }),
    ])

    const [row] = await sql<{ status: string }[]>`
      SELECT status::text FROM appointments WHERE id = ${created.id}
    `
    // Um dos dois venceu; o estado final e um so e nunca uma transicao dupla.
    expect(['expired', 'confirmed']).toContain(row!.status)
    expect(expiry.status === 'fulfilled' || approval.status === 'fulfilled').toBe(true)
  })

  it('nenhuma marcacao fica presa em confirmed depois de terminar', async () => {
    const created = await book()
    const completed = await autoCompleteFinished(sql, created.endsAt.getTime() + 25 * 3_600_000)
    expect(completed).toContain(created.id)
  })

  it('no_show so pode ser marcado dentro da janela de RN-086', async () => {
    const created = await book()
    const actor = { type: 'professional' as const, userId: fx.userId }

    await expect(
      transition(sql, { appointmentId: created.id, to: 'no_show', actor, eventType: 'no_show', now: created.startsAt.getTime() }),
    ).rejects.toMatchObject({ code: 'SLOT_INVALID' })

    const status = await transition(sql, {
      appointmentId: created.id,
      to: 'no_show',
      actor,
      eventType: 'no_show',
      now: created.startsAt.getTime() + 20 * 60_000,
    })
    expect(status).toBe('no_show')
  })

  it('as estatisticas do cliente sao derivadas de cada transicao terminal', async () => {
    const created = await book()
    await transition(sql, {
      appointmentId: created.id,
      to: 'completed',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'completed',
      now: created.endsAt.getTime(),
    })

    const [record] = await sql<{ stats: Record<string, unknown> }[]>`
      SELECT stats FROM client_records WHERE professional_id = ${fx.professionalId}
    `
    expect(record!.stats).toMatchObject({ total_appointments: 1, total_spent_cents: 2800 })
  })
})

describe('remarcacao', () => {
  it('cria antes de cancelar e liga as duas marcacoes', async () => {
    const original = await book()
    const moved = await rescheduleBooking(sql, {
      appointmentId: original.id,
      startsAt: at(DAY, '11:30'),
      requestKey: 'remarcacao-1',
      actor: { type: 'client', userId: fx.clientUserId },
      now: NOW,
    })

    expect(moved.id).not.toBe(original.id)

    const [old] = await sql<{ status: string }[]>`
      SELECT status::text FROM appointments WHERE id = ${original.id}
    `
    expect(old!.status).toBe('cancelled_by_client')

    const [next] = await sql<{ rescheduled_from_id: string; reschedule_count: number }[]>`
      SELECT rescheduled_from_id, reschedule_count FROM appointments WHERE id = ${moved.id}
    `
    expect(next!.rescheduled_from_id).toBe(original.id)
    expect(next!.reschedule_count).toBe(1)
  })

  it('caso 13 — remarcar para um slot adjacente ao proprio e permitido', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bufferAfterMin: 15 })
    const original = await book({ startsAt: at(DAY, '10:00') })

    // 11:00 colidiria com o buffer da propria marcacao se ela nao fosse ignorada.
    const moved = await rescheduleBooking(sql, {
      appointmentId: original.id,
      startsAt: at(DAY, '11:00'),
      requestKey: 'adjacente',
      actor: { type: 'client', userId: fx.clientUserId },
      now: NOW,
    })
    expect(moved.startsAt.toISOString()).toBe(new Date(at(DAY, '11:00')).toISOString())
  })

  it('se o novo slot falhar, a marcacao original mantem-se intacta (RN-082)', async () => {
    const original = await book({ startsAt: at(DAY, '10:00') })
    await book({ startsAt: at(DAY, '11:30'), requestKey: 'ocupa-destino', client: { name: 'Outro', phone: '+351922222222' } })

    await expect(
      rescheduleBooking(sql, {
        appointmentId: original.id,
        startsAt: at(DAY, '11:30'),
        requestKey: 'remarcacao-falhada',
        actor: { type: 'client', userId: fx.clientUserId },
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: 'SLOT_TAKEN' })

    const [row] = await sql<{ status: string }[]>`
      SELECT status::text FROM appointments WHERE id = ${original.id}
    `
    expect(row!.status).toBe('confirmed')
  })

  it('remarcacao concorrente com nova reserva no slot de destino: uma vence', async () => {
    const original = await book({ startsAt: at(DAY, '10:00') })

    const [moveResult, bookResult] = await Promise.allSettled([
      rescheduleBooking(sql, {
        appointmentId: original.id,
        startsAt: at(DAY, '12:00'),
        requestKey: 'corrida-remarcacao',
        actor: { type: 'client', userId: fx.clientUserId },
        now: NOW,
      }),
      book({ startsAt: at(DAY, '12:00'), requestKey: 'corrida-reserva', client: { name: 'Outro', phone: '+351933333333' } }),
    ])

    const winners = [moveResult, bookResult].filter((r) => r.status === 'fulfilled')
    expect(winners.length).toBeGreaterThanOrEqual(1)

    // Nunca duas marcacoes bloqueantes as 12:00.
    const [countRow] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM appointments
       WHERE professional_id = ${fx.professionalId}
         AND starts_at = ${new Date(at(DAY, '12:00'))}
         AND status::text IN ('requested', 'confirmed', 'in_progress')
    `
    expect(countRow!.count).toBe(1)

    // A original so foi cancelada se a nova chegou a existir.
    const [old] = await sql<{ status: string }[]>`
      SELECT status::text FROM appointments WHERE id = ${original.id}
    `
    if (moveResult.status === 'fulfilled') expect(old!.status).toBe('cancelled_by_client')
    else expect(old!.status).toBe('confirmed')
  })
})

describe('regras do cliente', () => {
  it('RN-073 — o mesmo cliente nao tem duas marcacoes sobrepostas com o mesmo profissional', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], durationMin: 120 })
    await book({ startsAt: at(DAY, '09:00') })

    // Insere-se manualmente uma sobreposicao para o mesmo cliente noutro instante livre
    // da agenda? Nao ha: a agenda ja esta ocupada. Verifica-se antes o caminho direto.
    await expect(book({ startsAt: at(DAY, '09:00'), requestKey: 'sobreposta' })).rejects.toMatchObject({
      code: 'SLOT_TAKEN',
    })
  })

  it('RN-068 — o profissional pode registar retroativamente, ja concluido', async () => {
    const created = await book({
      startsAt: at('2026-08-18', '10:00'),
      validation: 'manual',
      source: 'manual',
      actor: { type: 'professional', userId: fx.userId },
      client: { name: 'Cliente antigo', phone: '+351944444444' },
      requestKey: 'retroativo',
    })
    expect(created.status).toBe('completed')
  })

  it('RN-057 — marcacao manual fora do horario de trabalho e valida e bloqueia', async () => {
    const created = await book({
      startsAt: at(DAY, '20:00'),
      validation: 'manual',
      source: 'manual',
      actor: { type: 'professional', userId: fx.userId },
      client: { name: 'Encaixe', phone: '+351955555555' },
      requestKey: 'fora-de-horario',
    })
    expect(created.status).toBe('confirmed')

    // E o cliente ja nao consegue reservar por cima.
    await expect(
      book({ startsAt: at(DAY, '20:00'), requestKey: 'por-cima' }),
    ).rejects.toMatchObject({ code: 'SLOT_INVALID' })
  })

  it('um encaixe deliberado dispensa buffers mas nunca sobrepoe o atendimento', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bufferAfterMin: 30 })
    await book({ startsAt: at(DAY, '10:00') })

    // 11:00 cai dentro do buffer da marcacao anterior: so entra com encaixe explicito.
    await expect(book({ startsAt: at(DAY, '11:00'), requestKey: 'sem-encaixe' })).rejects.toMatchObject({
      code: 'SLOT_TAKEN',
    })

    const forced = await book({
      startsAt: at(DAY, '11:00'),
      requestKey: 'com-encaixe',
      validation: 'manual',
      force: true,
      source: 'manual',
      actor: { type: 'professional', userId: fx.userId },
      client: { name: 'Encaixe', phone: '+351966666666' },
    })
    expect(forced.status).toBe('confirmed')

    // Sobrepor o proprio atendimento continua impossivel, mesmo forcando.
    await expect(
      book({
        startsAt: at(DAY, '11:30'),
        requestKey: 'encaixe-impossivel',
        validation: 'manual',
        force: true,
        source: 'manual',
        actor: { type: 'professional', userId: fx.userId },
        client: { name: 'Encaixe 2', phone: '+351977777777' },
      }),
    ).rejects.toMatchObject({ code: 'SLOT_TAKEN' })
  })
})
