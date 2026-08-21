/**
 * Perfil publico e link direto (E-06), contra a base real.
 *
 * Os criterios de aceite sao os de US-020, US-041 e US-042.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import {
  isSlugAvailable,
  loadSlugStatus,
  refreshCompleteness,
  resolvePublicProfile,
} from '@/server/profile/queries'
import { redirectExpiryFor } from '@/core/profile/slug'
import { createBooking } from '@/server/booking/create'
import { transition } from '@/server/booking/lifecycle'
import { at, closeTestDb, seedProfessional, testDb, truncateAll, type Fixture } from './helpers'

let sql: Db
let fx: Fixture

const DAY = '2026-08-20'
const NOW = at('2026-08-19', '10:00')

beforeEach(async () => {
  sql = await testDb()
  await truncateAll(sql)
  fx = await seedProfessional(sql, { hours: ['09:00-13:00'] })
})

afterAll(async () => {
  await closeTestDb()
})

const profileOf = async (slug: string) => {
  const resolved = await resolvePublicProfile(sql, slug)
  if (!resolved || 'redirectTo' in resolved) throw new Error(`Sem perfil para ${slug}`)
  return resolved.profile
}

describe('US-020 — perfil publico', () => {
  it('serve o perfil com servicos, politicas e horario', async () => {
    const profile = await profileOf('ana-ribeiro')

    expect(profile.displayName).toBe('Ana Ribeiro')
    expect(profile.services.map((s) => s.name)).toEqual(['Gel'])
    expect(profile.services[0]).toMatchObject({ durationMin: 60, priceCents: 2800, priceType: 'fixed' })
    expect(profile.cancellationWindowHours).toBe(12)
    expect(profile.hasWorkingHours).toBe(true)
    expect(profile.openingHours).toHaveLength(7)
  })

  it('RN-105 — sem tres avaliacoes nao ha nota agregada', async () => {
    const profile = await profileOf('ana-ribeiro')
    expect(profile.ratingAvg).toBeNull()
    expect(profile.ratingCount).toBe(0)

    // Duas avaliacoes ainda nao chegam.
    await sql`
      UPDATE professionals SET rating_avg = 4.5, rating_count = 2 WHERE id = ${fx.professionalId}
    `
    expect((await profileOf('ana-ribeiro')).ratingAvg).toBeNull()

    await sql`
      UPDATE professionals SET rating_avg = 4.7, rating_count = 3 WHERE id = ${fx.professionalId}
    `
    expect((await profileOf('ana-ribeiro')).ratingAvg).toBe(4.7)
  })

  it('conta os atendimentos concluidos, para o "novo na Prihora"', async () => {
    const created = await createBooking(sql, {
      professionalId: fx.professionalId,
      serviceId: fx.serviceId,
      startsAt: at(DAY, '10:00'),
      mode: 'at_venue',
      source: 'direct_link',
      requestKey: 'concluido',
      actor: { type: 'client', userId: fx.clientUserId },
      client: { userId: fx.clientUserId, name: 'Marta Sousa' },
      now: NOW,
    })
    await transition(sql, {
      appointmentId: created.id,
      to: 'completed',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'completed',
      now: created.endsAt.getTime(),
    })

    expect((await profileOf('ana-ribeiro')).completedAppointments).toBe(1)
  })

  it('so serve perfis ativos', async () => {
    for (const status of ['draft', 'paused', 'suspended', 'dormant'] as const) {
      await sql`UPDATE professionals SET status = ${status}::professional_status WHERE id = ${fx.professionalId}`
      expect(await resolvePublicProfile(sql, 'ana-ribeiro')).toBeNull()
    }
  })

  it('link_only continua a servir por link direto (RN-061)', async () => {
    await sql`UPDATE professionals SET visibility = 'link_only' WHERE id = ${fx.professionalId}`
    const profile = await profileOf('ana-ribeiro')
    expect(profile.visibility).toBe('link_only')
  })

  it('um slug inexistente nao resolve nada', async () => {
    expect(await resolvePublicProfile(sql, 'nao-existe')).toBeNull()
  })

  it('servicos desativados desaparecem do perfil (RN-029)', async () => {
    await sql`UPDATE services SET active = false WHERE id = ${fx.serviceId}`
    expect((await profileOf('ana-ribeiro')).services).toEqual([])
  })
})

describe('US-041 — gerir o link publico', () => {
  it('RN-007 — slugs reservados nunca ficam disponiveis', async () => {
    for (const reserved of ['admin', 'painel', 'api', 'prihora']) {
      expect(await isSlugAvailable(sql, reserved)).toEqual({
        available: false,
        reason: 'RESERVADO',
      })
    }
  })

  it('um slug ja em uso nao esta disponivel para outro perfil', async () => {
    expect(await isSlugAvailable(sql, 'ana-ribeiro')).toEqual({ available: false, reason: 'EM_USO' })
    // Para o proprio dono, o seu slug atual conta como disponivel.
    expect(await isSlugAvailable(sql, 'ana-ribeiro', fx.professionalId)).toEqual({ available: true })
    expect(await isSlugAvailable(sql, 'ana-nails')).toEqual({ available: true })
  })

  it('RN-006 — o slug antigo redireciona 301 durante 12 meses', async () => {
    await sql`
      INSERT INTO professional_slug_history (professional_id, slug, replaced_by, expires_at)
      VALUES (${fx.professionalId}, 'ana-antiga', 'ana-ribeiro', ${redirectExpiryFor(Date.now())})
    `
    await sql`UPDATE professionals SET slug = 'ana-ribeiro' WHERE id = ${fx.professionalId}`

    expect(await resolvePublicProfile(sql, 'ana-antiga')).toEqual({ redirectTo: 'ana-ribeiro' })
    // E enquanto redireciona, ninguem o pode ocupar.
    expect(await isSlugAvailable(sql, 'ana-antiga')).toEqual({
      available: false,
      reason: 'A_REDIRECIONAR',
    })
  })

  it('um redirecionamento expirado deixa de valer e liberta o slug', async () => {
    await sql`
      INSERT INTO professional_slug_history (professional_id, slug, replaced_by, expires_at)
      VALUES (${fx.professionalId}, 'ana-expirada', 'ana-ribeiro', now() - interval '1 day')
    `
    expect(await resolvePublicProfile(sql, 'ana-expirada')).toBeNull()
    expect(await isSlugAvailable(sql, 'ana-expirada')).toEqual({ available: true })
  })

  it('conta as alteracoes do ultimo ano e ignora as mais antigas', async () => {
    await sql`
      INSERT INTO professional_slug_history (professional_id, slug, replaced_by, expires_at, created_at)
      VALUES
        (${fx.professionalId}, 'antiga-1', 'ana-ribeiro', now() + interval '1 year', now() - interval '2 months'),
        (${fx.professionalId}, 'antiga-2', 'ana-ribeiro', now() + interval '1 year', now() - interval '13 months')
    `
    // O perfil semeado nunca foi publicado, por isso nao ha carencia de 30 dias.
    const status = await loadSlugStatus(sql, fx.professionalId)
    expect(status.change).toEqual({ allowed: true, changesLeft: 1 })
    expect(status.redirects.map((r) => r.slug)).toEqual(['antiga-1', 'antiga-2'])
  })

  it('nos 30 dias apos publicar o link fica fixo', async () => {
    await sql`UPDATE professionals SET published_at = now() - interval '3 days' WHERE id = ${fx.professionalId}`
    const status = await loadSlugStatus(sql, fx.professionalId)
    expect(status.change).toMatchObject({ allowed: false, reason: 'DENTRO_DOS_30_DIAS' })
  })
})

describe('US-042 — score de completude', () => {
  it('reflete o estado real do perfil e persiste na tabela', async () => {
    // O perfil semeado tem: 1 servico ativo com preco, horario em 7 dias,
    // localizacao geocodificada, 1 categoria. Sem especialidade, bio, foto,
    // portfolio nem politica.
    const completeness = await refreshCompleteness(sql, fx.professionalId)
    expect(completeness.score).toBe(30) // 20 (horarios) + 10 (localizacao)
    expect(completeness.listable).toBe(false)

    const [row] = await sql<{ completeness_score: number }[]>`
      SELECT completeness_score FROM professionals WHERE id = ${fx.professionalId}
    `
    expect(row!.completeness_score).toBe(30)
  })

  it('sobe conforme o perfil e preenchido, ate ao limiar de listagem', async () => {
    await sql`
      UPDATE professionals
         SET bio = ${'x'.repeat(120)},
             specialties = ARRAY['loiros'],
             cancellation_policy_text = 'Cancelar ate 12 horas antes.'
       WHERE id = ${fx.professionalId}
    `
    await sql`UPDATE users SET avatar_url = 'https://exemplo.pt/foto.jpg' WHERE id = ${fx.userId}`

    // 20 + 10 + 10 (bio) + 10 (categoria+especialidade) + 10 (foto) + 5 (politica) = 65
    expect((await refreshCompleteness(sql, fx.professionalId)).score).toBe(65)

    // Tres servicos ativos com preco valem 20 e levam-no acima do limiar.
    for (const name of ['Verniz', 'Manicure']) {
      const [service] = await sql<{ id: string }[]>`
        INSERT INTO services (owner_type, owner_id, name, duration_min, price_type, price_cents, modes)
        VALUES ('professional', ${fx.professionalId}, ${name}, 30, 'fixed', 1500,
                ARRAY['at_venue']::service_mode[])
        RETURNING id
      `
      await sql`
        INSERT INTO professional_services (professional_id, service_id)
        VALUES (${fx.professionalId}, ${service!.id})
      `
    }

    const listable = await refreshCompleteness(sql, fx.professionalId)
    expect(listable.score).toBe(85)
    expect(listable.listable).toBe(true)
  })

  it('servicos desativados nao contam para o score', async () => {
    const before = await refreshCompleteness(sql, fx.professionalId)
    await sql`UPDATE services SET active = false WHERE id = ${fx.serviceId}`
    const after = await refreshCompleteness(sql, fx.professionalId)
    // O unico servico ja nao chegava aos 3 exigidos, por isso o score nao muda —
    // mas o facto de nao rebentar com zero servicos e o que importa aqui.
    expect(after.score).toBe(before.score)
  })
})
