/**
 * Marco 3: marketplace, avaliacoes, "disponivel agora" e indice de dias.
 *
 * Criterios de aceite: US-010, US-011, US-054, US-072, RN-061, RN-100 a RN-108,
 * RN-120 a RN-125 e o doc 12 §12.9.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@/db/client'
import { searchMarketplace } from '@/server/marketplace/search'
import { reverseGeocode } from '@/server/geo/geocode'
import { computeDayIndex, reconcileDayIndex, refreshDayIndex } from '@/server/marketplace/day-index'
import {
  activateAvailableNow,
  endAvailableNow,
  expireAvailableNowWindows,
  loadAvailableNowState,
} from '@/server/marketplace/available-now'
import {
  checkEligibility,
  createReview,
  listPublicReviews,
  overallOf,
  ratingBreakdown,
  replyToReview,
} from '@/server/reviews/reviews'
import { hasAvailability } from '@/core/availability/engine'
import { loadScheduleSnapshot } from '@/server/availability/repository'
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

/** Torna o perfil elegivel para o marketplace (RN-061) e liga a busca na zona. */
async function makeListable(zones: string[] = []): Promise<void> {
  await sql`
    UPDATE professionals
       SET visibility = 'listed', completeness_score = 85, published_at = now() - interval '90 days'
     WHERE id = ${fx.professionalId}
  `
  await sql`
    UPDATE feature_flags
       SET enabled = true, payload = ${sql.json({ zones } as never)}
     WHERE key = 'marketplace'
  `
  await refreshDayIndex(sql, fx.professionalId, NOW)
}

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

describe('hasAvailability — a quarta operacao do motor', () => {
  it('responde se ha vaga e quao cedo, sem calcular slots', async () => {
    const snapshot = await loadScheduleSnapshot(sql, fx.professionalId, DAY, DAY)
    const result = hasAvailability(snapshot, { from: DAY, to: DAY }, { now: NOW })

    expect(result.available).toBe(true)
    expect(result.firstFreeAt).toBe(at(DAY, '09:00'))
    expect(result.freeMinutes).toBe(240)
    expect(result.maxFreeBlockMin).toBe(240)
  })

  it('descarta servicos longos sem calcular nada', async () => {
    const snapshot = await loadScheduleSnapshot(sql, fx.professionalId, DAY, DAY)
    // Nao ha bloco de 5 horas num horario de 4.
    const longo = hasAvailability(snapshot, { from: DAY, to: DAY }, { now: NOW }, { minBlockMinutes: 300 })
    expect(longo.available).toBe(false)
  })
})

describe('indice de dias (doc 12 §12.9)', () => {
  it('resume os proximos 14 dias', async () => {
    const summaries = await computeDayIndex(sql, fx.professionalId, DAY, 14, NOW)
    expect(summaries).toHaveLength(14)
    expect(summaries[0]).toMatchObject({ date: DAY, hasFreeSlot: true, freeMinutes: 240 })
  })

  it('grava e limpa o que sai do horizonte', async () => {
    await refreshDayIndex(sql, fx.professionalId, NOW)

    const [count] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM availability_day_index WHERE professional_id = ${fx.professionalId}
    `
    expect(count!.count).toBe(14)

    // Uma linha antiga fica fora do horizonte e desaparece na atualizacao seguinte.
    await sql`
      INSERT INTO availability_day_index (professional_id, date, has_free_slot)
      VALUES (${fx.professionalId}, '2020-01-01', true)
    `
    await refreshDayIndex(sql, fx.professionalId, NOW)

    const [after] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM availability_day_index
       WHERE professional_id = ${fx.professionalId} AND date = '2020-01-01'
    `
    expect(after!.count).toBe(0)
  })

  it('a reconciliacao deteta divergencia em vez de a esconder', async () => {
    await refreshDayIndex(sql, fx.professionalId, NOW)

    // Simula um caminho de invalidacao em falta: o indice diz que ha vaga, a agenda nao.
    await sql`
      UPDATE availability_day_index SET has_free_slot = false
       WHERE professional_id = ${fx.professionalId} AND date = ${DAY}
    `

    const report = await reconcileDayIndex(sql, NOW)
    expect(report.divergences.length).toBeGreaterThan(0)
    expect(report.divergences[0]).toMatchObject({ date: DAY, field: 'has_free_slot' })

    // E corrige, depois de a ter reportado.
    const [row] = await sql<{ has_free_slot: boolean }[]>`
      SELECT has_free_slot FROM availability_day_index
       WHERE professional_id = ${fx.professionalId} AND date = ${DAY}
    `
    expect(row!.has_free_slot).toBe(true)
  })
})

describe('US-010 e US-011 — busca', () => {
  it('o marketplace desligado nao responde a nada', async () => {
    const result = await searchMarketplace(sql, { term: 'gel', now: NOW })
    expect(result.marketplaceOpen).toBe(false)
    expect(result.cards).toEqual([])
  })

  it('RN-061 — perfis abaixo de 70 de completude nao sao listados', async () => {
    await makeListable()
    await sql`UPDATE professionals SET completeness_score = 55 WHERE id = ${fx.professionalId}`

    const result = await searchMarketplace(sql, { term: 'gel', now: NOW })
    expect(result.cards).toEqual([])
  })

  it('devolve o cartao com horarios reais, calculados no fim', async () => {
    await makeListable()
    const result = await searchMarketplace(sql, { term: 'gel', when: 'qualquer', now: NOW })

    expect(result.marketplaceOpen).toBe(true)
    expect(result.cards).toHaveLength(1)

    const card = result.cards[0]!
    expect(card.slug).toBe('ana-ribeiro')
    expect(card.fromPriceCents).toBe(2800)
    // Os horarios vem do calculo real, nunca do indice.
    expect(card.slots.length).toBeGreaterThan(0)
    expect(card.slots[0]!.local).toMatch(/^\d{2}:\d{2}$/)
  })

  it('encontra por nome, por servico e por sinonimo da categoria', async () => {
    await makeListable()
    for (const term of ['Ana', 'Gel', 'manicure']) {
      const result = await searchMarketplace(sql, { term, when: 'qualquer', now: NOW })
      expect(result.cards.length, term).toBe(1)
    }
  })

  it('uma busca sem resultados fica registada para o backoffice (B7)', async () => {
    await makeListable()
    const result = await searchMarketplace(sql, {
      term: 'tatuagem japonesa',
      municipality: 'Lisboa',
      now: NOW,
    })

    expect(result.cards).toEqual([])
    expect(result.recordedNoResults).toBe(true)

    const [signal] = await sql<{ query: string; municipality: string }[]>`
      SELECT query, municipality FROM demand_signals WHERE kind = 'search_no_results'
    `
    expect(signal!.query).toBe('tatuagem japonesa')
    expect(signal!.municipality).toBe('Lisboa')
  })

  /**
   * A busca deixou de recusar por zona: procurar onde nao ha ninguem devolve os mais
   * proximos, com o ecra a dizer que ali nao ha nada. O interruptor geral mantem-se.
   */
  it('procurar onde nao ha ninguem devolve os mais proximos, e di-lo', async () => {
    await makeListable(['Porto'])

    // A profissional esta em Lisboa e a lista de zonas diz Porto — ja nao importa.
    const emLisboa = await searchMarketplace(sql, {
      term: 'gel',
      municipality: 'Lisboa',
      when: 'qualquer',
      now: NOW,
    })
    expect(emLisboa.marketplaceOpen).toBe(true)
    expect(emLisboa.scope).toBe('region')
    expect(emLisboa.cards.map((c) => c.slug)).toEqual(['ana-ribeiro'])

    // Numa cidade onde nao ha ninguem: responde na mesma, marcado como "os mais
    // proximos", com o nome do sitio pedido e a distancia ao primeiro.
    const emBraga = await searchMarketplace(sql, {
      term: 'gel',
      municipality: 'Braga',
      when: 'qualquer',
      now: NOW,
    })
    expect(emBraga.marketplaceOpen).toBe(true)
    expect(emBraga.scope).toBe('nearby')
    expect(emBraga.requestedPlace).toBe('Braga')
    expect(emBraga.cards.map((c) => c.slug)).toEqual(['ana-ribeiro'])
    // A distancia e medida ate ao sitio procurado, e nao ate a pessoa.
    expect(emBraga.nearestKm).toBeGreaterThan(100)

    // Cair para fora da regiao E uma busca sem resultados no sitio pedido — e o sinal
    // que diz onde falta oferta. O portao antigo escondia-o; agora fica registado.
    expect(emBraga.recordedNoResults).toBe(true)
    const [signal] = await sql<{ municipality: string }[]>`
      SELECT municipality FROM demand_signals WHERE kind = 'search_no_results'
    `
    expect(signal!.municipality).toBe('Braga')
  })

  it('escolher varios servicos e OU, nao E', async () => {
    await makeListable()

    // A fixture faz unhas. Uma categoria que ela nao faz nao devolve nada...
    const so = await searchMarketplace(sql, { categorySlugs: ['podologia'], when: 'qualquer', now: NOW })
    expect(so.cards).toEqual([])

    // ...mas juntar as duas devolve-a. Quem toca em dois cartoes esta a dizer "isto ou
    // aquilo"; interseccao devolveria vazio quase sempre e a escolha multipla ficaria
    // a prometer o contrario do que faz.
    const ambas = await searchMarketplace(sql, {
      categorySlugs: ['podologia', 'unhas'],
      when: 'qualquer',
      now: NOW,
    })
    expect(ambas.cards.map((c) => c.slug)).toEqual(['ana-ribeiro'])

    // Slugs repetidas nao alteram o resultado.
    const repetida = await searchMarketplace(sql, {
      categorySlugs: ['unhas', 'unhas'],
      when: 'qualquer',
      now: NOW,
    })
    expect(repetida.cards).toHaveLength(1)
  })

  /**
   * Com coordenadas nao ha nome de sitio a comparar, por isso "a minha regiao" e um
   * raio. Quem esta a 6 km de um estudio nao esta fora da regiao em nenhum sentido
   * util, e nao pode levar o aviso de "nao ha ninguem aqui".
   */
  it('por coordenadas, a regiao e um raio — e fora dele o aviso aparece', async () => {
    await makeListable(['Lisboa'])

    const aqui = await searchMarketplace(sql, {
      term: 'gel',
      geo: { lat: 38.7566, lng: -9.1442 },
      when: 'qualquer',
      now: NOW,
    })
    expect(aqui.scope).toBe('region')
    expect(aqui.cards[0]!.distanceKm).toBe(0)

    // Concelho vizinho, dentro do raio: continua a contar como a mesma regiao.
    const vizinho = await searchMarketplace(sql, {
      term: 'gel',
      geo: { lat: 38.81, lng: -9.16 },
      when: 'qualquer',
      now: NOW,
    })
    expect(vizinho.scope).toBe('region')

    // Do Porto, ninguem esta dentro do raio: responde, mas avisado e com a distancia.
    const porto = await searchMarketplace(sql, {
      term: 'gel',
      geo: { lat: 41.15, lng: -8.61 },
      when: 'qualquer',
      now: NOW,
    })
    expect(porto.marketplaceOpen).toBe(true)
    expect(porto.scope).toBe('nearby')
    expect(porto.cards.map((c) => c.slug)).toEqual(['ana-ribeiro'])
    expect(porto.nearestKm).toBeGreaterThan(200)
  })

  /**
   * O campo da localidade e preenchido por geocodificacao inversa, e nao pela zona de
   * oferta mais proxima: quem esta em Odivelas tem de ler "Odivelas". Estes casos usam
   * a cache para nao dependerem da rede — o que se verifica e que a cache responde e
   * que a chave e uma AREA, nao um ponto.
   */
  it('a localidade vem da cache por area de cerca de 1 km', async () => {
    await sql`
      INSERT INTO geocode_cache (query, lat, lng, city, municipality, postal_code, provider)
      VALUES ('reverso:38.76,-9.14', null, null, 'Lisboa', 'Lisboa', null, 'nominatim')
    `

    // Dois pontos diferentes dentro da mesma celula partilham a resposta.
    expect(await reverseGeocode(sql, { lat: 38.756, lng: -9.144 })).toEqual({ locality: 'Lisboa' })
    expect(await reverseGeocode(sql, { lat: 38.761, lng: -9.139 })).toEqual({ locality: 'Lisboa' })

    // Uma resposta negativa tambem fica guardada: repetir daria o mesmo e gastaria o
    // limite do fornecedor na mesma.
    await sql`
      INSERT INTO geocode_cache (query, lat, lng, city, municipality, postal_code, provider)
      VALUES ('reverso:35.00,-25.00', null, null, null, null, null, 'nominatim')
    `
    expect(await reverseGeocode(sql, { lat: 35, lng: -25 })).toBeNull()

    // Coordenadas invalidas nem chegam a perguntar.
    expect(await reverseGeocode(sql, { lat: Number.NaN, lng: 0 })).toBeNull()
  })

  it('o sinal de procura guarda a area, e nao o ponto de onde alguem procurou', async () => {
    await makeListable(['Lisboa'])
    await searchMarketplace(sql, {
      term: 'tatuagem japonesa',
      geo: { lat: 38.7566123, lng: -9.1442987 },
      municipality: 'Lisboa',
      now: NOW,
    })

    const [signal] = await sql<{ lat: number; lng: number }[]>`
      SELECT ST_Y(geo::geometry) AS lat, ST_X(geo::geometry) AS lng
        FROM demand_signals WHERE kind = 'search_no_results'
    `
    // Duas casas decimais: cerca de 1 km, que e a granularidade a que a pergunta "onde
    // falta oferta?" se responde. O registo vive 2 anos; o ponto exacto nao precisa de.
    expect(signal!.lat).toBeCloseTo(38.76, 6)
    expect(signal!.lng).toBeCloseTo(-9.14, 6)
  })

  /**
   * Sem localidade nao ha regiao de que se possa estar fora, e por isso nao ha aviso
   * nenhum a dar. Quem escolhe "Cabelo" na home e carrega em Procurar sem escrever nada
   * ve tudo o que existe.
   */
  it('sem localidade, nao ha regiao — mostra tudo, sem aviso', async () => {
    await makeListable(['Lisboa'])

    const semOnde = await searchMarketplace(sql, { term: 'gel', when: 'qualquer', now: NOW })
    expect(semOnde.scope).toBe('anywhere')
    expect(semOnde.requestedPlace).toBeNull()
    expect(semOnde.nearestKm).toBeNull()
    expect(semOnde.cards.map((c) => c.slug)).toEqual(['ana-ribeiro'])

    // Um campo de localidade vazio nao e uma localidade: conta como nao ter dito nada.
    expect((await searchMarketplace(sql, { term: 'gel', municipality: '  ', when: 'qualquer', now: NOW })).scope)
      .toBe('anywhere')

    // Numa cidade sem oferta, continua a aparecer — mas ai ja com aviso.
    await sql`UPDATE locations SET city = 'Braga', municipality = 'Braga' WHERE id = ${fx.locationId}`
    const aindaAparece = await searchMarketplace(sql, { term: 'gel', when: 'qualquer', now: NOW })
    expect(aindaAparece.cards.map((c) => c.slug)).toEqual(['ana-ribeiro'])
  })

  it('RN-122 — com filtro temporal, quem nao tem vaga nao aparece', async () => {
    await makeListable()
    // Ocupa o dia inteiro com um bloqueio.
    await sql`
      INSERT INTO time_off (professional_id, type, starts_at, ends_at)
      VALUES (${fx.professionalId}, 'block', ${new Date(at(DAY, '00:00'))}, ${new Date(at('2026-08-21', '23:59'))})
    `
    await refreshDayIndex(sql, fx.professionalId, at(DAY, '08:00'))

    const comFiltro = await searchMarketplace(sql, {
      term: 'gel',
      when: 'hoje',
      now: at(DAY, '08:00'),
    })
    expect(comFiltro.cards).toEqual([])
  })

  it('ordena por proximidade quando ha geolocalizacao', async () => {
    await makeListable()

    // Segundo profissional, no Porto.
    const [outro] = await sql<{ id: string }[]>`
      INSERT INTO users (email, name, roles) VALUES ('porto@exemplo.pt', 'Rita', ARRAY['professional'])
      RETURNING id
    `
    const [pro2] = await sql<{ id: string }[]>`
      INSERT INTO professionals (user_id, slug, display_name, status, visibility,
                                 completeness_score, category_ids, published_at)
      SELECT ${outro!.id}, 'rita-porto', 'Rita Porto', 'active', 'listed', 85, category_ids,
             now() - interval '90 days'
        FROM professionals WHERE id = ${fx.professionalId}
      RETURNING id
    `
    const [loc2] = await sql<{ id: string }[]>`
      INSERT INTO locations (owner_type, owner_id, label, address_line1, postal_code, city, geo, is_primary)
      VALUES ('professional', ${pro2!.id}, 'Estudio', 'Rua B', '4000-000', 'Porto',
              ST_SetSRID(ST_MakePoint(-8.6291, 41.1579), 4326)::geography, true)
      RETURNING id
    `
    await sql`UPDATE professionals SET primary_location_id = ${loc2!.id} WHERE id = ${pro2!.id}`

    const [service2] = await sql<{ id: string }[]>`
      INSERT INTO services (owner_type, owner_id, name, duration_min, price_type, price_cents, modes)
      VALUES ('professional', ${pro2!.id}, 'Gel', 60, 'fixed', 2800, ARRAY['at_venue']::service_mode[])
      RETURNING id
    `
    await sql`
      INSERT INTO professional_services (professional_id, service_id) VALUES (${pro2!.id}, ${service2!.id})
    `
    for (let weekday = 0; weekday <= 6; weekday++) {
      await sql`
        INSERT INTO working_hours (professional_id, weekday, start_time, end_time)
        VALUES (${pro2!.id}, ${weekday}, '09:00', '13:00')
      `
    }
    await refreshDayIndex(sql, pro2!.id, NOW)

    // De Lisboa, o Porto nem entra: ha quem esteja na regiao, e e so isso que se ve.
    // Mostrar alguem a 270 km ao lado de alguem a 1 km nao ajuda ninguem a decidir.
    const emLisboa = await searchMarketplace(sql, {
      term: 'gel',
      when: 'qualquer',
      geo: { lat: 38.7566, lng: -9.1442 },
      now: NOW,
    })
    expect(emLisboa.scope).toBe('region')
    expect(emLisboa.cards.map((c) => c.slug)).toEqual(['ana-ribeiro'])

    /**
     * De Aveiro, ninguem esta dentro do raio — e ai manda a distancia, e mais nada.
     *
     * Aveiro fica a cerca de 58 km do Porto e a 225 km de Lisboa. A Rita vem primeiro
     * mesmo que o ranking ponderado preferisse a Ana: quem procurou e nao encontrou
     * ninguem ali quer saber quem esta mais perto, por essa ordem.
     */
    const deAveiro = await searchMarketplace(sql, {
      term: 'gel',
      when: 'qualquer',
      geo: { lat: 40.6405, lng: -8.6538 },
      now: NOW,
    })
    expect(deAveiro.scope).toBe('nearby')
    expect(deAveiro.cards.map((c) => c.slug)).toEqual(['rita-porto', 'ana-ribeiro'])
    expect(deAveiro.cards[0]!.distanceKm).toBeLessThan(deAveiro.cards[1]!.distanceKm!)
    expect(deAveiro.nearestKm).toBe(deAveiro.cards[0]!.distanceKm)
  })
})

describe('US-054 — disponivel agora (RN-051 a RN-055)', () => {
  it('RN-052 — sem vaga na janela, a ativacao e recusada com explicacao', async () => {
    // As 14:00 o horario ja acabou (09:00-13:00).
    await expect(activateAvailableNow(sql, fx.professionalId, 3, at(DAY, '14:00'))).rejects.toMatchObject({
      code: 'NO_FREE_SLOT',
    })
  })

  it('ativa quando ha vaga, e termina sozinha', async () => {
    const activation = await activateAvailableNow(sql, fx.professionalId, 3, at(DAY, '09:30'))
    expect(activation.endsAt.getTime()).toBe(at(DAY, '12:30'))

    const state = await loadAvailableNowState(sql, fx.professionalId, at(DAY, '10:00'))
    expect(state.active).toBe(true)

    // RN-054: expira sozinha.
    expect(await expireAvailableNowWindows(sql, at(DAY, '13:00'))).toBe(1)
    expect((await loadAvailableNowState(sql, fx.professionalId, at(DAY, '13:00'))).active).toBe(false)
  })

  it('nao se ativa duas vezes em simultaneo', async () => {
    await activateAvailableNow(sql, fx.professionalId, 3, at(DAY, '09:30'))
    await expect(
      activateAvailableNow(sql, fx.professionalId, 3, at(DAY, '10:00')),
    ).rejects.toMatchObject({ code: 'ALREADY_ACTIVE' })
  })

  it('RN-055 — o plano gratuito tem duas ativacoes por semana', async () => {
    await activateAvailableNow(sql, fx.professionalId, 2, at(DAY, '09:15'))
    await endAvailableNow(sql, fx.professionalId, 'manual', at(DAY, '09:30'))
    await activateAvailableNow(sql, fx.professionalId, 2, at(DAY, '09:45'))
    await endAvailableNow(sql, fx.professionalId, 'manual', at(DAY, '10:00'))

    await expect(
      activateAvailableNow(sql, fx.professionalId, 2, at(DAY, '10:15')),
    ).rejects.toMatchObject({ code: 'WEEKLY_LIMIT' })

    const state = await loadAvailableNowState(sql, fx.professionalId, at(DAY, '10:15'))
    expect(state.remainingThisWeek).toBe(0)
  })

  it('a janela tem de ter entre 1 e 6 horas', async () => {
    await expect(activateAvailableNow(sql, fx.professionalId, 0, NOW)).rejects.toMatchObject({
      code: 'WINDOW_INVALID',
    })
    await expect(activateAvailableNow(sql, fx.professionalId, 9, NOW)).rejects.toMatchObject({
      code: 'WINDOW_INVALID',
    })
  })
})

describe('US-072 — avaliacoes verificadas (RN-100 a RN-108)', () => {
  async function completedAppointment(): Promise<string> {
    const created = await book()
    await transition(sql, {
      appointmentId: created.id,
      to: 'completed',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'completed',
      now: created.endsAt.getTime(),
    })
    return created.id
  }

  const ratings = { quality: 5, service: 5, punctuality: 4, ambience: 5, result: 5 }

  it('RN-100 — so avalia quem tem marcacao concluida, e uma vez', async () => {
    const created = await book()

    // Ainda por concluir.
    expect(await checkEligibility(sql, created.id, fx.clientUserId, NOW)).toMatchObject({
      eligible: false,
      reason: 'nao_concluida',
    })

    await transition(sql, {
      appointmentId: created.id,
      to: 'completed',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'completed',
      now: created.endsAt.getTime(),
    })

    const after = created.endsAt.getTime() + 2 * 3_600_000
    expect((await checkEligibility(sql, created.id, fx.clientUserId, after)).eligible).toBe(true)

    await createReview(sql, {
      appointmentId: created.id,
      clientUserId: fx.clientUserId,
      ratings,
      now: after,
    })

    expect(await checkEligibility(sql, created.id, fx.clientUserId, after)).toMatchObject({
      eligible: false,
      reason: 'ja_avaliada',
    })
  })

  it('RN-101 — a janela abre 1 h depois e fecha aos 30 dias', async () => {
    const id = await completedAppointment()
    const [row] = await sql<{ ends_at: Date }[]>`SELECT ends_at FROM appointments WHERE id = ${id}`
    const endsAt = row!.ends_at.getTime()

    expect(await checkEligibility(sql, id, fx.clientUserId, endsAt + 30 * 60_000)).toMatchObject({
      reason: 'demasiado_cedo',
    })
    expect((await checkEligibility(sql, id, fx.clientUserId, endsAt + 2 * 3_600_000)).eligible).toBe(true)
    expect(
      await checkEligibility(sql, id, fx.clientUserId, endsAt + 31 * 24 * 3_600_000),
    ).toMatchObject({ reason: 'fora_de_prazo' })
  })

  it('RN-108 — um no-show nao da direito a avaliacao', async () => {
    const created = await book()
    await transition(sql, {
      appointmentId: created.id,
      to: 'no_show',
      actor: { type: 'professional', userId: fx.userId },
      eventType: 'no_show',
      now: created.startsAt.getTime() + 20 * 60_000,
    })

    expect(await checkEligibility(sql, created.id, fx.clientUserId, NOW)).toMatchObject({
      reason: 'no_show',
    })
  })

  it('ninguem avalia a marcacao de outra pessoa', async () => {
    const id = await completedAppointment()
    const [outro] = await sql<{ id: string }[]>`
      INSERT INTO users (email, name) VALUES ('intruso@exemplo.pt', 'Intruso') RETURNING id
    `
    expect(await checkEligibility(sql, id, outro!.id, NOW)).toMatchObject({ reason: 'nao_e_sua' })
  })

  it('RN-102 — a nota exibida e a media das medias', () => {
    expect(overallOf({ quality: 5, service: 5, punctuality: 5, result: 5 })).toBe(5)
    expect(overallOf({ quality: 5, service: 4, punctuality: 3, ambience: 4, result: 4 })).toBe(4)
  })

  it('RN-105 — a nota agregada so aparece a partir de tres avaliacoes', async () => {
    const [row] = await sql<{ rating_avg: string | null; rating_count: number }[]>`
      SELECT rating_avg, rating_count FROM professionals WHERE id = ${fx.professionalId}
    `
    expect(row!.rating_count).toBe(0)

    // Uma avaliacao so com notas publica-se logo e conta.
    const id = await completedAppointment()
    const [appointment] = await sql<{ ends_at: Date }[]>`SELECT ends_at FROM appointments WHERE id = ${id}`
    await createReview(sql, {
      appointmentId: id,
      clientUserId: fx.clientUserId,
      ratings,
      now: appointment!.ends_at.getTime() + 2 * 3_600_000,
    })

    const [after] = await sql<{ rating_count: number; rating_avg: string }[]>`
      SELECT rating_count, rating_avg FROM professionals WHERE id = ${fx.professionalId}
    `
    expect(after!.rating_count).toBe(1)
    // O perfil publico e que decide nao a exibir abaixo de tres — o valor existe.
    expect(Number(after!.rating_avg)).toBeGreaterThan(4)
  })

  it('RN-103 — um comentario entra em moderacao antes de ser publico', async () => {
    const id = await completedAppointment()
    const [appointment] = await sql<{ ends_at: Date }[]>`SELECT ends_at FROM appointments WHERE id = ${id}`

    await createReview(sql, {
      appointmentId: id,
      clientUserId: fx.clientUserId,
      ratings,
      comment: 'Excelente trabalho.',
      now: appointment!.ends_at.getTime() + 2 * 3_600_000,
    })

    const [row] = await sql<{ status: string }[]>`SELECT status::text AS status FROM reviews`
    expect(row!.status).toBe('pending_moderation')
    // E enquanto estiver em moderacao nao aparece no perfil nem conta para a media.
    expect(await listPublicReviews(sql, fx.professionalId)).toEqual([])
  })

  it('RN-104 — uma resposta publica por avaliacao', async () => {
    const id = await completedAppointment()
    const [appointment] = await sql<{ ends_at: Date }[]>`SELECT ends_at FROM appointments WHERE id = ${id}`

    const created = await createReview(sql, {
      appointmentId: id,
      clientUserId: fx.clientUserId,
      ratings,
      now: appointment!.ends_at.getTime() + 2 * 3_600_000,
    })

    await replyToReview(sql, created.id, fx.professionalId, 'Obrigada!')

    // O profissional responde uma vez. Nao pode eliminar nem responder outra vez.
    await expect(
      replyToReview(sql, created.id, fx.professionalId, 'Outra vez'),
    ).rejects.toMatchObject({ code: 'ALREADY_REPLIED' })
  })

  it('a reparticao por criterio alimenta o perfil publico', async () => {
    const id = await completedAppointment()
    const [appointment] = await sql<{ ends_at: Date }[]>`SELECT ends_at FROM appointments WHERE id = ${id}`
    await createReview(sql, {
      appointmentId: id,
      clientUserId: fx.clientUserId,
      ratings: { quality: 5, service: 4, punctuality: 3, ambience: 5, result: 4 },
      now: appointment!.ends_at.getTime() + 2 * 3_600_000,
    })

    const breakdown = await ratingBreakdown(sql, fx.professionalId)
    expect(breakdown.quality).toBe(5)
    expect(breakdown.punctuality).toBe(3)
  })

  it('recusa pontuacoes fora do intervalo', async () => {
    const id = await completedAppointment()
    const [appointment] = await sql<{ ends_at: Date }[]>`SELECT ends_at FROM appointments WHERE id = ${id}`

    await expect(
      createReview(sql, {
        appointmentId: id,
        clientUserId: fx.clientUserId,
        ratings: { quality: 6, service: 5, punctuality: 5, result: 5 },
        now: appointment!.ends_at.getTime() + 2 * 3_600_000,
      }),
    ).rejects.toMatchObject({ code: 'RATING_INVALID' })
  })
})
