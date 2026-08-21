/**
 * Backoffice (E-13), contra a base real.
 *
 * Criterios de aceite: US-090, US-091, US-092, RN-010, AD-08 e os requisitos de
 * auditoria e impersonacao do doc 09, 9.4.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import { hasLevel } from '@/server/admin/guard'
import { listAudit, recordAudit } from '@/server/admin/audit'
import {
  isFeatureEnabled,
  marketplaceCoverage,
  listCategories,
  listFeatureFlags,
  listModerationQueue,
  listProfessionals,
  listReports,
  loadCoverage,
  loadDemandGaps,
  loadOverview,
  loadUserTimeline,
  searchUsers,
} from '@/server/admin/queries'
import {
  ADMIN_SESSION_TTL_MS,
  createSession,
  IMPERSONATION_TTL_MS,
  resolveSession,
} from '@/server/auth/session'
import { requestOtp, verifyOtp, AuthError } from '@/server/auth/otp'
import { createBooking } from '@/server/booking/create'
import type { CurrentUser } from '@/server/auth/session'
import { at, closeTestDb, seedProfessional, testDb, truncateAll, type Fixture } from './helpers'

const DAY = '2026-08-20'
const NOW = at('2026-08-19', '10:00')

let sql: Db
let fx: Fixture
let adminId: string

beforeEach(async () => {
  sql = await testDb()
  await truncateAll(sql)
  fx = await seedProfessional(sql, { hours: ['09:00-13:00'] })

  const [admin] = await sql<{ id: string }[]>`
    INSERT INTO users (email, name, roles)
    VALUES ('admin@exemplo.pt', 'Equipa Prihora', ARRAY['client', 'admin'])
    RETURNING id
  `
  adminId = admin!.id
})

afterAll(async () => {
  await closeTestDb()
})

const asUser = (roles: string[]): CurrentUser => ({
  id: 'u',
  name: 'x',
  email: null,
  phone: null,
  roles: roles as CurrentUser['roles'],
  professionalId: null,
  impersonatedBy: null,
})

describe('autorizacao', () => {
  it('admin ve tudo, staff ve o nivel de staff, mais ninguem entra', () => {
    expect(hasLevel(asUser(['admin']), 'admin')).toBe(true)
    expect(hasLevel(asUser(['admin']), 'staff')).toBe(true)
    expect(hasLevel(asUser(['staff']), 'staff')).toBe(true)
    // O staff nao suspende contas nem mexe em flags.
    expect(hasLevel(asUser(['staff']), 'admin')).toBe(false)
    expect(hasLevel(asUser(['client', 'professional']), 'staff')).toBe(false)
    expect(hasLevel(null, 'staff')).toBe(false)
  })
})

describe('visao geral', () => {
  it('conta as filas que precisam de decisao humana', async () => {
    const overview = await loadOverview(sql)
    // O profissional semeado entra em 'pending' por omissao (AD-08).
    expect(overview.professionalsPendingVerification).toBe(1)
    expect(overview.activeProfessionals).toBe(1)
    expect(overview.openReports).toBe(0)
    expect(overview.stuckRequests).toBe(0)
  })

  it('deteta pedidos presos, que sao um alarme e nao uma metrica', async () => {
    await truncateAll(sql)
    fx = await seedProfessional(sql, { hours: ['09:00-13:00'], bookingMode: 'approval' })

    const created = await createBooking(sql, {
      professionalId: fx.professionalId,
      serviceId: fx.serviceId,
      startsAt: at(DAY, '10:00'),
      mode: 'at_venue',
      source: 'direct_link',
      requestKey: 'preso',
      actor: { type: 'client', userId: fx.clientUserId },
      client: { userId: fx.clientUserId, name: 'Marta' },
      now: NOW,
    })

    // Empurra o prazo para o passado sem correr o job de expiracao.
    await sql`
      UPDATE appointments SET approval_deadline_at = now() - interval '1 hour'
       WHERE id = ${created.id}
    `
    expect((await loadOverview(sql)).stuckRequests).toBe(1)
  })
})

describe('B1 e B8 — utilizadores e suporte', () => {
  it('procura por nome, email e link do perfil', async () => {
    expect((await searchUsers(sql, 'Ana')).map((u) => u.email)).toContain('ana@exemplo.pt')
    expect((await searchUsers(sql, 'cliente@exemplo.pt'))).toHaveLength(1)
    expect((await searchUsers(sql, 'ana-ribeiro'))[0]?.professionalSlug).toBe('ana-ribeiro')
    expect(await searchUsers(sql, 'nao-existe-mesmo')).toEqual([])
  })

  it('a linha do tempo junta marcacoes, estados e notificacoes por ordem', async () => {
    const created = await createBooking(sql, {
      professionalId: fx.professionalId,
      serviceId: fx.serviceId,
      startsAt: at(DAY, '10:00'),
      mode: 'at_venue',
      source: 'direct_link',
      requestKey: 'timeline',
      actor: { type: 'client', userId: fx.clientUserId },
      client: { userId: fx.clientUserId, name: 'Marta' },
      now: NOW,
    })

    const timeline = await loadUserTimeline(sql, fx.clientUserId)
    expect(timeline.some((e) => e.kind === 'appointment' && e.title.includes(created.code))).toBe(true)
    expect(timeline.some((e) => e.kind === 'appointment_event')).toBe(true)

    // Do mais recente para o mais antigo.
    for (let i = 1; i < timeline.length; i++) {
      expect(timeline[i - 1]!.at.getTime()).toBeGreaterThanOrEqual(timeline[i]!.at.getTime())
    }
  })
})

describe('B9 — auditoria', () => {
  it('guarda o estado antes e depois, e filtra por alvo', async () => {
    await recordAudit(sql, {
      actorUserId: adminId,
      action: 'professional.suspend',
      targetType: 'professional',
      targetId: fx.professionalId,
      before: { status: 'active' },
      after: { status: 'suspended', reason: 'Denuncias confirmadas' },
    })
    await recordAudit(sql, {
      actorUserId: adminId,
      action: 'category.create',
      targetType: 'category',
      targetId: 'abc',
    })

    const all = await listAudit(sql)
    expect(all).toHaveLength(2)

    const filtered = await listAudit(sql, { targetType: 'professional', targetId: fx.professionalId })
    expect(filtered).toHaveLength(1)
    expect(filtered[0]!.action).toBe('professional.suspend')
    // Sem o "antes", um registo diz que algo mudou mas nao o que se perdeu.
    expect(filtered[0]!.before).toEqual({ status: 'active' })
    expect(filtered[0]!.after).toMatchObject({ status: 'suspended' })
    expect(filtered[0]!.actorName).toBe('Equipa Prihora')
  })
})

describe('B5 — moderacao', () => {
  it('US-090 — a fila ordena por risco e depois por antiguidade', async () => {
    const [outro] = await sql<{ id: string }[]>`
      INSERT INTO users (email, name) VALUES ('outra@exemplo.pt', 'Outra') RETURNING id
    `
    const [segundo] = await sql<{ id: string }[]>`
      INSERT INTO professionals (user_id, slug, display_name, status, created_at)
      VALUES (${outro!.id}, 'outra-pro', 'Outra Pro', 'active', now() - interval '5 days')
      RETURNING id
    `

    // O mais recente tem uma denuncia aberta: passa a frente do mais antigo.
    await sql`
      INSERT INTO reports (target_type, target_id, reason)
      VALUES ('professional', ${fx.professionalId}, 'Perfil suspeito')
    `

    const queue = await listModerationQueue(sql)
    expect(queue).toHaveLength(2)
    expect(queue[0]!.id).toBe(fx.professionalId)
    expect(queue[0]!.openReports).toBe(1)
    expect(queue[1]!.id).toBe(segundo!.id)
  })

  it('itens de portfolio aprovados saem da fila', async () => {
    const [item] = await sql<{ id: string }[]>`
      INSERT INTO portfolio_items (professional_id, image_url, moderation_status)
      VALUES (${fx.professionalId}, 'https://exemplo.pt/a.jpg', 'pending')
      RETURNING id
    `
    expect((await listModerationQueue(sql)).some((i) => i.id === item!.id)).toBe(true)

    await sql`UPDATE portfolio_items SET moderation_status = 'approved' WHERE id = ${item!.id}`
    expect((await listModerationQueue(sql)).some((i) => i.id === item!.id)).toBe(false)
  })
})

describe('B6 — denuncias', () => {
  it('lista abertas primeiro e identifica o alvo', async () => {
    await sql`
      INSERT INTO reports (reporter_user_id, target_type, target_id, reason, status, resolution, resolved_at)
      VALUES (${fx.clientUserId}, 'professional', ${fx.professionalId}, 'Antiga', 'resolved', 'Sem fundamento', now())
    `
    await sql`
      INSERT INTO reports (reporter_user_id, target_type, target_id, reason)
      VALUES (${fx.clientUserId}, 'professional', ${fx.professionalId}, 'Fotos que nao sao dela')
    `

    const reports = await listReports(sql)
    expect(reports[0]!.status).toBe('open')
    expect(reports[0]!.targetLabel).toBe('Ana Ribeiro')
    expect(reports[0]!.reporterName).toBe('Marta Sousa')

    expect(await listReports(sql, 'resolved')).toHaveLength(1)
  })
})

describe('B2 — profissionais', () => {
  it('filtra por estado, verificacao e termo, e conta marcacoes futuras', async () => {
    await createBooking(sql, {
      professionalId: fx.professionalId,
      serviceId: fx.serviceId,
      startsAt: at(DAY, '10:00'),
      mode: 'at_venue',
      source: 'direct_link',
      requestKey: 'futura',
      actor: { type: 'client', userId: fx.clientUserId },
      client: { userId: fx.clientUserId, name: 'Marta' },
      now: NOW,
    })

    const [professional] = await listProfessionals(sql, { term: 'ana', now: new Date(NOW) })
    expect(professional!.slug).toBe('ana-ribeiro')
    expect(professional!.verificationStatus).toBe('pending')
    expect(professional!.upcomingAppointments).toBe(1)
    expect(professional!.activeServices).toBe(1)

    expect(await listProfessionals(sql, { status: 'suspended' })).toEqual([])
    expect(await listProfessionals(sql, { verification: 'verified' })).toEqual([])
  })

  it('RN-010 — suspender retira do perfil publico mas nao apaga marcacoes', async () => {
    const created = await createBooking(sql, {
      professionalId: fx.professionalId,
      serviceId: fx.serviceId,
      startsAt: at(DAY, '10:00'),
      mode: 'at_venue',
      source: 'direct_link',
      requestKey: 'mantem-se',
      actor: { type: 'client', userId: fx.clientUserId },
      client: { userId: fx.clientUserId, name: 'Marta' },
      now: NOW,
    })

    await sql`
      UPDATE professionals
         SET status = 'suspended', suspension_reason = 'Denuncias confirmadas', suspended_at = now()
       WHERE id = ${fx.professionalId}
    `

    // O perfil publico deixa de resolver (so serve `status = active`).
    const { resolvePublicProfile } = await import('@/server/profile/queries')
    expect(await resolvePublicProfile(sql, 'ana-ribeiro')).toBeNull()

    // A marcacao confirmada mantem-se, e continua sinalizada para suporte.
    const [row] = await sql<{ status: string }[]>`
      SELECT status::text AS status FROM appointments WHERE id = ${created.id}
    `
    expect(row!.status).toBe('confirmed')

    const [suspended] = await listProfessionals(sql, { status: 'suspended', now: new Date(NOW) })
    expect(suspended!.upcomingAppointments).toBe(1)
    expect(suspended!.suspensionReason).toBe('Denuncias confirmadas')
  })
})

describe('B4 — taxonomia', () => {
  it('conta profissionais e servicos por categoria', async () => {
    const categories = await listCategories(sql)
    const unhas = categories.find((c) => c.slug === 'unhas')!
    expect(unhas.professionals).toBe(1)
    expect(unhas.services).toBe(1)
    expect(unhas.parentId).toBeNull()
  })
})

describe('B7 — cobertura e procura sem oferta', () => {
  it('mede o gate de densidade por zona (doc 08)', async () => {
    const coverage = await loadCoverage(sql)
    const lisboa = coverage.find((z) => z.municipality === 'Lisboa')!

    expect(lisboa.activeProfessionals).toBe(1)
    expect(lisboa.withMaintainedAgenda).toBe(1)
    // Um profissional nao abre um marketplace.
    expect(lisboa.meetsDensityGate).toBe(false)
  })

  it('US-091 — agrupa as buscas sem resultados por categoria e zona', async () => {
    const [categoria] = await sql<{ id: string }[]>`SELECT id FROM categories WHERE slug = 'unhas'`

    for (let i = 0; i < 3; i++) {
      await sql`
        INSERT INTO demand_signals (kind, category_id, municipality, query)
        VALUES ('search_no_results', ${categoria!.id}, 'Braga', 'gel')
      `
    }
    await sql`
      INSERT INTO demand_signals (kind, municipality, query)
      VALUES ('search_no_results', 'Faro', 'tatuagem')
    `

    const gaps = await loadDemandGaps(sql)
    expect(gaps[0]).toMatchObject({ municipality: 'Braga', occurrences: 3, categoryName: 'Unhas' })
    expect(gaps[1]).toMatchObject({ municipality: 'Faro', occurrences: 1 })

    // E aparece na linha da zona, para quem olha para a cobertura.
    const coverage = await loadCoverage(sql)
    expect(coverage.find((z) => z.municipality === 'Lisboa')!.unmetDemand).toBe(0)
  })
})

describe('B10 — feature flags', () => {
  it('vem desligadas por omissao', async () => {
    const flags = await listFeatureFlags(sql)
    expect(flags.map((f) => f.key)).toContain('marketplace')
    expect(flags.every((f) => !f.enabled)).toBe(true)
    expect(await isFeatureEnabled(sql, 'marketplace')).toBe(false)
  })

  it('uma flag por zona so vale nas zonas indicadas', async () => {
    await sql`
      UPDATE feature_flags
         SET enabled = true, payload = '{"zones": ["Lisboa"]}'::jsonb
       WHERE key = 'marketplace'
    `

    expect(await isFeatureEnabled(sql, 'marketplace', 'Lisboa')).toBe(true)
    expect(await isFeatureEnabled(sql, 'marketplace', 'Braga')).toBe(false)
    // Sem zona indicada, uma flag com lista nao se assume ligada.
    expect(await isFeatureEnabled(sql, 'marketplace')).toBe(false)
  })

  it('sem lista de zonas, vale em todo o lado', async () => {
    await sql`UPDATE feature_flags SET enabled = true, payload = '{}'::jsonb WHERE key = 'reviews'`
    expect(await isFeatureEnabled(sql, 'reviews')).toBe(true)
    expect(await isFeatureEnabled(sql, 'reviews', 'Braga')).toBe(true)
  })

  it('uma flag desconhecida esta sempre desligada', async () => {
    expect(await isFeatureEnabled(sql, 'nao-existe')).toBe(false)
  })

  /**
   * `isFeatureEnabled` responde "esta ligada AQUI?"; o site publico precisa de saber
   * "esta ligada nalgum lado, e onde?". Sao perguntas diferentes, e confundi-las fazia
   * a home esconder o formulario de busca mesmo com Lisboa aberta.
   */
  it('a cobertura diz onde a busca esta aberta, e nao apenas se esta', async () => {
    expect(await marketplaceCoverage(sql)).toEqual({ open: false, zones: [] })

    await sql`
      UPDATE feature_flags
         SET enabled = true, payload = '{"zones": ["Lisboa", "Porto"]}'::jsonb
       WHERE key = 'marketplace'
    `
    expect(await marketplaceCoverage(sql)).toEqual({ open: true, zones: ['Lisboa', 'Porto'] })
    // A mesma situacao em que `isFeatureEnabled` sem zona responde false.
    expect(await isFeatureEnabled(sql, 'marketplace')).toBe(false)

    // Sem lista, aberta em todo o lado: `zones` vazio com `open` verdadeiro.
    await sql`UPDATE feature_flags SET payload = '{}'::jsonb WHERE key = 'marketplace'`
    expect(await marketplaceCoverage(sql)).toEqual({ open: true, zones: [] })
  })
})

describe('impersonacao de suporte (doc 09, 9.4)', () => {
  it('a sessao sabe de quem veio e dura 30 minutos', async () => {
    const { token } = await createSession(
      sql,
      fx.clientUserId,
      {
        ttlMs: IMPERSONATION_TTL_MS,
        impersonatedBy: adminId,
        impersonationReason: 'Cliente nao recebeu o email de confirmacao',
      },
      NOW,
    )

    const session = await resolveSession(sql, token, NOW + 60_000)
    expect(session?.id).toBe(fx.clientUserId)
    expect(session?.impersonatedBy).toMatchObject({ id: adminId, name: 'Equipa Prihora' })

    // Passados 30 minutos deixa de valer.
    expect(await resolveSession(sql, token, NOW + IMPERSONATION_TTL_MS + 1000)).toBeNull()
  })

  it('uma sessao normal nao se parece com uma de suporte', async () => {
    const { token } = await createSession(sql, fx.clientUserId, {}, NOW)
    const session = await resolveSession(sql, token, NOW + 1000)
    expect(session?.impersonatedBy).toBeNull()
  })

  it('a justificacao fica guardada na propria sessao', async () => {
    await createSession(
      sql,
      fx.clientUserId,
      { impersonatedBy: adminId, impersonationReason: 'Caso de suporte 123' },
      NOW,
    )

    const [row] = await sql<{ impersonation_reason: string }[]>`
      SELECT impersonation_reason FROM sessions WHERE impersonated_by = ${adminId}
    `
    expect(row!.impersonation_reason).toBe('Caso de suporte 123')
  })
})

describe('entrada do backoffice', () => {
  const silent = () => {}

  it('nunca cria contas: um contacto desconhecido nao passa a existir', async () => {
    const before = await sql<{ count: number }[]>`SELECT count(*)::int FROM users`
    const sent = await requestOtp(sql, 'desconhecido@exemplo.pt', silent, NOW)

    await expect(
      verifyOtp(sql, 'desconhecido@exemplo.pt', sent.devCode!, NOW, { createIfMissing: false }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' })

    const after = await sql<{ count: number }[]>`SELECT count(*)::int FROM users`
    expect(after[0]!.count).toBe(before[0]!.count)
  })

  it('a entrada normal continua a criar conta na primeira vez (RN-002)', async () => {
    const sent = await requestOtp(sql, 'nova@exemplo.pt', silent, NOW)
    const identity = await verifyOtp(sql, 'nova@exemplo.pt', sent.devCode!, NOW)
    expect(identity.isNewUser).toBe(true)
  })

  it('um codigo errado falha antes de chegar a verificacao de papel', async () => {
    await requestOtp(sql, 'admin@exemplo.pt', silent, NOW)
    await expect(
      verifyOtp(sql, 'admin@exemplo.pt', '000000', NOW, { createIfMissing: false }),
    ).rejects.toBeInstanceOf(AuthError)
  })

  it('uma conta sem papel autentica-se mas nao tem nivel de backoffice', async () => {
    const sent = await requestOtp(sql, 'cliente@exemplo.pt', silent, NOW)
    const identity = await verifyOtp(sql, 'cliente@exemplo.pt', sent.devCode!, NOW, {
      createIfMissing: false,
    })

    const [row] = await sql<{ roles: string[] }[]>`SELECT roles FROM users WHERE id = ${identity.userId}`
    expect(hasLevel(asUser(row!.roles), 'staff')).toBe(false)
  })

  it('a sessao do backoffice dura 12 horas, nao 30 dias', async () => {
    const { token } = await createSession(sql, adminId, { ttlMs: ADMIN_SESSION_TTL_MS }, NOW)

    expect(await resolveSession(sql, token, NOW + 11 * 3_600_000)).not.toBeNull()
    expect(await resolveSession(sql, token, NOW + ADMIN_SESSION_TTL_MS + 1000)).toBeNull()
  })
})
