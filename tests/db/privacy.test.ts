/**
 * RGPD (E-15), contra a base real.
 *
 * Criterios de aceite: US-110, RN-011 e o diagrama de eliminacao do doc 09 §9.5.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import { hasConsent, loadConsents, setConsent } from '@/server/privacy/consents'
import { buildDataExport, renderReadableExport } from '@/server/privacy/export'
import { deleteAccount } from '@/server/privacy/deletion'
import { applyRetention, overdueDataRequests } from '@/server/jobs/retention'
import { CONSENT_PURPOSES, POLICY_VERSION } from '@/core/privacy/policy'
import { createBooking } from '@/server/booking/create'
import { transition } from '@/server/booking/lifecycle'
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
    client: { userId: fx.clientUserId, name: 'Marta Sousa', email: 'cliente@exemplo.pt' },
    now: NOW,
    ...overrides,
  })

describe('consentimentos', () => {
  it('o silencio nunca vale como consentimento', async () => {
    const consents = await loadConsents(sql, fx.clientUserId)
    expect(consents).toHaveLength(CONSENT_PURPOSES.length)
    expect(consents.every((c) => !c.granted)).toBe(true)
    expect(await hasConsent(sql, fx.clientUserId, 'marketing')).toBe(false)
  })

  it('guarda a versao do texto aceite, sem a qual nao demonstra nada', async () => {
    await setConsent(sql, fx.clientUserId, 'marketing', true, { source: 'conta', ip: '10.0.0.1' })

    const [row] = await sql<{ policy_version: string; ip: string; granted_at: Date | null }[]>`
      SELECT policy_version, ip::text AS ip, granted_at FROM consents
       WHERE user_id = ${fx.clientUserId} AND purpose = 'marketing'
    `
    expect(row!.policy_version).toBe(POLICY_VERSION)
    // `inet` devolve a forma canonica com mascara; o que importa e o endereco.
    expect(row!.ip).toMatch(/^10\.0\.0\.1(\/32)?$/)
    expect(row!.granted_at).not.toBeNull()
    expect(await hasConsent(sql, fx.clientUserId, 'marketing')).toBe(true)
  })

  it('revogar nao apaga a linha: apagaria a prova de que houve consentimento', async () => {
    await setConsent(sql, fx.clientUserId, 'analytics', true)
    await setConsent(sql, fx.clientUserId, 'analytics', false)

    const [row] = await sql<{ granted: boolean; granted_at: Date | null; revoked_at: Date | null }[]>`
      SELECT granted, granted_at, revoked_at FROM consents
       WHERE user_id = ${fx.clientUserId} AND purpose = 'analytics'
    `
    expect(row!.granted).toBe(false)
    expect(row!.revoked_at).not.toBeNull()
    // O momento em que foi dado nao se perde.
    expect(row!.granted_at).not.toBeNull()
    expect(await hasConsent(sql, fx.clientUserId, 'analytics')).toBe(false)
  })

  it('um consentimento de uma versao anterior da politica deixa de valer', async () => {
    await setConsent(sql, fx.clientUserId, 'marketing', true)
    await sql`
      UPDATE consents SET policy_version = '2020-01-01' WHERE user_id = ${fx.clientUserId}
    `
    expect(await hasConsent(sql, fx.clientUserId, 'marketing')).toBe(false)
  })
})

describe('US-110 — exportacao', () => {
  it('separa os dados da conta dos que o profissional guarda (AD-05)', async () => {
    await book()
    await sql`
      UPDATE client_records SET notes = 'Alergica a acetona'
       WHERE professional_id = ${fx.professionalId}
    `

    const data = await buildDataExport(sql, fx.clientUserId)

    // Parte 1: da responsabilidade da Prihora.
    const identity = data.a_sua_conta.identificacao as Record<string, unknown>
    expect(identity.email).toBe('cliente@exemplo.pt')
    expect((data.a_sua_conta.marcacoes as unknown[]).length).toBe(1)

    // Parte 2: da responsabilidade do profissional, com o responsavel identificado.
    expect(data.dados_guardados_por_profissionais).toHaveLength(1)
    const record = data.dados_guardados_por_profissionais[0]!
    expect(record.responsavel_pelo_tratamento).toBe('Ana Ribeiro')
    // As notas privadas sao dados pessoais do titular e entram na exportacao.
    expect((record.ficha as Record<string, unknown>).notas_do_profissional).toBe('Alergica a acetona')
  })

  it('a versao legivel diz o mesmo que o JSON', async () => {
    await book()
    const data = await buildDataExport(sql, fx.clientUserId)
    const text = renderReadableExport(data)

    expect(text).toContain('OS SEUS DADOS NA PRIHORA')
    expect(text).toContain('cliente@exemplo.pt')
    expect(text).toContain('Ana Ribeiro')
    expect(text).toContain('DADOS GUARDADOS POR PROFISSIONAIS')
  })

  it('uma conta sem nada exporta na mesma, sem rebentar', async () => {
    const [solo] = await sql<{ id: string }[]>`
      INSERT INTO users (email, name) VALUES ('solo@exemplo.pt', 'Solo') RETURNING id
    `
    const data = await buildDataExport(sql, solo!.id)
    expect(data.a_sua_conta.marcacoes).toEqual([])
    expect(data.dados_guardados_por_profissionais).toEqual([])
  })
})

describe('US-110 e RN-011 — eliminacao', () => {
  it('anonimiza a identificacao mas conserva a marcacao concluida', async () => {
    const created = await book()
    await transition(sql, {
      appointmentId: created.id,
      to: 'completed',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'completed',
      now: created.endsAt.getTime(),
    })

    const summary = await deleteAccount(sql, fx.clientUserId)
    expect(summary.retainedAppointments).toBe(1)
    expect(summary.cancelledAppointments).toBe(0)

    const [user] = await sql<
      { name: string; email: string | null; phone: string | null; status: string; anonymized_at: Date | null }[]
    >`
      SELECT name, email, phone, status::text AS status, anonymized_at
        FROM users WHERE id = ${fx.clientUserId}
    `
    expect(user!.name).toBe('Cliente removido')
    expect(user!.email).toBeNull()
    expect(user!.phone).toBeNull()
    expect(user!.status).toBe('deleted')
    expect(user!.anonymized_at).not.toBeNull()

    // A marcacao fica — sem ligacao a conta, que e o que a torna compativel com o
    // apagamento. O profissional continua a poder justificar a sua contabilidade.
    const [appointment] = await sql<{ status: string; client_user_id: string | null }[]>`
      SELECT status::text AS status, client_user_id FROM appointments WHERE id = ${created.id}
    `
    expect(appointment!.status).toBe('completed')
    expect(appointment!.client_user_id).toBeNull()
  })

  it('cancela as marcacoes futuras e regista o evento', async () => {
    const created = await book()

    const summary = await deleteAccount(sql, fx.clientUserId, NOW)
    expect(summary.cancelledAppointments).toBe(1)

    const [appointment] = await sql<{ status: string; cancellation_reason: string }[]>`
      SELECT status::text AS status, cancellation_reason FROM appointments WHERE id = ${created.id}
    `
    expect(appointment!.status).toBe('cancelled_by_client')
    expect(appointment!.cancellation_reason).toContain('Conta eliminada')

    const events = await sql<{ type: string }[]>`
      SELECT type::text AS type FROM appointment_events WHERE appointment_id = ${created.id}
    `
    expect(events.map((e) => e.type)).toContain('cancelled')
  })

  it('apaga o que so existe por conveniencia', async () => {
    await setConsent(sql, fx.clientUserId, 'marketing', true)
    await sql`
      INSERT INTO favorites (client_user_id, professional_id)
      VALUES (${fx.clientUserId}, ${fx.professionalId})
    `
    await book()

    await deleteAccount(sql, fx.clientUserId, NOW)

    for (const table of ['favorites', 'consents', 'notifications', 'attribution_touches']) {
      const [row] = await sql<{ count: number }[]>`
        SELECT count(*)::int FROM ${sql(table)}
         WHERE ${sql(table === 'favorites' || table === 'attribution_touches' ? 'client_user_id' : 'user_id')} = ${fx.clientUserId}
      `
      expect(row!.count, table).toBe(0)
    }
  })

  it('a ficha com historico fica pseudonimizada, a que nao tem desaparece', async () => {
    // Ficha sem marcacoes: nao ha contabilidade que dependa dela.
    await sql`
      INSERT INTO client_records (professional_id, user_id, name, email, source)
      VALUES (${fx.professionalId}, ${fx.clientUserId}, 'Marta', 'm@exemplo.pt', 'manual')
    `
    const summary = await deleteAccount(sql, fx.clientUserId, NOW)
    expect(summary.deletedClientRecords).toBe(1)

    // Agora com historico.
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'] })
    await book()

    const second = await deleteAccount(sql, fx.clientUserId, NOW)
    expect(second.anonymizedClientRecords).toBe(1)

    const [record] = await sql<{ name: string; email: string | null; notes: string | null; user_id: string | null }[]>`
      SELECT name, email, notes, user_id FROM client_records WHERE professional_id = ${fx.professionalId}
    `
    expect(record!.name).toBe('Cliente removido')
    expect(record!.email).toBeNull()
    expect(record!.user_id).toBeNull()
  })

  it('a auditoria conserva-se com identificador opaco', async () => {
    await sql`
      INSERT INTO audit_log (actor_user_id, action, target_type, target_id)
      VALUES (${fx.clientUserId}, 'user.suspend', 'user', ${fx.clientUserId})
    `

    await deleteAccount(sql, fx.clientUserId, NOW)

    const [row] = await sql<{ actor_user_id: string | null; target_id: string }[]>`
      SELECT actor_user_id, target_id FROM audit_log WHERE action = 'user.suspend'
    `
    // O registo fica — sem quem o fez ser identificavel.
    expect(row).toBeDefined()
    expect(row!.actor_user_id).toBeNull()
    expect(row!.target_id).not.toBe(fx.clientUserId)
  })

  it('as sessoes abertas sao revogadas de imediato', async () => {
    const { createSession, resolveSession } = await import('@/server/auth/session')
    const { token } = await createSession(sql, fx.clientUserId, {}, NOW)
    expect(await resolveSession(sql, token, NOW + 1000)).not.toBeNull()

    await deleteAccount(sql, fx.clientUserId, NOW)
    expect(await resolveSession(sql, token, NOW + 2000)).toBeNull()
  })

  it('um perfil profissional eliminado deixa de estar publico', async () => {
    const { resolvePublicProfile } = await import('@/server/profile/queries')
    expect(await resolvePublicProfile(sql, 'ana-ribeiro')).not.toBeNull()

    const summary = await deleteAccount(sql, fx.userId, NOW)
    expect(summary.professionalUnpublished).toBe(true)
    expect(await resolvePublicProfile(sql, 'ana-ribeiro')).toBeNull()
  })

  it('nao se elimina duas vezes', async () => {
    await deleteAccount(sql, fx.clientUserId, NOW)
    await expect(deleteAccount(sql, fx.clientUserId, NOW)).rejects.toThrow(/ja eliminada/)
  })
})

describe('retencao (doc 05 §5.5)', () => {
  it('purga o que passou do prazo e deixa o que nao passou', async () => {
    await sql`
      INSERT INTO otp_codes (identifier, channel, code_hash, expires_at, created_at)
      VALUES ('antigo@exemplo.pt', 'email', 'x', now(), now() - interval '40 days'),
             ('recente@exemplo.pt', 'email', 'y', now(), now() - interval '5 days')
    `
    await sql`
      INSERT INTO audit_log (action, target_type, created_at)
      VALUES ('antiga', 'user', now() - interval '4 years'),
             ('recente', 'user', now() - interval '1 year')
    `

    const report = await applyRetention(sql)
    expect(report.purged.otp_codes).toBe(1)
    expect(report.purged.audit_log).toBe(1)

    const [otp] = await sql<{ identifier: string }[]>`SELECT identifier FROM otp_codes`
    expect(otp!.identifier).toBe('recente@exemplo.pt')
  })

  it('nao toca em sessoes ainda validas', async () => {
    const { createSession } = await import('@/server/auth/session')
    await createSession(sql, fx.clientUserId, {})

    await applyRetention(sql)
    const [row] = await sql<{ count: number }[]>`SELECT count(*)::int FROM sessions`
    expect(row!.count).toBe(1)
  })

  it('nunca purga marcacoes: tem 5 anos por obrigacao contabilistica', async () => {
    const created = await book()
    await sql`UPDATE appointments SET created_at = now() - interval '4 years' WHERE id = ${created.id}`

    await applyRetention(sql)
    const [row] = await sql<{ count: number }[]>`SELECT count(*)::int FROM appointments`
    expect(row!.count).toBe(1)
  })

  it('um pedido de titular fora de prazo e visivel', async () => {
    expect(await overdueDataRequests(sql)).toBe(0)

    await sql`
      INSERT INTO data_requests (user_id, kind, due_at)
      VALUES (${fx.clientUserId}, 'export', now() - interval '1 day')
    `
    expect(await overdueDataRequests(sql)).toBe(1)
  })
})
