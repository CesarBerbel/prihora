/**
 * Busca do marketplace (E-09, doc 12 §12.9).
 *
 * As quatro etapas, por esta ordem e por esta razao:
 *
 *   1. filtro relacional indexado          — 500 → 50-300 candidatos, milissegundos
 *   2. filtro pelo indice de dias          — 50-300 → 20-80
 *   3. ranking barato sobre os restantes   — ordena e corta nos 50
 *   4. calculo real de slots so para os que vao ser exibidos
 *
 * Os horarios que aparecem no cartao vem SEMPRE da etapa 4, nunca do indice. E por isso
 * que mostrar um horario que nao existe e impossivel por construcao.
 */
import type { Db } from '@/db/client'
import { getSlots } from '@/core/availability/engine'
import { distanceKm } from '@/core/geo'
import type { GeoPoint, ServiceMode, Slot } from '@/core/availability/types'
import {
  applyAvailabilityFilter,
  rankProfessionals,
  type RankingCandidate,
  type RankingWeights,
} from '@/core/marketplace/ranking'
import { addCivilDays, civilDateOf, type CivilDate } from '@/core/time/zone'
import { loadAvailabilitySnapshot } from '@/server/availability/repository'
import { marketplaceCoverage } from '@/server/admin/queries'
import { geocodeAddress } from '@/server/geo/geocode'

/** Etapa 3: quantos candidatos chegam ao calculo real. */
const RESULTS_LIMIT = 50
/** Quantos horarios cada cartao mostra (doc 06, C-02). */
const SLOTS_PER_CARD = 3

export interface SearchQuery {
  /** Texto livre: nome, servico ou sinonimo de categoria. */
  term?: string
  /**
   * Categorias escolhidas, em OU: "unhas ou pestanas", nao "unhas e pestanas".
   *
   * Quem procura esta a dizer o que quer fazer, e nao a exigir que a mesma pessoa faca
   * tudo. Interseccao devolveria quase sempre vazio — o oposto do que a escolha
   * multipla sugere a quem toca em dois cartoes.
   */
  categorySlugs?: readonly string[]
  /** `agora` e `hoje` ativam o boost de RN-053 e o filtro temporal. */
  when?: 'agora' | 'hoje' | 'amanha' | 'semana' | 'qualquer'
  municipality?: string
  geo?: GeoPoint | null
  maxDistanceKm?: number
  mode?: ServiceMode
  now?: number
}

export interface SearchResultCard {
  professionalId: string
  slug: string
  displayName: string
  headline: string | null
  avatarUrl: string | null
  city: string | null
  distanceKm: number | null
  ratingAvg: number | null
  ratingCount: number
  completedAppointments: number
  /** Servico mais barato que responde a busca, para o "desde X". */
  fromPriceCents: number | null
  cheapestServiceId: string | null
  availableNow: boolean
  /** Vem sempre do calculo real, nunca do indice. */
  slots: Slot[]
  /** Preenchido quando nao ha vaga no periodo pedido (RN-122). */
  nextFreeAt: Date | null
  score: number
}

/**
 * De onde vieram os resultados.
 *
 *   `region`   — ha profissionais no sitio que foi pedido.
 *   `nearby`   — nao ha nenhum ali, e estes sao os mais proximos, por ordem de distancia.
 *   `anywhere` — ninguem disse onde: nao ha regiao a comparar.
 */
export type SearchScope = 'region' | 'nearby' | 'anywhere'

export interface SearchOutcome {
  cards: SearchResultCard[]
  /** Interruptor geral. Desligado, a busca nao existe. */
  marketplaceOpen: boolean
  scope: SearchScope
  /** O sitio pedido, tal como foi escrito ou lido das coordenadas. Para o texto do ecra. */
  requestedPlace: string | null
  /** Distancia ao mais proximo, quando os resultados vem de fora da regiao. */
  nearestKm: number | null
  candidatesConsidered: number
  /** Registado para B7 quando nao ha ninguem na regiao pedida (doc 06 §6.8). */
  recordedNoResults: boolean
}

function rangeFor(when: SearchQuery['when'], timezone: string, now: number): { from: CivilDate; to: CivilDate; filtered: boolean } {
  const today = civilDateOf(now, timezone)
  switch (when) {
    case 'agora':
    case 'hoje':
      return { from: today, to: today, filtered: true }
    case 'amanha':
      return { from: addCivilDays(today, 1), to: addCivilDays(today, 1), filtered: true }
    case 'semana':
      return { from: today, to: addCivilDays(today, 6), filtered: true }
    default:
      return { from: today, to: addCivilDays(today, 13), filtered: false }
  }
}

export async function searchMarketplace(sql: Db, query: SearchQuery): Promise<SearchOutcome> {
  const now = query.now ?? Date.now()
  const immediate = query.when === 'agora' || query.when === 'hoje'

  // O interruptor geral continua a existir: desligado, nao ha busca nenhuma.
  const coverage = await marketplaceCoverage(sql)
  if (!coverage.open) {
    return {
      cards: [],
      marketplaceOpen: false,
      scope: 'anywhere',
      requestedPlace: null,
      nearestKm: null,
      candidatesConsidered: 0,
      recordedNoResults: false,
    }
  }

  /**
   * A busca deixou de recusar por zona.
   *
   * Ate aqui, procurar em Braga devolvia "a busca ainda nao abriu nesta zona" e mais
   * nada — um beco. Passa a haver sempre resposta: se houver alguem no sitio pedido,
   * sao esses; se nao houver, sao os mais proximos, POR ORDEM DE DISTANCIA e com o ecra
   * a dizer, sem rodeios, que ali nao ha ninguem.
   *
   * Isto afasta-se do portao de densidade do doc 08, e a razao de ser possivel esta na
   * segunda metade: o risco que o doc 08 quer evitar (R-01) e a pessoa concluir que a
   * plataforma esta vazia, e isso vem de MOSTRAR POUCO A FINGIR QUE E TUDO. Dizer "nao
   * ha ninguem em Braga; o mais proximo esta a 300 km" nao finge nada — e informacao
   * util, e a pessoa decide.
   *
   * O sinal de procura passa a ser registado tambem quando ha resposta por proximidade,
   * que e precisamente onde falta oferta. O portao protegia esse conhecimento; agora
   * ele e recolhido de forma mais completa do que era.
   */
  const requestedPlace = query.municipality?.trim() || null

  // Ponto de referencia para ordenar por distancia. As coordenadas de quem procura
  // valem sempre mais do que o nome escrito.
  const origin = query.geo ?? (requestedPlace ? await placeToPoint(sql, requestedPlace) : null)

  const weights = await loadActiveWeights(sql)
  const categorySlugs = [...new Set(query.categorySlugs ?? [])].filter(Boolean)
  const term = (query.term ?? '').trim()
  const like = `%${term}%`

  // ── Etapa 1 · filtro relacional indexado ──────────────────────────────────
  const candidates = await sql<
    {
      id: string
      slug: string
      display_name: string
      headline: string | null
      avatar_url: string | null
      city: string | null
      municipality: string | null
      lat: number | null
      lng: number | null
      rating_avg: string | null
      rating_count: number
      reliability_score: string | null
      median_response_minutes: number | null
      completeness_score: number
      manual_boost: string
      published_at: Date | null
      timezone: string
      dormant: boolean
      available_now: boolean
      returning_clients: number
      completed_appointments: number
      from_price_cents: number | null
      cheapest_service_id: string | null
      match_score: number
    }[]
  >`
    SELECT p.id, p.slug, p.display_name, p.headline, u.avatar_url,
           l.city, l.municipality,
           ST_Y(l.geo::geometry) AS lat, ST_X(l.geo::geometry) AS lng,
           p.rating_avg, p.rating_count, p.reliability_score, p.median_response_minutes,
           p.completeness_score, p.manual_boost, p.published_at, p.timezone,
           (p.status = 'dormant') AS dormant,
           EXISTS (
             SELECT 1 FROM availability_windows w
              WHERE w.professional_id = p.id AND w.starts_at <= now() AND w.ends_at > now()
                AND w.ended_reason IS NULL
           ) AS available_now,
           (
             SELECT count(*)::int FROM (
               SELECT a.client_record_id FROM appointments a
                WHERE a.professional_id = p.id AND a.status = 'completed'
                GROUP BY a.client_record_id HAVING count(*) > 1
             ) recorrentes
           ) AS returning_clients,
           (SELECT count(*)::int FROM appointments a
             WHERE a.professional_id = p.id AND a.status = 'completed') AS completed_appointments,
           cheapest.price_cents AS from_price_cents,
           cheapest.service_id AS cheapest_service_id,
           -- Compatibilidade com a busca: nome exato pesa mais do que sinonimo de
           -- categoria, que pesa mais do que "aparece em alguma coisa".
           CASE
             WHEN ${term === ''} THEN 0.6
             WHEN p.display_name ILIKE ${like} THEN 1.0
             WHEN EXISTS (
               SELECT 1 FROM services s2
                 JOIN professional_services ps2 ON ps2.service_id = s2.id
                WHERE ps2.professional_id = p.id AND ps2.active AND s2.active
                  AND s2.name ILIKE ${like}
             ) THEN 0.9
             WHEN EXISTS (
               SELECT 1 FROM categories c2
                WHERE c2.id = ANY (p.category_ids)
                  AND (c2.name ILIKE ${like} OR ${term} = ANY (c2.synonyms))
             ) THEN 0.75
             WHEN EXISTS (SELECT 1 FROM unnest(p.specialties) sp WHERE sp ILIKE ${like}) THEN 0.6
             ELSE 0
           END AS match_score
      FROM professionals p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN locations l ON l.id = p.primary_location_id
      LEFT JOIN LATERAL (
        SELECT s.id AS service_id, COALESCE(ps.price_cents_override, s.price_cents) AS price_cents
          FROM services s JOIN professional_services ps ON ps.service_id = s.id
         WHERE ps.professional_id = p.id AND ps.active AND s.active AND s.price_cents IS NOT NULL
           AND (${categorySlugs.length === 0} OR s.category_id IN (
                 SELECT id FROM categories WHERE slug = ANY (${categorySlugs})))
         ORDER BY COALESCE(ps.price_cents_override, s.price_cents)
         LIMIT 1
      ) cheapest ON true
     WHERE p.status IN ('active', 'dormant')
       -- RN-061: so entram no marketplace perfis com score >= 70 e visibilidade listada.
       AND p.visibility = 'listed'
       AND p.completeness_score >= 70
       AND EXISTS (
         SELECT 1 FROM professional_services ps JOIN services s ON s.id = ps.service_id
          WHERE ps.professional_id = p.id AND ps.active AND s.active
       )
       AND (${categorySlugs.length === 0} OR EXISTS (
             SELECT 1 FROM categories c WHERE c.slug = ANY (${categorySlugs})
               AND c.id = ANY (p.category_ids)))
       -- Sem filtro por localidade: a divisao entre "na regiao" e "o mais proximo" e
       -- feita depois, sobre os mesmos candidatos. Filtrar aqui tornaria impossivel
       -- responder a quem procura onde ainda nao ha ninguem.
     LIMIT 300
  `

  const everyMatch = candidates.filter((c) => c.match_score > 0)
  if (everyMatch.length === 0) {
    await recordNoResults(sql, query)
    return {
      cards: [],
      marketplaceOpen: true,
      scope: requestedPlace ? 'nearby' : 'anywhere',
      requestedPlace,
      nearestKm: null,
      candidatesConsidered: 0,
      recordedNoResults: true,
    }
  }

  /**
   * Esta pessoa esta no sitio pedido?
   *
   * Com nome escrito, compara-se o nome — e o que a pessoa pediu, e "Braga" tem de
   * querer dizer Braga. Com coordenadas, compara-se a distancia, porque nao ha nome
   * nenhum a comparar e quem esta a 20 km nao esta "fora da regiao" em sentido util.
   */
  function inRequestedRegion(row: (typeof everyMatch)[number]): boolean {
    if (requestedPlace) {
      const wanted = requestedPlace.toLocaleLowerCase('pt-PT')
      return (
        row.municipality?.toLocaleLowerCase('pt-PT') === wanted ||
        row.city?.toLocaleLowerCase('pt-PT') === wanted
      )
    }
    if (query.geo && row.lat !== null && row.lng !== null) {
      return distanceKm(query.geo, { lat: Number(row.lat), lng: Number(row.lng) }) <= REGION_RADIUS_KM
    }
    // Ninguem disse onde: nao ha regiao de que se possa estar fora.
    return true
  }

  const located = requestedPlace !== null || query.geo != null
  const inRegion = located ? everyMatch.filter(inRequestedRegion) : everyMatch

  // A regra que o utilizador ve: o sitio pedido primeiro; se estiver vazio, os mais
  // proximos, e o ecra diz que ali nao ha ninguem.
  const scope: SearchScope = !located ? 'anywhere' : inRegion.length > 0 ? 'region' : 'nearby'
  const matching = scope === 'nearby' ? everyMatch : inRegion

  // Uma busca que caiu para fora da regiao E uma busca sem resultados no sitio pedido,
  // e e exactamente o sinal que o doc 08 quer para saber onde adquirir oferta.
  const fellBack = scope === 'nearby'
  if (fellBack) await recordNoResults(sql, query)

  const timezone = matching[0]!.timezone
  const range = rangeFor(query.when, timezone, now)

  // ── Etapa 2 · filtro pelo indice de dias ──────────────────────────────────
  const indexRows = await sql<
    { professional_id: string; first_free_at: Date | null; max_free_block_min: number }[]
  >`
    SELECT professional_id, min(first_free_at) AS first_free_at,
           max(max_free_block_min) AS max_free_block_min
      FROM availability_day_index
     WHERE professional_id = ANY (${matching.map((c) => c.id)}::uuid[])
       AND date BETWEEN ${range.from}::date AND ${range.to}::date
       AND has_free_slot
     GROUP BY professional_id
  `

  const indexed = new Map(indexRows.map((row) => [row.professional_id, row]))

  const ranked = rankProfessionals(
    applyAvailabilityFilter(
      matching.map((row): RankingCandidate => {
        const entry = indexed.get(row.id)
        const geo =
          row.lat !== null && row.lng !== null ? { lat: Number(row.lat), lng: Number(row.lng) } : null

        return {
          professionalId: row.id,
          matchScore: Number(row.match_score),
          distanceKm: origin && geo ? distanceKm(origin, geo) : null,
          hoursToFirstSlot: entry?.first_free_at
            ? Math.max(0, (entry.first_free_at.getTime() - now) / 3_600_000)
            : null,
          ratingAvg: row.rating_avg === null ? null : Number(row.rating_avg),
          ratingCount: row.rating_count,
          reliabilityScore: row.reliability_score === null ? null : Number(row.reliability_score),
          medianResponseMinutes: row.median_response_minutes,
          completenessScore: row.completeness_score,
          returningClients: row.returning_clients,
          dormant: row.dormant,
          availableNow: row.available_now,
          publishedAt: row.published_at,
          manualBoost: Number(row.manual_boost),
        }
      }),
      range.filtered,
    ),
    { weights, now, immediateSearch: immediate },
  )

  // ── Etapa 3 · corte ──────────────────────────────────────────────────────
  /**
   * Fora da regiao, manda a distancia e mais nada.
   *
   * Quem procurou em Braga e nao encontrou ninguem quer saber quem esta mais perto, por
   * essa ordem. Um ranking ponderado poria a frente alguem com melhor nota a 300 km em
   * vez de quem esta a 40 — que e o oposto do que a pergunta pede.
   */
  const distanceOf = (professionalId: string): number => {
    const row = matching.find((c) => c.id === professionalId)
    if (!origin || !row || row.lat === null || row.lng === null) return Infinity
    return distanceKm(origin, { lat: Number(row.lat), lng: Number(row.lng) })
  }

  const ordered =
    scope === 'nearby' && origin
      ? [...ranked].sort((a, b) => distanceOf(a.professionalId) - distanceOf(b.professionalId))
      : ranked

  const shortlist = ordered.slice(0, RESULTS_LIMIT)

  // Fora do raio pedido nao vale a pena calcular seja o que for.
  const withinRadius = shortlist.filter((entry) => {
    if (!query.maxDistanceKm || !query.geo) return true
    const row = matching.find((c) => c.id === entry.professionalId)!
    if (row.lat === null || row.lng === null) return false
    return distanceKm(query.geo, { lat: Number(row.lat), lng: Number(row.lng) }) <= query.maxDistanceKm
  })

  // ── Etapa 4 · calculo real, so para os que vao ser exibidos ───────────────
  const cards: SearchResultCard[] = []

  for (const entry of withinRadius) {
    const row = matching.find((c) => c.id === entry.professionalId)!
    if (!row.cheapest_service_id) continue

    let slots: Slot[] = []
    try {
      const snapshot = await loadAvailabilitySnapshot(
        sql,
        row.id,
        row.cheapest_service_id,
        range.from,
        range.to,
      )
      const result = getSlots(snapshot, range, query.mode ?? 'at_venue', {
        now,
        clientGeo: query.geo ?? null,
      })
      slots = result.days.flatMap((day) => day.slots).slice(0, SLOTS_PER_CARD)
    } catch {
      // O calculo pode recusar (servico desativado entretanto, modalidade nao aceite):
      // o cartao e simplesmente omitido, que e o comportamento previsto no doc 12 §12.9.
      continue
    }

    // Com filtro temporal, um profissional sem slots reais nao entra — mesmo que o
    // indice dissesse que tinha. E o unico efeito possivel de um indice desatualizado.
    if (range.filtered && slots.length === 0) continue

    const geo =
      row.lat !== null && row.lng !== null ? { lat: Number(row.lat), lng: Number(row.lng) } : null

    cards.push({
      professionalId: row.id,
      slug: row.slug,
      displayName: row.display_name,
      headline: row.headline,
      avatarUrl: row.avatar_url,
      city: row.city,
      distanceKm: origin && geo ? Math.round(distanceKm(origin, geo) * 10) / 10 : null,
      // RN-105: abaixo de tres avaliacoes nao se exibe nota.
      ratingAvg: row.rating_count >= 3 && row.rating_avg !== null ? Number(row.rating_avg) : null,
      ratingCount: row.rating_count,
      completedAppointments: row.completed_appointments,
      fromPriceCents: row.from_price_cents,
      cheapestServiceId: row.cheapest_service_id,
      availableNow: row.available_now,
      slots,
      // RN-122: sem vaga no periodo, indica-se o proximo horario livre.
      nextFreeAt: indexed.get(row.id)?.first_free_at ?? null,
      score: entry.score,
    })
  }

  if (cards.length === 0) await recordNoResults(sql, query)

  return {
    cards,
    marketplaceOpen: true,
    candidatesConsidered: matching.length,
    scope,
    requestedPlace,
    // A distancia ao mais proximo so faz sentido quando os resultados vem de fora.
    nearestKm:
      scope === 'nearby'
        ? (cards.reduce<number | null>(
            (min, card) =>
              card.distanceKm === null ? min : min === null ? card.distanceKm : Math.min(min, card.distanceKm),
            null,
          ))
        : null,
    recordedNoResults: fellBack || cards.length === 0,
  }
}

/**
 * Ate onde vai "a minha regiao", para quem procura por coordenadas.
 *
 * Sem nome de sitio nao ha comparacao textual possivel, e alguem a 20 km do estudio nao
 * esta "fora da regiao" em nenhum sentido util.
 */
const REGION_RADIUS_KM = 25

/**
 * O ponto de um sitio escrito a mao, para poder ordenar por distancia.
 *
 * Usa a mesma cache persistente das moradas: um nome de localidade nao muda de
 * coordenadas, por isso o custo e pago uma vez por localidade e nunca mais.
 */
async function placeToPoint(sql: Db, place: string): Promise<GeoPoint | null> {
  const found = await geocodeAddress(sql, { addressLine1: place, city: place })
  return found ? { lat: found.lat, lng: found.lng } : null
}

/** Doc 06 §6.8: cada busca sem resultados alimenta B7 e orienta a aquisicao. */
async function recordNoResults(sql: Db, query: SearchQuery): Promise<void> {
  // `demand_signals` guarda uma categoria por sinal. Com varias escolhidas, regista-se
  // a primeira: o sinal serve para saber ONDE falta oferta, e um registo por busca com
  // a categoria principal responde a isso sem inflacionar a contagem.
  const [firstCategory] = query.categorySlugs ?? []

  // O sinal e conservado 2 anos e serve para saber em que AREA falta oferta. Duas casas
  // decimais — cerca de 1 km — respondem a essa pergunta na integra. Guardar o ponto que
  // chegou da busca daria a mesma informacao de produto e deixaria, durante dois anos,
  // um registo de onde alguem esteve.
  const area = query.geo
    ? { lat: Math.round(query.geo.lat * 100) / 100, lng: Math.round(query.geo.lng * 100) / 100 }
    : null

  await sql`
    INSERT INTO demand_signals (kind, category_id, query, municipality, geo)
    VALUES ('search_no_results',
            (SELECT id FROM categories WHERE slug = ${firstCategory ?? ''}),
            ${query.term ?? null}, ${query.municipality ?? null},
            ${area ? sql`ST_SetSRID(ST_MakePoint(${area.lng}, ${area.lat}), 4326)::geography` : null})
  `
}

async function loadActiveWeights(sql: Db): Promise<RankingWeights> {
  const [row] = await sql<{ weights: RankingWeights }[]>`
    SELECT weights FROM ranking_weights WHERE active LIMIT 1
  `
  if (!row) throw new Error('Sem versao de pesos ativa: o ranking nao pode adivinhar.')
  return row.weights
}

/**
 * As categorias que tem mesmo alguem a exerce-las.
 *
 * A busca listava as nove do catalogo, incluindo aquelas onde nao ha um unico
 * profissional. Cada uma dessas so podia levar a um ecra sem resultados — um botao que
 * existe para nao dar nada e pior do que nao existir.
 *
 * Os criterios sao os MESMOS da etapa 1 da busca. Se fossem mais largos, uma categoria
 * apareceria e devolveria vazio; se fossem mais estreitos, alguem listavel ficaria
 * escondido atras de uma categoria que a busca nao mostra.
 */
export async function listCategoriesWithSupply(
  sql: Db,
): Promise<{ slug: string; name: string }[]> {
  return sql<{ slug: string; name: string }[]>`
    SELECT c.slug, c.name
      FROM categories c
     WHERE c.active AND c.parent_id IS NULL
       AND EXISTS (
         SELECT 1 FROM professionals p
          WHERE c.id = ANY (p.category_ids)
            AND p.status IN ('active', 'dormant')
            AND p.visibility = 'listed'
            AND p.completeness_score >= 70
            AND EXISTS (
              SELECT 1 FROM professional_services ps JOIN services s ON s.id = ps.service_id
               WHERE ps.professional_id = p.id AND ps.active AND s.active
            )
       )
     ORDER BY c.sort_order, c.name
  `
}
