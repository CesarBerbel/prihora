/**
 * Fase 0 do algoritmo (doc 12, 12.5): precondicoes e resolucao de parametros efetivos.
 *
 * Falha rapido, antes de tocar em qualquer calendario. Os erros lancados aqui sao
 * exatamente os codigos do doc 12, 12.12 — a interface sabe o que fazer com cada um.
 */
import { distanceKm } from '../geo'
import { AvailabilityError } from './errors'
import type {
  AvailabilityContext,
  AvailabilitySnapshot,
  EffectiveParams,
  ServiceMode,
} from './types'

export function resolveEffectiveParams(snapshot: AvailabilitySnapshot): EffectiveParams {
  const { professional, service, link } = snapshot

  return {
    durationMin: link?.durationMinOverride ?? service.durationMin,
    // RN-025: buffers do servico; na ausencia, herdam do profissional.
    bufferBeforeMin: service.bufferBeforeMin ?? professional.defaultBufferBeforeMin,
    bufferAfterMin: service.bufferAfterMin ?? professional.defaultBufferAfterMin,
    priceCents: link?.priceCentsOverride ?? service.priceCents,
    travelFeeCents: service.travelFeeCents,
    granularityMin: professional.slotGranularityMin,
    timezone: professional.timezone,
    // RN-062: o modo do profissional vale por omissao; o servico pode sobrepo-lo.
    // RN-023: on_request reservavel cria sempre marcacao em modo aprovacao,
    // independentemente da definicao global.
    bookingMode:
      service.priceType === 'on_request'
        ? 'approval'
        : (service.bookingModeOverride ?? professional.bookingMode),
  }
}

/**
 * Verifica as precondicoes 0.1 a 0.5. Lanca `AvailabilityError` na primeira que falhar.
 *
 * Nota sobre 0.1: apenas `active` oferece disponibilidade. `paused`, `suspended`,
 * `dormant` e `draft` devolvem PROFESSIONAL_UNAVAILABLE (RN-010, RN-113).
 */
export function assertPreconditions(
  snapshot: AvailabilitySnapshot,
  mode: ServiceMode,
  ctx: AvailabilityContext,
): void {
  const { professional, service, link } = snapshot

  if (professional.status !== 'active') {
    throw new AvailabilityError('PROFESSIONAL_UNAVAILABLE', { status: professional.status })
  }
  if (!service.active) {
    throw new AvailabilityError('SERVICE_UNAVAILABLE', { serviceId: service.id })
  }
  if (link !== null && !link.active) {
    throw new AvailabilityError('SERVICE_NOT_OFFERED', { serviceId: service.id })
  }
  if (!service.modes.includes(mode)) {
    throw new AvailabilityError('MODE_NOT_SUPPORTED', { mode, supported: service.modes })
  }

  if (mode === 'at_client_home') {
    if (!ctx.clientGeo) throw new AvailabilityError('ADDRESS_REQUIRED')
    if (professional.baseGeo && professional.travelRadiusKm !== null) {
      const distance = distanceKm(professional.baseGeo, ctx.clientGeo)
      if (distance > professional.travelRadiusKm) {
        throw new AvailabilityError('OUT_OF_RADIUS', {
          distanceKm: Math.round(distance * 10) / 10,
          radiusKm: professional.travelRadiusKm,
        })
      }
    }
  }
}
