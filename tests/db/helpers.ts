/**
 * Harness dos testes contra Postgres real.
 *
 * Os testes de concorrencia so significam alguma coisa contra a base verdadeira:
 * a restricao de exclusao e o bloqueio consultivo nao existem em memoria.
 */
import '@/env'
import { createClient, type Db } from '@/db/client'
import { migrate } from '@/db/migrate'
import { at, TZ } from '@/core/availability/testing'

const TEST_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://prihora:prihora@localhost:55432/prihora_test'

let client: Db | null = null

export async function testDb(): Promise<Db> {
  if (!client) {
    client = createClient(TEST_URL, { max: 20 })
    await migrate(client, { log: false })
  }
  return client
}

export async function closeTestDb(): Promise<void> {
  if (client) {
    await client.end()
    client = null
  }
}

/** Limpa os dados sem destruir o esquema — muito mais rapido do que remigrar. */
export async function truncateAll(sql: Db): Promise<void> {
  await sql.unsafe(`
    TRUNCATE TABLE
      notifications, attribution_touches, favorites, reports, demand_signals,
      consents, data_requests, reviews, media_files, geocode_cache,
      availability_day_index, availability_windows,
      appointment_events, appointments, booking_requests, client_records,
      professional_slug_history, catalog_services,
      time_off, schedule_exceptions,
      working_hours, professional_services, services, portfolio_items,
      establishment_members, establishments, professionals, locations, categories,
      sessions, otp_codes, audit_log, users
    RESTART IDENTITY CASCADE
  `)

  await restoreReferenceData(sql)
}

/**
 * Repoe os dados de referencia semeados pelas migracoes.
 *
 * `feature_flags.updated_by` referencia `users`, e TRUNCATE ... CASCADE arrasta consigo
 * qualquer tabela que referencie as truncadas — mesmo as que nao estao na lista. Em
 * producao ninguem trunca `users`, por isso e um problema so dos testes; mas sem isto
 * cada caso comecaria com a plataforma sem interruptores nenhuns.
 */
async function restoreReferenceData(sql: Db): Promise<void> {
  await sql`
    INSERT INTO feature_flags (key, enabled, description, payload) VALUES
      ('marketplace', false, 'Busca e descoberta publica.', '{"zones": []}'),
      ('available_now', false, 'Janelas de "Disponivel agora" (RN-051).', '{}'),
      ('reviews', false, 'Avaliacoes verificadas (RN-100).', '{}'),
      ('home_service_booking', false, 'Reserva online ao domicilio (RN-141).', '{}')
    ON CONFLICT (key) DO NOTHING
  `

  // O catalogo do onboarding e semeado por migracao e cai no mesmo CASCADE.
  await sql.unsafe(`
    INSERT INTO categories (slug, name, sort_order, synonyms, default_schedule) VALUES
      ('unhas', 'Unhas', 1, ARRAY['manicure', 'gel'],
       '{"weekdays": [2,3,4,5,6], "start": "10:00", "end": "19:00", "saturdayEnd": "17:00", "lunch": ["13:00","14:00"]}'),
      ('cabelo', 'Cabelo', 2, ARRAY['corte'],
       '{"weekdays": [2,3,4,5,6], "start": "09:30", "end": "19:00", "saturdayEnd": "18:00", "lunch": ["13:00","14:00"]}'),
      ('barba', 'Barba', 3, ARRAY['barbeiro'],
       '{"weekdays": [2,3,4,5,6], "start": "09:00", "end": "19:00", "saturdayEnd": "18:00", "lunch": ["13:00","14:00"]}'),
      ('tatuagem', 'Tatuagem', 4, ARRAY['tattoo'],
       '{"weekdays": [2,3,4,5,6], "start": "12:00", "end": "20:00"}'),
      ('massagem', 'Massagem', 5, ARRAY['massagista'],
       '{"weekdays": [1,2,3,4,5,6], "start": "10:00", "end": "20:00", "saturdayEnd": "14:00", "lunch": ["13:00","14:00"]}'),
      ('estetica', 'Estetica', 6, ARRAY['depilacao'],
       '{"weekdays": [1,2,3,4,5,6], "start": "10:00", "end": "19:00", "saturdayEnd": "14:00", "lunch": ["13:00","14:00"]}'),
      ('maquilhagem', 'Maquilhagem', 7, ARRAY['make up'],
       '{"weekdays": [2,3,4,5,6], "start": "09:00", "end": "19:00"}'),
      ('sobrancelhas', 'Sobrancelhas e pestanas', 8, ARRAY['henna'],
       '{"weekdays": [2,3,4,5,6], "start": "10:00", "end": "19:00", "lunch": ["13:00","14:00"]}'),
      ('podologia', 'Podologia', 9, ARRAY['podologista', 'quiropodia'],
       '{"weekdays": [1,2,3,4,5,6], "start": "09:00", "end": "19:00", "saturdayEnd": "13:00", "lunch": ["13:00","14:00"]}')
    ON CONFLICT (slug) DO NOTHING
  `)

  await sql.unsafe(`
    INSERT INTO catalog_services (category_id, name, duration_min, price_cents, price_type, buffer_after_min, preselected, sort_order)
    SELECT c.id, v.name, v.duration_min, v.price_cents, v.price_type::price_type, v.buffer, v.pre, v.ord
      FROM (VALUES
        ('unhas', 'Manicure', 30, 1500, 'fixed', 5, true, 1),
        ('unhas', 'Manicure com verniz gel', 60, 2500, 'fixed', 10, true, 2),
        ('unhas', 'Unhas de gel — aplicacao', 90, 3500, 'fixed', 10, true, 3),
        ('unhas', 'Manutencao de gel', 75, 2800, 'fixed', 10, true, 4),
        ('unhas', 'Pedicure', 45, 2000, 'fixed', 10, true, 5),
        ('unhas', 'Remocao de gel', 30, 1000, 'fixed', 5, false, 6),
        ('tatuagem', 'Consulta e orcamento', 30, 0, 'fixed', 10, true, 1),
        ('tatuagem', 'Sessao (1 hora)', 60, 7000, 'from', 20, true, 2),
        ('podologia', 'Consulta de podologia', 45, 3500, 'fixed', 15, true, 1),
        ('podologia', 'Quiropodia — tratamento geral', 45, 3000, 'fixed', 15, true, 2),
        ('podologia', 'Unha encravada — tratamento conservador', 30, 3500, 'fixed', 15, true, 3),
        ('podologia', 'Onicomicose — tratamento', 45, 3500, 'fixed', 15, true, 4),
        ('podologia', 'Pe diabetico — avaliacao e tratamento', 60, 4000, 'fixed', 20, true, 5),
        ('podologia', 'Cirurgia ungueal (onicocriptose)', 60, 9000, 'from', 30, false, 6)
      ) AS v (slug, name, duration_min, price_cents, price_type, buffer, pre, ord)
      JOIN categories c ON c.slug = v.slug
    ON CONFLICT (category_id, name) DO NOTHING
  `)

  // Os pesos do ranking tambem caem no CASCADE por referenciarem `users`.
  await sql.unsafe(`
    INSERT INTO ranking_weights (version, weights, active, note) VALUES (
      1,
      '{"match":3.0,"proximity":2.0,"availability":2.5,"quality":1.5,"reliability":1.0,
        "responsiveness":0.5,"completeness":0.5,"recurrence":0.5,"dormancyPenalty":2.0,
        "availableNowBoost":1.5,"newcomerBoost":0.8}'::jsonb,
      true, 'Pesos iniciais.'
    )
    ON CONFLICT (version) DO NOTHING
  `)
}

export interface Fixture {
  userId: string
  professionalId: string
  serviceId: string
  locationId: string
  clientUserId: string
}

export interface FixtureOptions {
  bookingMode?: 'auto' | 'approval'
  durationMin?: number
  bufferBeforeMin?: number | null
  bufferAfterMin?: number | null
  minNoticeMinutes?: number
  granularityMin?: number
  /** Horas locais por dia da semana, em todos os dias: `['09:00-13:00']`. */
  hours?: readonly string[]
}

/** Cria a Ana: um perfil ativo, com um servico e horario, pronto a receber marcacoes. */
export async function seedProfessional(sql: Db, options: FixtureOptions = {}): Promise<Fixture> {
  const hours = options.hours ?? ['09:00-19:00']

  const [owner] = await sql<{ id: string }[]>`
    INSERT INTO users (email, name, roles)
    VALUES ('ana@exemplo.pt', 'Ana Ribeiro', ARRAY['client', 'professional'])
    RETURNING id
  `
  const [client_] = await sql<{ id: string }[]>`
    INSERT INTO users (email, name, roles)
    VALUES ('cliente@exemplo.pt', 'Marta Sousa', ARRAY['client'])
    RETURNING id
  `
  // A taxonomia e dado de referencia semeado por migracao: reutiliza-se, nao se recria.
  const [category] = await sql<{ id: string }[]>`
    SELECT id FROM categories WHERE slug = 'unhas'
  `
  const [professional] = await sql<{ id: string }[]>`
    INSERT INTO professionals (
      user_id, slug, display_name, timezone, status, booking_mode,
      min_notice_minutes, slot_granularity_min, category_ids
    ) VALUES (
      ${owner!.id}, 'ana-ribeiro', 'Ana Ribeiro', ${TZ}, 'active',
      ${options.bookingMode ?? 'auto'}::booking_mode,
      ${options.minNoticeMinutes ?? 120}, ${options.granularityMin ?? 15},
      ARRAY[${category!.id}]::uuid[]
    )
    RETURNING id
  `
  const [location] = await sql<{ id: string }[]>`
    INSERT INTO locations (owner_type, owner_id, label, address_line1, postal_code, city, geo, is_primary)
    VALUES ('professional', ${professional!.id}, 'Estudio Alvalade', 'Rua A, 1', '1700-000', 'Lisboa',
            ST_SetSRID(ST_MakePoint(-9.1442, 38.7566), 4326)::geography, true)
    RETURNING id
  `
  await sql`UPDATE professionals SET primary_location_id = ${location!.id} WHERE id = ${professional!.id}`

  const [service] = await sql<{ id: string }[]>`
    INSERT INTO services (owner_type, owner_id, category_id, name, duration_min,
                          buffer_before_min, buffer_after_min, price_type, price_cents, modes)
    VALUES ('professional', ${professional!.id}, ${category!.id}, 'Gel',
            ${options.durationMin ?? 60}, ${options.bufferBeforeMin ?? null}, ${options.bufferAfterMin ?? null},
            'fixed', 2800, ARRAY['at_venue']::service_mode[])
    RETURNING id
  `
  await sql`
    INSERT INTO professional_services (professional_id, service_id)
    VALUES (${professional!.id}, ${service!.id})
  `

  for (let weekday = 0; weekday <= 6; weekday++) {
    for (const range of hours) {
      const [start, end] = range.split('-')
      await sql`
        INSERT INTO working_hours (professional_id, location_id, weekday, start_time, end_time)
        VALUES (${professional!.id}, ${location!.id}, ${weekday}, ${start!}, ${end!})
      `
    }
  }

  return {
    userId: owner!.id,
    professionalId: professional!.id,
    serviceId: service!.id,
    locationId: location!.id,
    clientUserId: client_!.id,
  }
}

export { at, TZ }
