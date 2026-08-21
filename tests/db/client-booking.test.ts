/**
 * Reserva pelo cliente, area do cliente, atribuicao e notificacoes (E-05, E-11 parcial).
 *
 * Criterios de aceite: US-021, US-022, US-030, US-031, US-032 e RN-090 a RN-096.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import { createBooking } from '@/server/booking/create'
import { rescheduleBooking } from '@/server/booking/reschedule'
import { expireStaleRequests, transition } from '@/server/booking/lifecycle'
import {
  cancellationTerms,
  listClientAppointments,
  loadClientAppointment,
} from '@/server/booking/client-queries'
import { recordAttribution, resolveSource } from '@/server/attribution/touches'
import { notifyAboutAppointment, notifyBothSides, unreadCount } from '@/server/notifications/send'
import { buildCalendarEvent } from '@/server/notifications/ics'
import { isQuietHour, sendDueReminders } from '@/server/jobs/reminders'
import { runScheduledJobs } from '@/server/jobs/run'
import { at, closeTestDb, seedProfessional, testDb, truncateAll, TZ, type Fixture } from './helpers'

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
    client: { userId: fx.clientUserId, name: 'Marta Sousa', email: 'cliente@exemplo.pt' },
    locationId: fx.locationId,
    now: NOW,
    ...overrides,
  })

describe('US-021 — reserva com confirmacao automatica', () => {
  it('cria confirmada e notifica os dois lados, com calendario para a cliente', async () => {
    const created = await book()
    expect(created.status).toBe('confirmed')

    await notifyBothSides(sql, created.id, {
      client: 'client_booking_confirmed',
      professional: 'professional_new_booking',
    })

    const rows = await sql<{ channel: string; template: string; delivery_status: string }[]>`
      SELECT channel, template, delivery_status FROM notifications ORDER BY channel, template
    `
    // RN-135: cada envio fica registado, e o registo in-app serve a caixa de entrada.
    expect(rows.filter((r) => r.channel === 'email').map((r) => r.template).sort()).toEqual([
      'client_booking_confirmed',
      'professional_new_booking',
    ])
    expect(rows.filter((r) => r.channel === 'in_app')).toHaveLength(2)
    expect(rows.every((r) => r.delivery_status === 'sent')).toBe(true)
  })

  it('o slot desaparece da disponibilidade publica logo apos a reserva', async () => {
    const { getSlotsFor } = await import('@/server/availability/service')
    const before = await getSlotsFor(
      sql, fx.professionalId, fx.serviceId, { from: DAY, to: DAY }, 'at_venue', { now: NOW },
      { useCache: false },
    )
    expect(before.days[0]!.slots.map((s) => s.local)).toContain('10:00')

    await book()

    const after = await getSlotsFor(
      sql, fx.professionalId, fx.serviceId, { from: DAY, to: DAY }, 'at_venue', { now: NOW },
      { useCache: false },
    )
    expect(after.days[0]!.slots.map((s) => s.local)).not.toContain('10:00')
  })

  it('submissao repetida por falha de rede cria apenas uma marcacao', async () => {
    const first = await book({ requestKey: 'retentativa' })
    const second = await book({ requestKey: 'retentativa' })

    expect(second.id).toBe(first.id)
    const [row] = await sql<{ count: number }[]>`SELECT count(*)::int FROM appointments`
    expect(row!.count).toBe(1)
  })

  it('o ficheiro de calendario descreve a marcacao', async () => {
    const created = await book()
    const ics = buildCalendarEvent({
      code: created.code,
      summary: 'Gel — Ana Ribeiro',
      startsAt: created.startsAt,
      endsAt: created.endsAt,
      organizerName: 'Ana Ribeiro',
      location: 'Estudio Alvalade, Rua A, 1',
    })

    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain(`UID:${created.code}@prihora.pt`)
    expect(ics).toContain('STATUS:CONFIRMED')
    // Virgulas na localizacao tem de ir escapadas (RFC 5545).
    expect(ics).toContain('LOCATION:Estudio Alvalade\\, Rua A\\, 1')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('um evento cancelado sai marcado como tal, para o calendario o remover', async () => {
    const ics = buildCalendarEvent({
      code: 'PRI-AAAAA',
      summary: 'Gel',
      startsAt: new Date(at(DAY, '10:00')),
      endsAt: new Date(at(DAY, '11:00')),
      organizerName: 'Ana',
      cancelled: true,
      sequence: 2,
    })
    expect(ics).toContain('STATUS:CANCELLED')
    expect(ics).toContain('METHOD:CANCEL')
    expect(ics).toContain('SEQUENCE:2')
  })
})

describe('US-022 — reserva com aprovacao', () => {
  beforeEach(async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bookingMode: 'approval' })
  })

  it('fica a aguardar, com prazo visivel, e o horario bloqueado', async () => {
    const created = await book()
    expect(created.status).toBe('requested')
    expect(created.approvalDeadlineAt).not.toBeNull()

    // RN-042: o slot fica bloqueado enquanto a profissional decide.
    await expect(book({ requestKey: 'outro-cliente' })).rejects.toMatchObject({
      code: 'SLOT_TAKEN',
    })
  })

  it('ao expirar, o cliente e notificado e o horario liberta-se', async () => {
    // RN-063 tem dois ramos: 24 h, ou o momento em que faltam min_notice para o inicio.
    // Um horario a 3 dias cai no ramo das 24 h — e so nesse caso o slot libertado ainda
    // e reservavel online. Quando vence o outro ramo, expirar e exatamente o instante
    // em que a antecedencia minima passa, e o horario so pode ser preenchido a mao.
    const target = at('2026-08-22', '12:00')
    const created = await book({ startsAt: target })
    expect(created.approvalDeadlineAt!.getTime()).toBe(NOW + 24 * 3_600_000)
    const past = created.approvalDeadlineAt!.getTime() + 1000

    const report = await runScheduledJobs(sql, past)
    expect(report.expired).toContain(created.id)

    const [notification] = await sql<{ template: string }[]>`
      SELECT template FROM notifications
       WHERE appointment_id = ${created.id} AND channel = 'in_app'
    `
    expect(notification!.template).toBe('client_booking_expired')

    // O horario volta a estar reservavel.
    const again = await book({ startsAt: target, requestKey: 'depois-de-expirar', now: past })
    expect(again.status).toBe('requested')
  })

  it('recusar leva o motivo ate ao cliente (RN-065)', async () => {
    const created = await book()
    await transition(sql, {
      appointmentId: created.id,
      to: 'declined',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'declined',
      reason: 'Estou de ferias nesse dia',
      now: NOW,
    })

    await notifyAboutAppointment(sql, {
      appointmentId: created.id,
      template: 'client_booking_declined',
      audience: 'client',
      reason: 'Estou de ferias nesse dia',
    })

    const [row] = await sql<{ payload: { text: string } }[]>`
      SELECT payload FROM notifications
       WHERE template = 'client_booking_declined' AND channel = 'in_app'
    `
    expect(row!.payload.text).toContain('Estou de ferias nesse dia')
  })
})

describe('area do cliente', () => {
  it('separa proximas de anteriores', async () => {
    const upcoming = await book({ startsAt: at(DAY, '10:00') })
    const old = await book({
      startsAt: at('2026-08-18', '10:00'),
      requestKey: 'passada',
      validation: 'manual',
      source: 'manual',
      actor: { type: 'professional', userId: fx.userId },
    })

    const lists = await listClientAppointments(sql, fx.clientUserId, NOW)
    expect(lists.upcoming.map((a) => a.code)).toEqual([upcoming.code])
    expect(lists.past.map((a) => a.code)).toEqual([old.code])
  })

  it('so devolve marcacoes de quem as fez', async () => {
    const created = await book()
    const [outro] = await sql<{ id: string }[]>`
      INSERT INTO users (email, name) VALUES ('intruso@exemplo.pt', 'Intruso') RETURNING id
    `
    // O codigo publico nao e credencial: quem o adivinhar continua a nao ver nada.
    expect(await loadClientAppointment(sql, outro!.id, created.code)).toBeNull()
    expect(await loadClientAppointment(sql, fx.clientUserId, created.code)).not.toBeNull()
  })
})

describe('US-030 — cancelar', () => {
  it('dentro da janela cancela sem penalizacao e liberta o horario', async () => {
    const created = await book({ startsAt: at(DAY, '10:00') })
    const appointment = (await loadClientAppointment(sql, fx.clientUserId, created.code))!

    // Janela livre de 12 h; faltam 24 h.
    const terms = cancellationTerms(appointment, NOW)
    expect(terms.withinFreeWindow).toBe(true)
    expect(terms.canCancel).toBe(true)

    await transition(sql, {
      appointmentId: created.id,
      to: 'cancelled_by_client',
      actor: { type: 'client', userId: fx.clientUserId },
      eventType: 'cancelled',
      payload: { late: false },
      now: NOW,
    })

    const again = await book({ requestKey: 'apos-cancelar' })
    expect(again.status).toBe('confirmed')
  })

  it('fora da janela continua possivel, mas fica registado como tardio (RN-081)', async () => {
    const created = await book({ startsAt: at(DAY, '10:00') })
    const appointment = (await loadClientAppointment(sql, fx.clientUserId, created.code))!

    // Quatro horas antes: fora da janela livre de 12 h.
    const lateNow = at(DAY, '06:00')
    const terms = cancellationTerms(appointment, lateNow)
    expect(terms.withinFreeWindow).toBe(false)
    expect(terms.canCancel).toBe(true)

    await transition(sql, {
      appointmentId: created.id,
      to: 'cancelled_by_client',
      actor: { type: 'client', userId: fx.clientUserId },
      eventType: 'cancelled',
      payload: { late: true, hours_before: 4 },
      now: lateNow,
    })

    const [event] = await sql<{ payload: { late: boolean } }[]>`
      SELECT payload FROM appointment_events
       WHERE appointment_id = ${created.id} AND type = 'cancelled'
    `
    expect(event!.payload.late).toBe(true)
  })
})

describe('US-031 — remarcar', () => {
  it('deixa de estar disponivel apos duas remarcacoes (RN-083)', async () => {
    let current = await book({ startsAt: at(DAY, '09:00') })

    for (const [index, hour] of ['10:00', '11:00'].entries()) {
      current = await rescheduleBooking(sql, {
        appointmentId: current.id,
        startsAt: at(DAY, hour),
        requestKey: `remarcacao-${index}`,
        actor: { type: 'client', userId: fx.clientUserId },
        now: NOW,
      })
    }

    const appointment = (await loadClientAppointment(sql, fx.clientUserId, current.code))!
    expect(appointment.rescheduleCount).toBe(2)
    expect(cancellationTerms(appointment, NOW).canReschedule).toBe(false)
  })

  it('se o novo horario falhar, a original mantem-se inalterada', async () => {
    const original = await book({ startsAt: at(DAY, '09:00') })
    await book({
      startsAt: at(DAY, '11:00'),
      requestKey: 'ocupa-destino',
      client: { name: 'Outra', phone: '+351911000000' },
      actor: { type: 'professional', userId: fx.userId },
      validation: 'manual',
      source: 'manual',
    })

    await expect(
      rescheduleBooking(sql, {
        appointmentId: original.id,
        startsAt: at(DAY, '11:00'),
        requestKey: 'falha',
        actor: { type: 'client', userId: fx.clientUserId },
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: 'SLOT_TAKEN' })

    const appointment = (await loadClientAppointment(sql, fx.clientUserId, original.code))!
    expect(appointment.status).toBe('confirmed')
    expect(appointment.startsAt.getTime()).toBe(at(DAY, '09:00'))
  })
})

describe('atribuicao de origem (doc 04, 4.5)', () => {
  it('RN-092 — o primeiro contacto e imutavel', async () => {
    const created = await book()
    const resolved = await resolveSource(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      observed: 'marketplace',
      now: NOW,
    })
    await recordAttribution(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      appointmentId: created.id,
      resolved,
      now: NOW,
    })

    // Tem de ser um valor diferente do gravado: o trigger recusa alteracoes, nao
    // escritas que nao alteram nada.
    expect(resolved.source).toBe('marketplace')
    await expect(
      sql`
        UPDATE attribution_touches SET first_source = 'direct_link'
         WHERE client_user_id = ${fx.clientUserId}
      `,
    ).rejects.toThrow(/imutavel/)
  })

  it('RN-093 — descobriu no marketplace, reservou pelo link: conta como marketplace', async () => {
    await sql`
      INSERT INTO attribution_touches (client_user_id, professional_id, first_source, first_seen_at)
      VALUES (${fx.clientUserId}, ${fx.professionalId}, 'marketplace', ${new Date(NOW - 10 * 86_400_000)})
    `

    const resolved = await resolveSource(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      observed: 'direct_link',
      now: NOW,
    })
    expect(resolved.source).toBe('marketplace')
    expect(resolved.commissionable).toBe(true)
  })

  it('passada a janela de 30 dias, vale a navegacao observada', async () => {
    await sql`
      INSERT INTO attribution_touches (client_user_id, professional_id, first_source, first_seen_at)
      VALUES (${fx.clientUserId}, ${fx.professionalId}, 'marketplace', ${new Date(NOW - 45 * 86_400_000)})
    `

    const resolved = await resolveSource(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      observed: 'direct_link',
      now: NOW,
    })
    expect(resolved.source).toBe('direct_link')
    expect(resolved.commissionable).toBe(false)
  })

  it('RN-094 — cliente que ja estava na base do profissional e dele', async () => {
    // A profissional ja tinha esta cliente no seu caderno.
    await sql`
      INSERT INTO client_records (professional_id, name, email, source)
      VALUES (${fx.professionalId}, 'Marta Sousa', 'cliente@exemplo.pt', 'manual')
    `

    const resolved = await resolveSource(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      observed: 'marketplace',
      now: NOW,
    })
    expect(resolved.preExistingClient).toBe(true)
    expect(resolved.source).toBe('direct_link')
    expect(resolved.commissionable).toBe(false)
  })

  it('RN-095 — so a primeira marcacao do par e comissionavel', async () => {
    const first = await book({ requestKey: 'primeira' })
    const resolvedFirst = await resolveSource(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      observed: 'marketplace',
      now: NOW,
    })
    expect(resolvedFirst.commissionable).toBe(true)

    await recordAttribution(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      appointmentId: first.id,
      resolved: resolvedFirst,
      now: NOW,
    })

    const resolvedSecond = await resolveSource(sql, {
      professionalId: fx.professionalId,
      clientUserId: fx.clientUserId,
      observed: 'marketplace',
      now: NOW,
    })
    expect(resolvedSecond.isFirstBooking).toBe(false)
    expect(resolvedSecond.commissionable).toBe(false)
  })

  it('sem conta nao ha par a que prender a atribuicao', async () => {
    const resolved = await resolveSource(sql, {
      professionalId: fx.professionalId,
      clientUserId: null,
      observed: 'marketplace',
      now: NOW,
    })
    expect(resolved.commissionable).toBe(false)
  })
})

describe('lembretes (RN-130, RN-134)', () => {
  it('nao envia entre as 22:00 e as 08:00', () => {
    // 23:10 local, atendimento so as 10:00 de amanha: espera.
    expect(isQuietHour(at(DAY, '23:10'), at('2026-08-21', '10:00'), TZ)).toBe(true)
    // 08:30 local: pode.
    expect(isQuietHour(at(DAY, '08:30'), at('2026-08-21', '10:00'), TZ)).toBe(false)
    // 06:00 local com atendimento as 07:00 do mesmo dia: envia na mesma, ou perde o sentido.
    expect(isQuietHour(at(DAY, '06:00'), at(DAY, '07:00'), TZ)).toBe(false)
  })

  it('envia o lembrete de 24 h uma unica vez', async () => {
    const created = await book({ startsAt: at(DAY, '10:00') })
    const dayBefore = at('2026-08-19', '11:00')

    const first = await sendDueReminders(sql, dayBefore)
    expect(first.sent).toBe(1)

    // Correr o job outra vez nao repete o envio.
    const second = await sendDueReminders(sql, dayBefore)
    expect(second.sent).toBe(0)

    const [row] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM notifications
       WHERE appointment_id = ${created.id} AND type = 'reminder_24h' AND channel = 'in_app'
    `
    expect(row!.count).toBe(1)
  })

  it('nao lembra marcacoes que ja nao estao confirmadas', async () => {
    const created = await book({ startsAt: at(DAY, '10:00') })
    await transition(sql, {
      appointmentId: created.id,
      to: 'cancelled_by_client',
      actor: { type: 'client', userId: fx.clientUserId },
      eventType: 'cancelled',
      now: NOW,
    })

    expect((await sendDueReminders(sql, at('2026-08-19', '11:00'))).sent).toBe(0)
  })
})

describe('caixa de entrada in-app (RN-132)', () => {
  it('conta as nao lidas do utilizador', async () => {
    const created = await book()
    await notifyAboutAppointment(sql, {
      appointmentId: created.id,
      template: 'client_booking_confirmed',
      audience: 'client',
    })

    expect(await unreadCount(sql, fx.clientUserId)).toBe(1)

    await sql`UPDATE notifications SET read_at = now() WHERE user_id = ${fx.clientUserId}`
    expect(await unreadCount(sql, fx.clientUserId)).toBe(0)
  })

  it('uma marcacao manual de cliente sem conta nao gera notificacao', async () => {
    const created = await book({
      requestKey: 'sem-conta',
      validation: 'manual',
      source: 'manual',
      actor: { type: 'professional', userId: fx.userId },
      client: { name: 'Cliente do caderno', phone: '+351919999999' },
    })

    const result = await notifyAboutAppointment(sql, {
      appointmentId: created.id,
      template: 'client_booking_confirmed',
      audience: 'client',
    })
    expect(result).toMatchObject({ sent: false, skipped: 'sem_conta' })
  })
})
