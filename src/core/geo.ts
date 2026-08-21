/**
 * Distancias geograficas. Usado pelo raio de deslocacao (RN-140, RN-141).
 *
 * Haversine e suficiente para a decisao "dentro ou fora do raio": o erro face a
 * distancia real por estrada e sempre no sentido conservador (subestima o percurso),
 * o que esta alinhado com a regra de seguranca do doc 12, 12.6.
 */
import type { GeoPoint } from './availability/types'

const EARTH_RADIUS_KM = 6371.0088

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180
}

export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat)
  const dLng = toRadians(b.lng - a.lng)
  const lat1 = toRadians(a.lat)
  const lat2 = toRadians(b.lat)

  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2)

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}
