/**
 * Dados de desenvolvimento: a Ana, do doc 02.
 *
 * Cabeleireira independente em Lisboa, com estudio proprio, tres servicos e horario
 * de terca a sabado. E o cenario com que os ecras foram pensados.
 */
import '../env'
import { createClient } from './client'
import { migrate } from './migrate'
import { createBooking } from '../server/booking/create'
import { civilDateOf, startOfCivilDay } from '../core/time/zone'
import { refreshCompleteness } from '../server/profile/queries'

const TZ = 'Europe/Lisbon'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL nao definida.')

const sql = createClient(url, { max: 4 })

try {
  await migrate(sql, { log: false })

  const email = 'ana@exemplo.pt'
  const existing = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`
  if (existing.length > 0) {
    console.log(`Ja existe ${email}. Use npm run db:reset antes de semear de novo.`)
    process.exit(0)
  }

  const [owner] = await sql<{ id: string }[]>`
    INSERT INTO users (email, email_verified_at, name, roles)
    VALUES (${email}, now(), 'Ana Ribeiro', ARRAY['client', 'professional'])
    RETURNING id
  `

  // A taxonomia e o catalogo do onboarding sao dados de referencia semeados pelas
  // migracoes (doc 13, §13.5): reutilizam-se, nao se recriam.
  const [cabelo] = await sql<{ id: string }[]>`SELECT id FROM categories WHERE slug = 'cabelo'`
  if (!cabelo) throw new Error('Categorias de referencia em falta: corra as migracoes.')

  const [professional] = await sql<{ id: string }[]>`
    INSERT INTO professionals (
      user_id, slug, display_name, headline, bio, timezone, status, visibility,
      booking_mode, min_notice_minutes, slot_granularity_min,
      default_buffer_after_min, cancellation_window_hours, category_ids, specialties,
      onboarding_step, onboarding_started_at, published_at
    ) VALUES (
      ${owner!.id}, 'ana-ribeiro', 'Ana Ribeiro',
      'Cabeleireira em Alvalade, especialista em loiros',
      'Trabalho sozinha, sem pressas, com marcacao. Cada atendimento tem o tempo que precisa.',
      ${TZ}, 'active', 'link_only', 'auto', 120, 60, 10, 12,
      ARRAY[${cabelo.id}]::uuid[], ARRAY['loiros', 'madeixas'],
      9, now() - interval '3 days', now() - interval '2 days'
    )
    RETURNING id
  `

  const [location] = await sql<{ id: string }[]>`
    INSERT INTO locations (owner_type, owner_id, label, address_line1, postal_code, city,
                           municipality, geo, is_primary, notes_for_client)
    VALUES ('professional', ${professional!.id}, 'Estudio Alvalade', 'Av. de Roma 12, 2.o Dto',
            '1700-345', 'Lisboa', 'Lisboa',
            ST_SetSRID(ST_MakePoint(-9.1373, 38.7509), 4326)::geography, true,
            'Toque a campainha do 2.o direito. Ha lugar para estacionar na rua de tras.')
    RETURNING id
  `
  await sql`UPDATE professionals SET primary_location_id = ${location!.id} WHERE id = ${professional!.id}`

  const services = await sql<{ id: string; name: string }[]>`
    INSERT INTO services (owner_type, owner_id, category_id, name, description, duration_min,
                          buffer_after_min, price_type, price_cents, modes, sort_order)
    VALUES
      ('professional', ${professional!.id}, ${cabelo.id}, 'Corte e brushing',
       'Lavagem, corte e brushing.', 60, 10, 'fixed', 2800, ARRAY['at_venue']::service_mode[], 1),
      ('professional', ${professional!.id}, ${cabelo.id}, 'Madeixas',
       'Madeixas com matizacao. Preco a partir de, depende do comprimento.',
       180, 15, 'from', 8500, ARRAY['at_venue']::service_mode[], 2),
      ('professional', ${professional!.id}, ${cabelo.id}, 'Penteado ao domicilio',
       'Para casamentos e eventos. Desloco-me ate 15 km.',
       90, 0, 'fixed', 6500, ARRAY['at_client_home']::service_mode[], 3)
    RETURNING id, name
  `

  for (const service of services) {
    await sql`
      INSERT INTO professional_services (professional_id, service_id)
      VALUES (${professional!.id}, ${service.id})
    `
  }

  // Terca a sexta com pausa de almoco; sabado so de manha.
  for (const weekday of [2, 3, 4, 5]) {
    await sql`
      INSERT INTO working_hours (professional_id, location_id, weekday, start_time, end_time)
      VALUES (${professional!.id}, ${location!.id}, ${weekday}, '09:00', '13:00'),
             (${professional!.id}, ${location!.id}, ${weekday}, '14:30', '19:00')
    `
  }
  await sql`
    INSERT INTO working_hours (professional_id, location_id, weekday, start_time, end_time)
    VALUES (${professional!.id}, ${location!.id}, 6, '09:00', '14:00')
  `

  const [client] = await sql<{ id: string }[]>`
    INSERT INTO users (email, email_verified_at, name, roles)
    VALUES ('marta@exemplo.pt', now(), 'Marta Sousa', ARRAY['client'])
    RETURNING id
  `

  // Conta de backoffice para desenvolvimento. Em producao os papeis sao atribuidos
  // a mao na base — nao ha caminho na aplicacao para alguem se tornar administrador.
  await sql`
    INSERT INTO users (email, email_verified_at, name, roles)
    VALUES ('admin@exemplo.pt', now(), 'Equipa Prihora', ARRAY['client', 'admin'])
  `

  // Duas marcacoes no proximo dia util com horario, para a agenda nao abrir vazia.
  const today = civilDateOf(Date.now(), TZ)
  const target = nextWorkingDate(today)
  const dayStart = startOfCivilDay(target, TZ)

  await createBooking(sql, {
    professionalId: professional!.id,
    serviceId: services[0]!.id,
    startsAt: dayStart + 10 * 3_600_000,
    mode: 'at_venue',
    source: 'direct_link',
    requestKey: `seed-${target}-1`,
    actor: { type: 'client', userId: client!.id },
    client: { userId: client!.id, name: 'Marta Sousa', phone: '+351912345678' },
    locationId: location!.id,
  })

  await createBooking(sql, {
    professionalId: professional!.id,
    serviceId: services[0]!.id,
    startsAt: dayStart + 15 * 3_600_000,
    mode: 'at_venue',
    source: 'manual',
    requestKey: `seed-${target}-2`,
    actor: { type: 'professional', userId: owner!.id },
    client: { name: 'Ines Carvalho', phone: '+351913333333' },
    validation: 'manual',
    locationId: location!.id,
  })

  // RN-110: o score e derivado. Sem isto ficaria a zero ate a primeira edicao, e o
  // criterio de listagem (RN-061) leria um valor que nao corresponde ao perfil.
  const completeness = await refreshCompleteness(sql, professional!.id)

  console.log(`Score de completude: ${completeness.score}/100.`)
  console.log(`Perfil publico em /ana-ribeiro`)
  console.log(`Backoffice em /admin — entre com admin@exemplo.pt`)
  console.log(`Semeado. Entre com ${email} em /entrar — o codigo aparece na consola do servidor.`)
  console.log(`Agenda com marcacoes em ${target}.`)
} finally {
  await sql.end()
}

/** Terca a sabado; salta domingo e segunda, que a Ana nao trabalha. */
function nextWorkingDate(from: string): string {
  let cursor = Date.parse(`${from}T12:00:00Z`)
  for (let i = 0; i < 10; i++) {
    cursor += 86_400_000
    const weekday = new Date(cursor).getUTCDay()
    if (weekday >= 2) return new Date(cursor).toISOString().slice(0, 10)
  }
  return new Date(cursor).toISOString().slice(0, 10)
}
