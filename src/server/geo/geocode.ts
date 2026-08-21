/**
 * Geocodificacao de moradas (S4).
 *
 * Usada ao GRAVAR uma morada, nunca no calculo de disponibilidade — o doc 12 §12.6 e
 * explicito em que servicos externos nao entram no caminho critico. A cache persistente
 * existe pela mesma razao: a mesma morada nao muda de coordenadas, e o fornecedor tem
 * limites de utilizacao que nao se gastam a repetir perguntas.
 *
 * O fornecedor e o Nominatim do OpenStreetMap, cuja politica exige identificacao no
 * User-Agent e no maximo um pedido por segundo. Trocar de fornecedor e trocar esta
 * funcao — o resto do sistema so ve `geocodeAddress`.
 */
import type { Db } from '@/db/client'

const PROVIDER = 'nominatim'
const ENDPOINT = 'https://nominatim.openstreetmap.org/search'
const CONTACT = process.env.GEOCODER_CONTACT ?? 'ola@prihora.pt'
const USER_AGENT = `Prihora/1.0 (${CONTACT})`
const TIMEOUT_MS = 5_000

export interface GeocodeResult {
  lat: number
  lng: number
  city: string | null
  municipality: string | null
  postalCode: string | null
  /** Verdadeiro quando veio da cache: util para nao exceder o limite do fornecedor. */
  cached: boolean
}

export interface AddressInput {
  addressLine1: string
  postalCode?: string | null
  city?: string | null
  country?: string
}

function normalize(address: AddressInput): string {
  return [address.addressLine1, address.postalCode, address.city, address.country ?? 'Portugal']
    .filter(Boolean)
    .join(', ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Devolve as coordenadas de uma morada, ou `null` se o fornecedor nao a reconhecer.
 *
 * Nunca lanca por falha de rede: uma morada por geocodificar e um perfil sem busca por
 * proximidade, o que e mau — mas rebentar ao gravar a morada seria pior.
 */
export async function geocodeAddress(
  sql: Db,
  address: AddressInput,
): Promise<GeocodeResult | null> {
  const query = normalize(address)
  if (query.length < 5) return null

  const [cached] = await sql<
    { lat: number | null; lng: number | null; city: string | null; municipality: string | null; postal_code: string | null }[]
  >`
    SELECT lat, lng, city, municipality, postal_code FROM geocode_cache WHERE query = ${query}
  `

  if (cached) {
    // Uma resposta negativa tambem se guarda: repetir a pergunta daria a mesma resposta
    // e gastaria o limite do fornecedor na mesma.
    if (cached.lat === null || cached.lng === null) return null
    return {
      lat: cached.lat,
      lng: cached.lng,
      city: cached.city,
      municipality: cached.municipality,
      postalCode: cached.postal_code,
      cached: true,
    }
  }

  const found = await callProvider(query)

  await sql`
    INSERT INTO geocode_cache (query, lat, lng, city, municipality, postal_code, provider)
    VALUES (${query}, ${found?.lat ?? null}, ${found?.lng ?? null}, ${found?.city ?? null},
            ${found?.municipality ?? null}, ${found?.postalCode ?? null}, ${PROVIDER})
    ON CONFLICT (query) DO NOTHING
  `

  return found ? { ...found, cached: false } : null
}

const REVERSE_ENDPOINT = 'https://nominatim.openstreetmap.org/reverse'

/**
 * Duas casas decimais — cerca de 1 km — na CHAVE da cache.
 *
 * A chave e guardada de forma persistente, por isso e ela que define que rasto fica. Um
 * quilometro chega para saber a localidade e nao regista onde alguem esteve; guardar o
 * ponto exacto daria a mesma resposta e deixaria muito mais atras.
 */
function areaKey(lat: number, lng: number): string {
  return `reverso:${(Math.round(lat * 100) / 100).toFixed(2)},${(Math.round(lng * 100) / 100).toFixed(2)}`
}

/**
 * Que localidade e esta (S4, sentido inverso).
 *
 * Existe para preencher o campo "onde" quando alguem toca em "Perto de mim": a pessoa
 * tem de ver o nome do sitio onde esta, e poder corrigi-lo.
 *
 * Repare-se que NAO e o mesmo que a resolucao de zona da busca. Essa pergunta e "ha
 * oferta ao alcance desta pessoa?" e responde-se com os nossos proprios dados, sem sair
 * a rede; esta e "como se chama este sitio?", e so o mapa sabe. Confundi-las poria
 * "Lisboa" no campo de quem esta em Odivelas.
 */
export async function reverseGeocode(
  sql: Db,
  point: { lat: number; lng: number },
): Promise<{ locality: string } | null> {
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null
  const key = areaKey(point.lat, point.lng)

  const [cached] = await sql<{ city: string | null; municipality: string | null }[]>`
    SELECT city, municipality FROM geocode_cache WHERE query = ${key}
  `
  if (cached) {
    const locality = cached.city ?? cached.municipality
    return locality ? { locality } : null
  }

  const found = await callReverseProvider(point)

  // A resposta negativa tambem se guarda: repetir daria o mesmo e gastaria o limite.
  await sql`
    INSERT INTO geocode_cache (query, lat, lng, city, municipality, postal_code, provider)
    VALUES (${key}, null, null, ${found?.city ?? null}, ${found?.municipality ?? null}, null, ${PROVIDER})
    ON CONFLICT (query) DO NOTHING
  `

  const locality = found?.city ?? found?.municipality ?? null
  return locality ? { locality } : null
}

async function callReverseProvider(
  point: { lat: number; lng: number },
): Promise<{ city: string | null; municipality: string | null } | null> {
  const url = new URL(REVERSE_ENDPOINT)
  url.searchParams.set('lat', String(point.lat))
  url.searchParams.set('lon', String(point.lng))
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('addressdetails', '1')
  // Nivel de cidade/concelho: nao queremos a rua, e pedir menos detalhe e tambem pedir
  // menos dados sobre onde a pessoa esta.
  url.searchParams.set('zoom', '10')

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'pt-PT' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return null

    const body = (await response.json()) as {
      address?: { city?: string; town?: string; village?: string; municipality?: string }
    }
    const address = body.address
    if (!address) return null

    return {
      city: address.city ?? address.town ?? address.village ?? null,
      municipality: address.municipality ?? address.city ?? null,
    }
  } catch {
    // Sem rede ou sem resposta: fica-se sem o nome. As coordenadas continuam a servir
    // para ordenar por distancia, que e o que interessa a busca.
    return null
  }
}

interface ProviderResult {
  lat: number
  lng: number
  city: string | null
  municipality: string | null
  postalCode: string | null
}

async function callProvider(query: string): Promise<ProviderResult | null> {
  const url = new URL(ENDPOINT)
  url.searchParams.set('q', query)
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('addressdetails', '1')
  url.searchParams.set('limit', '1')
  url.searchParams.set('countrycodes', 'pt')

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'pt-PT' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return null

    const body = (await response.json()) as {
      lat: string
      lon: string
      address?: { city?: string; town?: string; village?: string; municipality?: string; postcode?: string }
    }[]

    const first = body[0]
    if (!first) return null

    const lat = Number(first.lat)
    const lng = Number(first.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

    return {
      lat,
      lng,
      city: first.address?.city ?? first.address?.town ?? first.address?.village ?? null,
      municipality: first.address?.municipality ?? first.address?.city ?? null,
      postalCode: first.address?.postcode ?? null,
    }
  } catch {
    // Rede em baixo, tempo esgotado, resposta ilegivel: nao ha coordenadas, e pronto.
    return null
  }
}
