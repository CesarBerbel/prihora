/**
 * Contexto partilhado pelos ecras de reserva do cliente (doc 06, C-04 a C-08).
 *
 * Resolve o profissional pelo slug e o servico pelo identificador, e devolve os
 * parametros efetivos ja calculados pelo motor — para que o preco e a duracao que o
 * cliente ve venham exatamente da mesma fonte que a reserva vai revalidar.
 */
import type { Db } from '@/db/client'
import { resolveEffectiveParams } from '@/core/availability/params'
import type { EffectiveParams, ServiceMode } from '@/core/availability/types'
import { loadAvailabilitySnapshot } from '@/server/availability/repository'
import { resolvePublicProfile, type PublicProfile, type PublicService } from '@/server/profile/queries'

export interface BookingContext {
  profile: PublicProfile
  service: PublicService
  /** Modalidade em que a reserva vai ser feita. */
  mode: ServiceMode
  params: EffectiveParams
  locationId: string | null
  locationLine: string | null
}

/**
 * Modalidade a usar quando o cliente nao escolhe.
 *
 * No estudio primeiro, porque e a que nao depende de morada nenhuma.
 */
export function defaultModeOf(service: PublicService): ServiceMode {
  if (service.modes.includes('at_venue')) return 'at_venue'
  if (service.modes.includes('at_professional_home')) return 'at_professional_home'
  return 'at_client_home'
}

/**
 * O atendimento ao domicilio exige morada do cliente, validada e geocodificada antes de
 * confirmar (RN-141). Ja e possivel: o passo extra e pedir a morada, nao recusar a
 * modalidade.
 */
export function requiresClientAddress(mode: ServiceMode): boolean {
  return mode === 'at_client_home'
}

export async function loadBookingContext(
  sql: Db,
  slug: string,
  serviceId: string,
): Promise<BookingContext | { redirectTo: string } | null> {
  const resolved = await resolvePublicProfile(sql, slug.toLowerCase())
  if (!resolved) return null
  if ('redirectTo' in resolved) return resolved

  const profile = resolved.profile
  const service = profile.services.find((s) => s.id === serviceId)
  if (!service) return null

  // Os parametros efetivos vem do motor, com os mesmos overrides que a reserva usara.
  const snapshot = await loadAvailabilitySnapshot(sql, profile.id, service.id, '2000-01-01', '2000-01-01')
  const params = resolveEffectiveParams(snapshot)

  const locationLine = profile.location
    ? [profile.location.label, profile.location.addressLine1, `${profile.location.postalCode} ${profile.location.city}`]
        .filter(Boolean)
        .join(', ')
    : null

  const [locationRow] = await sql<{ primary_location_id: string | null }[]>`
    SELECT primary_location_id FROM professionals WHERE id = ${profile.id}
  `

  return {
    profile,
    service,
    mode: defaultModeOf(service),
    params,
    locationId: locationRow?.primary_location_id ?? null,
    locationLine,
  }
}

/**
 * Total a pagar, com a taxa de deslocacao em separado.
 *
 * O doc 06 e explicito: o preco total tem de estar visivel ANTES do botao de confirmar,
 * e a taxa exibida em separado (RN-031).
 */
export function totalsFor(
  params: EffectiveParams,
  mode: ServiceMode,
): { priceCents: number; travelFeeCents: number; totalCents: number } {
  const priceCents = params.priceCents ?? 0
  const travelFeeCents = mode === 'at_client_home' ? (params.travelFeeCents ?? 0) : 0
  return { priceCents, travelFeeCents, totalCents: priceCents + travelFeeCents }
}
