'use server'

import { redirect } from 'next/navigation'
import type { Route } from 'next'
import { db } from '@/db/client'
import { geocodeAddress } from '@/server/geo/geocode'
import { loadBookingContext } from '@/server/booking/flow'
import { distanceKm } from '@/core/geo'

export interface AddressResult {
  ok: boolean
  message?: string
}

/**
 * RN-141 — valida e geocodifica a morada antes de mostrar horarios.
 *
 * Fora do raio, a reserva e bloqueada com explicacao, incluindo a distancia real: dizer
 * "fora da area" sem dizer quanto deixa a pessoa sem saber se falhou por 200 metros ou
 * por 40 quilometros.
 */
export async function resolveClientAddress(
  _prev: AddressResult,
  form: FormData,
): Promise<AddressResult> {
  const slug = String(form.get('slug'))
  const serviceId = String(form.get('servico'))
  const addressLine1 = String(form.get('morada') ?? '').trim()
  const postalCode = String(form.get('codigo_postal') ?? '').trim() || null
  const city = String(form.get('cidade') ?? '').trim()

  if (addressLine1.length < 3 || city.length < 2) {
    return { ok: false, message: 'Indique a morada e a localidade.' }
  }

  const sql = db()
  const context = await loadBookingContext(sql, slug, serviceId)
  if (!context || 'redirectTo' in context) return { ok: false, message: 'Servico indisponivel.' }

  const located = await geocodeAddress(sql, { addressLine1, postalCode, city })
  if (!located) {
    return {
      ok: false,
      message: 'Nao conseguimos encontrar essa morada. Verifique a rua e a localidade.',
    }
  }

  const [base] = await sql<{ lat: number | null; lng: number | null }[]>`
    SELECT ST_Y(l.geo::geometry) AS lat, ST_X(l.geo::geometry) AS lng
      FROM locations l JOIN professionals p ON p.primary_location_id = l.id
     WHERE p.id = ${context.profile.id}
  `

  if (base?.lat !== null && base?.lng !== undefined && context.profile.travelRadiusKm !== null) {
    const distance = distanceKm(
      { lat: Number(base.lat), lng: Number(base.lng) },
      { lat: located.lat, lng: located.lng },
    )

    if (distance > context.profile.travelRadiusKm) {
      return {
        ok: false,
        message:
          `Essa morada fica a ${Math.round(distance)} km, e ${context.profile.displayName} ` +
          `desloca-se ate ${context.profile.travelRadiusKm} km. Pode marcar no espaco dela, ` +
          'se o servico o permitir.',
      }
    }
  }

  // A morada viaja na URL como chave opaca: e o que o motor usa para decidir se ha
  // deslocacao entre atendimentos vizinhos (doc 12 §12.6). A morada completa so e
  // gravada na marcacao, e so e revelada apos confirmacao (RN-142).
  const key = `${addressLine1}, ${postalCode ?? ''} ${city}`.trim()

  redirect(
    `/${slug}/reservar/${serviceId}?morada=${encodeURIComponent(key)}&lat=${located.lat}&lng=${located.lng}` as Route,
  )
}
