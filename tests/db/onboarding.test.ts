/**
 * Onboarding do profissional (E-14), contra a base real.
 *
 * Criterios de aceite: US-040, doc 13 §13.12 e as regras de retoma O-01 a O-07.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import {
  completeStep,
  listCategoryOptions,
  loadCatalog,
  loadOnboardingProfile,
} from '@/server/onboarding/queries'
import { resumeStep } from '@/core/onboarding/steps'
import { defaultLunch, defaultWeek, lunchRule } from '@/core/onboarding/schedule'
import { activationTasks, shouldShowTasks } from '@/core/onboarding/tasks'
import { computeCompleteness } from '@/core/profile/completeness'
import { loadCompletenessInput, resolvePublicProfile } from '@/server/profile/queries'
import { loadAvailabilitySnapshot } from '@/server/availability/repository'
import { getSlots } from '@/core/availability/engine'
import { sendOnboardingReminders } from '@/server/jobs/onboarding-reminders'
import { at, closeTestDb, testDb, truncateAll, TZ } from './helpers'

let sql: Db
let userId: string

const NOW = at('2026-08-19', '10:00')

beforeEach(async () => {
  sql = await testDb()
  await truncateAll(sql)

  const [user] = await sql<{ id: string }[]>`
    INSERT INTO users (email, name, roles)
    VALUES ('nova@exemplo.pt', 'Ana Ribeiro', ARRAY['client'])
    RETURNING id
  `
  userId = user!.id
})

afterAll(async () => {
  await closeTestDb()
})

/** Cria o perfil em rascunho, como o passo 1 faz. */
async function startOnboarding(slug = 'ana-ribeiro'): Promise<string> {
  const [created] = await sql<{ id: string }[]>`
    INSERT INTO professionals (user_id, slug, display_name, status, onboarding_step, onboarding_started_at)
    VALUES (${userId}, ${slug}, 'Ana Ribeiro', 'draft', 1, now())
    RETURNING id
  `
  return created!.id
}

describe('catalogo pre-preenchido (§13.5)', () => {
  it('as categorias de topo existem, todas com horario predefinido', async () => {
    const categories = await listCategoryOptions(sql)
    // §13.5 lista oito; a podologia e uma adicao ao catalogo, nao um requisito escrito.
    expect(categories.map((c) => c.slug)).toEqual([
      'unhas', 'cabelo', 'barba', 'tatuagem', 'massagem', 'estetica', 'maquilhagem',
      'sobrancelhas', 'podologia',
    ])
    for (const category of categories) {
      // Sem horario predefinido o passo 5 chega vazio, e e o passo que mais gente perde.
      expect(category.defaultSchedule?.weekdays.length).toBeGreaterThan(0)
    }
  })

  it('podologia: horario de consultorio e intervalos de esterilizacao', async () => {
    const [podologia] = await sql<{ id: string }[]>`SELECT id FROM categories WHERE slug = 'podologia'`
    const catalog = await loadCatalog(sql, podologia!.id)

    expect(catalog.length).toBeGreaterThanOrEqual(5)
    expect(catalog.filter((s) => s.preselected).length).toBeGreaterThanOrEqual(5)
    expect(catalog[0]!.preselected).toBe(true)

    // O intervalo entre atendimentos nao e folga: e desinfecao entre doentes. Nenhum
    // servico desta categoria pode ficar abaixo do maior buffer do catalogo de salao.
    for (const service of catalog) {
      expect(service.durationMin).toBeGreaterThan(0)
      expect(service.bufferAfterMin).toBeGreaterThanOrEqual(15)
    }

    // A cirurgia ungueal tem preco "desde" pela mesma razao que a tatuagem: o valor
    // final depende do que se encontra.
    expect(catalog.find((s) => s.name.startsWith('Cirurgia ungueal'))!.priceType).toBe('from')
  })

  it('§13.12 — escolher "Unhas" da pelo menos 5 servicos, com os comuns pre-selecionados', async () => {
    const [unhas] = await sql<{ id: string }[]>`SELECT id FROM categories WHERE slug = 'unhas'`
    const catalog = await loadCatalog(sql, unhas!.id)

    expect(catalog.length).toBeGreaterThanOrEqual(5)
    expect(catalog.filter((s) => s.preselected).length).toBeGreaterThanOrEqual(5)
    // Os pre-selecionados vem primeiro: quem so confirma nao percorre a lista toda.
    expect(catalog[0]!.preselected).toBe(true)
    // Todos ja tem duracao e preco — da para concluir o passo sem escrever nada.
    for (const service of catalog) {
      expect(service.durationMin).toBeGreaterThan(0)
      expect(service.priceCents).toBeGreaterThanOrEqual(0)
    }
  })

  it('a tatuagem e a excecao: preco "desde", nao fixo', async () => {
    const [tatuagem] = await sql<{ id: string }[]>`SELECT id FROM categories WHERE slug = 'tatuagem'`
    const catalog = await loadCatalog(sql, tatuagem!.id)
    const sessao = catalog.find((s) => s.name.includes('Sessao (1 hora)'))!
    expect(sessao.priceType).toBe('from')
  })

  it('segunda-feira vem fechada onde §13.6 diz Ter-Sab', async () => {
    // A tabela de §13.6 abre massagem e estetica a segunda (Seg-Sex + Sab manha), ainda
    // que o texto abaixo dela generalize "segunda fechada" a todo o setor. Manda a
    // tabela, que e a parte especifica.
    // A podologia junta-se-lhes por outra razao: e consultorio, nao salao. O padrao de
    // "segunda fechada" e do comercio de rua, e nao se aplica a uma consulta de saude.
    const abremSegunda = ['massagem', 'estetica', 'podologia']

    for (const category of await listCategoryOptions(sql)) {
      const weekdays = category.defaultSchedule!.weekdays
      if (abremSegunda.includes(category.slug)) expect(weekdays).toContain(1)
      else expect(weekdays).not.toContain(1)
    }
  })
})

describe('persistencia e retoma (§13.7)', () => {
  it('O-01 — cada passo grava, e o contador nunca recua', async () => {
    const professionalId = await startOnboarding()

    await completeStep(sql, professionalId, 4)
    expect((await loadOnboardingProfile(sql, professionalId))!.state.completedStep).toBe(4)

    // Voltar atras para corrigir o passo 2 nao pode apagar o trabalho dos passos 3 e 4.
    await completeStep(sql, professionalId, 2)
    expect((await loadOnboardingProfile(sql, professionalId))!.state.completedStep).toBe(4)
  })

  it('O-02 e O-04 — retoma no passo seguinte, a partir do estado no servidor', async () => {
    const professionalId = await startOnboarding()
    await completeStep(sql, professionalId, 5)

    const profile = await loadOnboardingProfile(sql, professionalId)
    expect(resumeStep(profile!.state).slug).toBe('perfil')
  })

  it('O-05 — passos saltados ficam registados, e saem da lista ao serem preenchidos', async () => {
    const professionalId = await startOnboarding()

    await completeStep(sql, professionalId, 3, { skipped: true })
    expect((await loadOnboardingProfile(sql, professionalId))!.state.skippedSteps).toEqual([3])

    // Saltar duas vezes nao duplica.
    await completeStep(sql, professionalId, 3, { skipped: true })
    expect((await loadOnboardingProfile(sql, professionalId))!.state.skippedSteps).toEqual([3])

    await completeStep(sql, professionalId, 3)
    expect((await loadOnboardingProfile(sql, professionalId))!.state.skippedSteps).toEqual([])
  })

  it('O-07 — o slug fica reservado, mas o perfil devolve 404 ate publicar', async () => {
    await startOnboarding('ana-ribeiro')

    // Reservado: ninguem mais o pode tomar.
    const { isSlugAvailable } = await import('@/server/profile/queries')
    expect(await isSlugAvailable(sql, 'ana-ribeiro')).toMatchObject({ available: false })

    // Mas invisivel: o perfil publico so serve `status = 'active'`.
    expect(await resolvePublicProfile(sql, 'ana-ribeiro')).toBeNull()
  })
})

describe('§13.12 — minimo viavel para publicar', () => {
  it('registo, atividade, 1 servico e horarios chegam; o resto pode ser saltado', async () => {
    const professionalId = await startOnboarding()
    const [unhas] = await sql<{ id: string }[]>`SELECT id FROM categories WHERE slug = 'unhas'`

    // Passo 2.
    await sql`
      UPDATE professionals SET category_ids = ARRAY[${unhas!.id}]::uuid[] WHERE id = ${professionalId}
    `
    await completeStep(sql, professionalId, 2)
    // Passo 3 saltado.
    await completeStep(sql, professionalId, 3, { skipped: true })

    // Passo 4: um servico do catalogo.
    const catalog = await loadCatalog(sql, unhas!.id)
    const [service] = await sql<{ id: string }[]>`
      INSERT INTO services (owner_type, owner_id, category_id, name, duration_min, price_type, price_cents, modes)
      VALUES ('professional', ${professionalId}, ${unhas!.id}, ${catalog[0]!.name},
              ${catalog[0]!.durationMin}, 'fixed', ${catalog[0]!.priceCents},
              ARRAY['at_venue']::service_mode[])
      RETURNING id
    `
    await sql`
      INSERT INTO professional_services (professional_id, service_id)
      VALUES (${professionalId}, ${service!.id})
    `
    await completeStep(sql, professionalId, 4)

    // Passo 5.
    await sql`
      INSERT INTO working_hours (professional_id, weekday, start_time, end_time)
      VALUES (${professionalId}, 2, '10:00', '19:00')
    `
    await completeStep(sql, professionalId, 5)

    // Passos 6 e 8 saltados.
    await completeStep(sql, professionalId, 6, { skipped: true })
    await completeStep(sql, professionalId, 8, { skipped: true })

    const profile = await loadOnboardingProfile(sql, professionalId)
    expect(profile!.blockers).toEqual({
      missingCategory: false,
      missingServices: false,
      missingHours: false,
    })
    expect(resumeStep(profile!.state).slug).toBe('publicar')
  })

  it('sem servicos ou sem horario, a publicacao fica bloqueada', async () => {
    const professionalId = await startOnboarding()
    const profile = await loadOnboardingProfile(sql, professionalId)

    expect(profile!.blockers.missingCategory).toBe(true)
    expect(profile!.blockers.missingServices).toBe(true)
    expect(profile!.blockers.missingHours).toBe(true)
  })
})

describe('§13.12 — os horarios geram disponibilidade real', () => {
  it('Ter-Sab 10:00-19:00 com pausa 13:00-14:00 produz slots sem a hora do almoco', async () => {
    const professionalId = await startOnboarding()
    const [unhas] = await sql<{ id: string; default_schedule: never }[]>`
      SELECT id, default_schedule FROM categories WHERE slug = 'unhas'
    `

    await sql`
      UPDATE professionals
         SET category_ids = ARRAY[${unhas!.id}]::uuid[], status = 'active', published_at = now()
       WHERE id = ${professionalId}
    `

    const categories = await listCategoryOptions(sql)
    const schedule = categories.find((c) => c.slug === 'unhas')!.defaultSchedule!
    const week = defaultWeek(schedule)
    const lunch = defaultLunch(schedule)!

    for (const day of week.filter((d) => d.enabled)) {
      await sql`
        INSERT INTO working_hours (professional_id, weekday, start_time, end_time)
        VALUES (${professionalId}, ${day.weekday}, ${day.start}, ${day.end})
      `
    }

    // A pausa entra como bloqueio recorrente, nao como duas janelas (§13.5).
    await sql`
      INSERT INTO time_off (professional_id, type, starts_at, ends_at, recurrence_rule, reason)
      VALUES (${professionalId}, 'break', ${new Date(at('2026-08-18', '13:00'))},
              ${new Date(at('2026-08-18', '14:00'))},
              ${lunchRule({ ...lunch, weekdays: week.filter((d) => d.enabled).map((d) => d.weekday) })},
              'Pausa de almoco')
    `

    const [service] = await sql<{ id: string }[]>`
      INSERT INTO services (owner_type, owner_id, name, duration_min, price_type, price_cents, modes)
      VALUES ('professional', ${professionalId}, 'Manicure', 60, 'fixed', 1500,
              ARRAY['at_venue']::service_mode[])
      RETURNING id
    `
    await sql`
      INSERT INTO professional_services (professional_id, service_id)
      VALUES (${professionalId}, ${service!.id})
    `

    // Proxima terca.
    const snapshot = await loadAvailabilitySnapshot(sql, professionalId, service!.id, '2026-08-25', '2026-08-25')
    const day = getSlots(snapshot, { from: '2026-08-25', to: '2026-08-25' }, 'at_venue', { now: NOW }).days[0]!
    const times = day.slots.map((s) => s.local)

    expect(times).toContain('10:00')
    expect(times).toContain('12:00')
    // Nada entre as 13:00 e as 14:00.
    expect(times).not.toContain('13:00')
    expect(times).not.toContain('12:30')
    expect(times).toContain('14:00')

    // E a pausa vale em todos os dias de trabalho, nao so naquele em que foi criada.
    const quarta = await loadAvailabilitySnapshot(sql, professionalId, service!.id, '2026-08-26', '2026-08-26')
    const quartaTimes = getSlots(quarta, { from: '2026-08-26', to: '2026-08-26' }, 'at_venue', {
      now: NOW,
    }).days[0]!.slots.map((s) => s.local)
    expect(quartaTimes).not.toContain('13:00')
  })
})

describe('O-06 — lembretes de retoma', () => {
  it('envia as 24 h e as 72 h, e depois cala-se', async () => {
    const professionalId = await startOnboarding()
    await sql`
      UPDATE professionals
         SET onboarding_step = 4, updated_at = now() - interval '30 hours'
       WHERE id = ${professionalId}
    `

    expect((await sendOnboardingReminders(sql)).sent).toBe(1)
    // Correr outra vez nao repete o mesmo lembrete.
    expect((await sendOnboardingReminders(sql)).sent).toBe(0)

    // Passadas 72 h sai o segundo — e nunca mais nenhum.
    await sql`
      UPDATE professionals SET updated_at = now() - interval '80 hours' WHERE id = ${professionalId}
    `
    expect((await sendOnboardingReminders(sql)).sent).toBe(1)
    expect((await sendOnboardingReminders(sql)).sent).toBe(0)

    const [count] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM notifications
       WHERE user_id = ${userId} AND type LIKE 'onboarding_resume_%' AND channel = 'in_app'
    `
    expect(count!.count).toBe(2)
  })

  it('o lembrete aponta para o passo exato onde a pessoa ficou', async () => {
    const professionalId = await startOnboarding()
    await sql`
      UPDATE professionals
         SET onboarding_step = 4, updated_at = now() - interval '30 hours'
       WHERE id = ${professionalId}
    `
    await sendOnboardingReminders(sql)

    const [row] = await sql<{ payload: { text: string } }[]>`
      SELECT payload FROM notifications
       WHERE type = 'onboarding_resume_24h' AND channel = 'in_app'
    `
    expect(row!.payload.text).toContain('/onboarding/horarios')
  })

  it('quem ja publicou nao recebe lembretes', async () => {
    const professionalId = await startOnboarding()
    await sql`
      UPDATE professionals
         SET status = 'active', published_at = now(), updated_at = now() - interval '30 hours'
       WHERE id = ${professionalId}
    `
    expect((await sendOnboardingReminders(sql)).sent).toBe(0)
  })
})

describe('§13.8 — lista de ativacao', () => {
  it('mostra as tarefas com o beneficio, e nunca uma percentagem', async () => {
    const professionalId = await startOnboarding()
    const completeness = computeCompleteness(await loadCompletenessInput(sql, professionalId))

    const input = {
      completeness,
      published: true,
      hasServices: false,
      appointments: 0,
      bookingsFromLink: 0,
      clientRecords: 0,
    }

    const tasks = activationTasks(input)
    expect(tasks.find((t) => t.key === 'publicar')!.done).toBe(true)
    expect(tasks.find((t) => t.key === 'portfolio')!.benefit).toBe('Aparecer nas buscas')

    for (const task of tasks) {
      expect(task.benefit ?? '').not.toMatch(/\d+\s*%/)
    }
    expect(shouldShowTasks(input)).toBe(true)
  })

  it('desaparece quando o perfil e listavel E ja houve marcacoes', async () => {
    const listable = computeCompleteness({
      hasAvatar: true,
      bioLength: 120,
      categoryCount: 1,
      specialtyCount: 1,
      activeServicesWithPrice: 3,
      weekdaysWithHours: 5,
      hasGeocodedLocation: true,
      portfolioItems: 3,
      hasCancellationPolicy: true,
    })

    const base = {
      completeness: listable,
      published: true,
      hasServices: true,
      bookingsFromLink: 1,
      clientRecords: 2,
    }

    // Perfil completo mas sem clientes: continua a empurrar.
    expect(shouldShowTasks({ ...base, appointments: 0 })).toBe(true)
    // Com a primeira marcacao feita, sai do caminho.
    expect(shouldShowTasks({ ...base, appointments: 1 })).toBe(false)
  })
})

export { TZ }
