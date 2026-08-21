/**
 * Leituras do perfil publico e da sua gestao (doc 03, M2 e P7).
 *
 * O perfil publico e uma landing page indexavel: e a base da aquisicao organica
 * (doc 11, R-06). Tudo aqui e servido do servidor para que exista no HTML inicial.
 */
import type { Db, Queryable } from '@/db/client'
import {
  computeCompleteness,
  type Completeness,
  type CompletenessInput,
} from '@/core/profile/completeness'
import { canChangeSlug, type SlugChangeBlock } from '@/core/profile/slug'

export interface PublicService {
  id: string
  name: string
  description: string | null
  durationMin: number
  priceType: 'fixed' | 'from' | 'on_request'
  priceCents: number | null
  modes: string[]
  travelFeeCents: number | null
}

export interface PublicLocation {
  label: string
  addressLine1: string
  addressLine2: string | null
  postalCode: string
  city: string
  municipality: string | null
  notesForClient: string | null
  lat: number | null
  lng: number | null
}

export interface PublicProfile {
  id: string
  slug: string
  displayName: string
  headline: string | null
  bio: string | null
  avatarUrl: string | null
  specialties: string[]
  categories: { slug: string; name: string }[]
  socialLinks: Record<string, string>
  timezone: string
  serviceModes: string[]
  bookingMode: 'auto' | 'approval'
  minNoticeMinutes: number
  maxAdvanceDays: number
  cancellationWindowHours: number
  cancellationPolicyText: string | null
  travelRadiusKm: number | null
  travelFeeCents: number | null
  /** RN-105: so se mostra a partir de 3 avaliacoes. */
  ratingAvg: number | null
  ratingCount: number
  completedAppointments: number
  visibility: 'listed' | 'link_only'
  completenessScore: number
  publishedAt: Date | null
  services: PublicService[]
  location: PublicLocation | null
  /** Vazio significa que ainda nao ha horario publicado (doc 06, 6.8). */
  hasWorkingHours: boolean
  /** Horario semanal, para `openingHoursSpecification` no JSON-LD (M2.11). */
  openingHours: { weekday: number; startTime: string; endTime: string }[]
  /** M2.4: galeria, apenas o que passou pela moderacao. */
  portfolio: { id: string; imageUrl: string; title: string | null; serviceId: string | null }[]
}

/**
 * Resolve um slug para um perfil publicavel.
 *
 * Devolve `redirectTo` quando o slug pedido e um antigo que ainda redireciona
 * (RN-006: 301 durante 12 meses).
 */
export async function resolvePublicProfile(
  sql: Db,
  slug: string,
): Promise<{ profile: PublicProfile } | { redirectTo: string } | null> {
  const profile = await loadPublicProfile(sql, slug)
  if (profile) return { profile }

  const [historic] = await sql<{ replaced_by: string }[]>`
    SELECT replaced_by FROM professional_slug_history
     WHERE slug = ${slug} AND expires_at > now()
     LIMIT 1
  `
  if (historic) return { redirectTo: historic.replaced_by }

  return null
}

interface ProfileRow {
  id: string
  slug: string
  display_name: string
  headline: string | null
  bio: string | null
  avatar_url: string | null
  specialties: string[]
  category_ids: string[]
  social_links: Record<string, string>
  timezone: string
  service_modes: string[]
  booking_mode: 'auto' | 'approval'
  min_notice_minutes: number
  max_advance_days: number
  cancellation_window_hours: number
  cancellation_policy_text: string | null
  travel_radius_km: string | null
  travel_fee_cents: number | null
  rating_avg: string | null
  rating_count: number
  visibility: 'listed' | 'link_only'
  completeness_score: number
  published_at: Date | null
  completed_appointments: number
  has_working_hours: boolean
}

async function loadPublicProfile(sql: Db, slug: string): Promise<PublicProfile | null> {
  const [row] = await sql<ProfileRow[]>`
    SELECT p.id, p.slug, p.display_name, p.headline, p.bio, u.avatar_url,
           p.specialties, p.category_ids, p.social_links, p.timezone,
           p.service_modes::text[] AS service_modes, p.booking_mode,
           p.min_notice_minutes, p.max_advance_days,
           p.cancellation_window_hours, p.cancellation_policy_text,
           p.travel_radius_km, p.travel_fee_cents,
           p.rating_avg, p.rating_count, p.visibility, p.completeness_score, p.published_at,
           (
             SELECT count(*)::int FROM appointments a
              WHERE a.professional_id = p.id AND a.status = 'completed'
           ) AS completed_appointments,
           EXISTS (SELECT 1 FROM working_hours w WHERE w.professional_id = p.id) AS has_working_hours
      FROM professionals p
      JOIN users u ON u.id = p.user_id
     WHERE p.slug = ${slug}
       -- Apenas perfis ativos sao publicos. A visibilidade link_only continua a servir
       -- por link direto; o que muda e a listagem no marketplace (RN-061).
       AND p.status = 'active'
     LIMIT 1
  `
  if (!row) return null

  const [services, location, categories, openingHours, portfolio] = await Promise.all([
    sql<
      {
        id: string
        name: string
        description: string | null
        duration_min: number
        price_type: PublicService['priceType']
        price_cents: number | null
        modes: string[]
        travel_fee_cents: number | null
      }[]
    >`
      SELECT s.id, s.name, s.description,
             COALESCE(ps.duration_min_override, s.duration_min) AS duration_min,
             s.price_type,
             COALESCE(ps.price_cents_override, s.price_cents) AS price_cents,
             s.modes::text[] AS modes, s.travel_fee_cents
        FROM services s
        JOIN professional_services ps ON ps.service_id = s.id
       WHERE ps.professional_id = ${row.id} AND ps.active AND s.active
       ORDER BY s.sort_order, s.name
    `,
    sql<
      {
        label: string
        address_line1: string
        address_line2: string | null
        postal_code: string
        city: string
        municipality: string | null
        notes_for_client: string | null
        lat: number | null
        lng: number | null
      }[]
    >`
      SELECT l.label, l.address_line1, l.address_line2, l.postal_code, l.city,
             l.municipality, l.notes_for_client,
             ST_Y(l.geo::geometry) AS lat, ST_X(l.geo::geometry) AS lng
        FROM locations l
        JOIN professionals p ON p.primary_location_id = l.id
       WHERE p.id = ${row.id}
    `,
    row.category_ids.length > 0
      ? sql<{ slug: string; name: string }[]>`
          SELECT slug, name FROM categories WHERE id = ANY (${row.category_ids}::uuid[])
        `
      : Promise.resolve([] as { slug: string; name: string }[]),
    sql<{ weekday: number; start_time: string; end_time: string }[]>`
      SELECT weekday, start_time::text, end_time::text
        FROM working_hours WHERE professional_id = ${row.id}
       ORDER BY weekday, start_time
    `,
    sql<{ id: string; image_url: string; title: string | null; service_id: string | null }[]>`
      SELECT id, image_url, title, service_id
        FROM portfolio_items
       WHERE professional_id = ${row.id} AND moderation_status = 'approved'
       ORDER BY is_cover DESC, sort_order, created_at DESC
       LIMIT 24
    `,
  ])

  return {
    id: row.id,
    slug: row.slug,
    displayName: row.display_name,
    headline: row.headline,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    specialties: row.specialties,
    categories: [...categories],
    socialLinks: row.social_links ?? {},
    timezone: row.timezone,
    serviceModes: row.service_modes,
    bookingMode: row.booking_mode,
    minNoticeMinutes: row.min_notice_minutes,
    maxAdvanceDays: row.max_advance_days,
    cancellationWindowHours: row.cancellation_window_hours,
    cancellationPolicyText: row.cancellation_policy_text,
    travelRadiusKm: row.travel_radius_km === null ? null : Number(row.travel_radius_km),
    travelFeeCents: row.travel_fee_cents,
    // RN-105: abaixo de 3 avaliacoes nao se exibe nota agregada.
    ratingAvg: row.rating_count >= 3 && row.rating_avg !== null ? Number(row.rating_avg) : null,
    ratingCount: row.rating_count,
    completedAppointments: row.completed_appointments,
    visibility: row.visibility,
    completenessScore: row.completeness_score,
    publishedAt: row.published_at,
    services: services.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      durationMin: s.duration_min,
      priceType: s.price_type,
      priceCents: s.price_cents,
      modes: s.modes,
      travelFeeCents: s.travel_fee_cents,
    })),
    location: location[0]
      ? {
          label: location[0].label,
          addressLine1: location[0].address_line1,
          addressLine2: location[0].address_line2,
          postalCode: location[0].postal_code,
          city: location[0].city,
          municipality: location[0].municipality,
          notesForClient: location[0].notes_for_client,
          lat: location[0].lat === null ? null : Number(location[0].lat),
          lng: location[0].lng === null ? null : Number(location[0].lng),
        }
      : null,
    hasWorkingHours: row.has_working_hours,
    openingHours: openingHours.map((h) => ({
      weekday: h.weekday,
      startTime: h.start_time.slice(0, 5),
      endTime: h.end_time.slice(0, 5),
    })),
    portfolio: portfolio.map((p) => ({
      id: p.id,
      imageUrl: p.image_url,
      title: p.title,
      serviceId: p.service_id,
    })),
  }
}

/* ------------------------------------------------------------ completude */

/** Recolhe os factos de que RN-110 depende. Uma consulta, sem N+1. */
export async function loadCompletenessInput(
  sql: Queryable,
  professionalId: string,
): Promise<CompletenessInput> {
  const [row] = await sql<
    {
      has_avatar: boolean
      bio_length: number
      category_count: number
      specialty_count: number
      active_services_with_price: number
      weekdays_with_hours: number
      has_geocoded_location: boolean
      portfolio_items: number
      has_cancellation_policy: boolean
    }[]
  >`
    SELECT
      (u.avatar_url IS NOT NULL AND u.avatar_url <> '') AS has_avatar,
      COALESCE(length(p.bio), 0) AS bio_length,
      COALESCE(array_length(p.category_ids, 1), 0) AS category_count,
      COALESCE(array_length(p.specialties, 1), 0) AS specialty_count,
      (
        SELECT count(*)::int FROM services s
          JOIN professional_services ps ON ps.service_id = s.id
         WHERE ps.professional_id = p.id AND ps.active AND s.active
           AND (s.price_type = 'on_request' OR s.price_cents IS NOT NULL)
      ) AS active_services_with_price,
      (
        SELECT count(DISTINCT weekday)::int FROM working_hours w
         WHERE w.professional_id = p.id
      ) AS weekdays_with_hours,
      EXISTS (
        SELECT 1 FROM locations l
         WHERE l.id = p.primary_location_id AND l.geo IS NOT NULL
      ) AS has_geocoded_location,
      (
        SELECT count(*)::int FROM portfolio_items pi
         WHERE pi.professional_id = p.id AND pi.moderation_status <> 'rejected'
      ) AS portfolio_items,
      (p.cancellation_policy_text IS NOT NULL AND p.cancellation_policy_text <> '')
        AS has_cancellation_policy
      FROM professionals p
      JOIN users u ON u.id = p.user_id
     WHERE p.id = ${professionalId}
  `

  if (!row) {
    throw new Error(`Perfil profissional nao encontrado: ${professionalId}`)
  }

  return {
    hasAvatar: row.has_avatar,
    bioLength: row.bio_length,
    categoryCount: row.category_count,
    specialtyCount: row.specialty_count,
    activeServicesWithPrice: row.active_services_with_price,
    weekdaysWithHours: row.weekdays_with_hours,
    hasGeocodedLocation: row.has_geocoded_location,
    portfolioItems: row.portfolio_items,
    hasCancellationPolicy: row.has_cancellation_policy,
  }
}

/**
 * Recalcula e persiste o score (doc 05, 5.4: derivado, nunca introduzido a mao).
 *
 * Chamado depois de qualquer alteracao a perfil, servicos, horarios ou portfolio.
 */
export async function refreshCompleteness(
  sql: Queryable,
  professionalId: string,
): Promise<Completeness> {
  const completeness = computeCompleteness(await loadCompletenessInput(sql, professionalId))
  await sql`
    UPDATE professionals SET completeness_score = ${completeness.score}, updated_at = now()
     WHERE id = ${professionalId}
  `
  return completeness
}

/* ------------------------------------------------------------------ slug */

export interface SlugStatus {
  current: string
  change: SlugChangeBlock
  /** Slugs antigos que ainda redirecionam para o atual. */
  redirects: { slug: string; expiresAt: Date }[]
}

export async function loadSlugStatus(
  sql: Db,
  professionalId: string,
  now = Date.now(),
): Promise<SlugStatus> {
  const [row] = await sql<{ slug: string; published_at: Date | null }[]>`
    SELECT slug, published_at FROM professionals WHERE id = ${professionalId}
  `
  if (!row) throw new Error(`Perfil profissional nao encontrado: ${professionalId}`)

  const [counted] = await sql<{ count: number }[]>`
    SELECT count(*)::int FROM professional_slug_history
     WHERE professional_id = ${professionalId}
       AND created_at > now() - interval '1 year'
  `

  const redirects = await sql<{ slug: string; expires_at: Date }[]>`
    SELECT slug, expires_at FROM professional_slug_history
     WHERE professional_id = ${professionalId} AND expires_at > now()
     ORDER BY created_at DESC
  `

  return {
    current: row.slug,
    change: canChangeSlug({
      publishedAt: row.published_at?.getTime() ?? null,
      changesLastYear: counted?.count ?? 0,
      now,
    }),
    redirects: redirects.map((r) => ({ slug: r.slug, expiresAt: r.expires_at })),
  }
}

/** Verifica se um slug esta livre: nao reservado, nao em uso, nao a redirecionar. */
export async function isSlugAvailable(
  sql: Queryable,
  slug: string,
  forProfessionalId?: string,
): Promise<{ available: boolean; reason?: 'RESERVADO' | 'EM_USO' | 'A_REDIRECIONAR' }> {
  const [reserved] = await sql<{ slug: string }[]>`
    SELECT slug FROM reserved_slugs WHERE slug = ${slug}
  `
  if (reserved) return { available: false, reason: 'RESERVADO' }

  const [taken] = await sql<{ id: string }[]>`
    SELECT id FROM professionals WHERE slug = ${slug}
  `
  if (taken && taken.id !== forProfessionalId) return { available: false, reason: 'EM_USO' }

  const [redirecting] = await sql<{ professional_id: string }[]>`
    SELECT professional_id FROM professional_slug_history
     WHERE slug = ${slug} AND expires_at > now()
  `
  if (redirecting && redirecting.professional_id !== forProfessionalId) {
    return { available: false, reason: 'A_REDIRECIONAR' }
  }

  return { available: true }
}
