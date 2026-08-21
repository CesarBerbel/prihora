/**
 * Estado e dados do onboarding (doc 13, §13.7).
 *
 * O onboarding e uma maquina de estados persistida, nao um formulario em memoria:
 * O-04 exige que possa ser retomado em qualquer dispositivo, o que so e verdade se o
 * estado viver no servidor.
 */
import type { Db, Queryable } from '@/db/client'
import type { DefaultSchedule } from '@/core/onboarding/schedule'
import type { OnboardingState, PublishBlockers } from '@/core/onboarding/steps'

export interface CatalogService {
  id: string
  name: string
  durationMin: number
  priceCents: number
  priceType: 'fixed' | 'from' | 'on_request'
  bufferAfterMin: number
  preselected: boolean
}

export interface CategoryOption {
  id: string
  slug: string
  name: string
  synonyms: string[]
  defaultSchedule: DefaultSchedule | null
}

export async function listCategoryOptions(sql: Queryable): Promise<CategoryOption[]> {
  const rows = await sql<
    { id: string; slug: string; name: string; synonyms: string[]; default_schedule: DefaultSchedule }[]
  >`
    SELECT id, slug, name, synonyms, default_schedule
      FROM categories
     WHERE active AND parent_id IS NULL
     ORDER BY sort_order, name
  `
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    synonyms: r.synonyms,
    defaultSchedule: r.default_schedule && 'weekdays' in r.default_schedule ? r.default_schedule : null,
  }))
}

/**
 * O catalogo da categoria (§13.5).
 *
 * Ordenado com os pre-selecionados primeiro: quem so confirma nao precisa de percorrer
 * a lista toda para perceber o que ja esta escolhido.
 */
export async function loadCatalog(sql: Queryable, categoryId: string): Promise<CatalogService[]> {
  const rows = await sql<
    {
      id: string
      name: string
      duration_min: number
      price_cents: number
      price_type: CatalogService['priceType']
      buffer_after_min: number
      preselected: boolean
    }[]
  >`
    SELECT id, name, duration_min, price_cents, price_type, buffer_after_min, preselected
      FROM catalog_services
     WHERE category_id = ${categoryId} AND active
     ORDER BY preselected DESC, sort_order
  `
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    durationMin: r.duration_min,
    priceCents: r.price_cents,
    priceType: r.price_type,
    bufferAfterMin: r.buffer_after_min,
    preselected: r.preselected,
  }))
}

export interface OnboardingProfile {
  id: string
  displayName: string
  slug: string
  headline: string | null
  bio: string | null
  avatarUrl: string | null
  categoryId: string | null
  categoryName: string | null
  categorySlug: string | null
  defaultSchedule: DefaultSchedule | null
  specialties: string[]
  serviceModes: string[]
  travelRadiusKm: number | null
  travelFeeCents: number | null
  bookingMode: 'auto' | 'approval'
  minNoticeMinutes: number
  cancellationWindowHours: number
  city: string | null
  status: string
  state: OnboardingState
  blockers: PublishBlockers
  /** Servicos ja criados, para o passo 4 nao aparecer vazio na retoma. */
  serviceCount: number
  weekdaysWithHours: number
}

export async function loadOnboardingProfile(
  sql: Db,
  professionalId: string,
): Promise<OnboardingProfile | null> {
  const [row] = await sql<
    {
      id: string
      display_name: string
      slug: string
      headline: string | null
      bio: string | null
      avatar_url: string | null
      category_ids: string[]
      category_id: string | null
      category_name: string | null
      category_slug: string | null
      default_schedule: DefaultSchedule | null
      specialties: string[]
      service_modes: string[]
      travel_radius_km: string | null
      travel_fee_cents: number | null
      booking_mode: 'auto' | 'approval'
      min_notice_minutes: number
      cancellation_window_hours: number
      city: string | null
      status: string
      onboarding_step: number
      onboarding_skipped_steps: number[]
      published_at: Date | null
      service_count: number
      weekdays_with_hours: number
    }[]
  >`
    SELECT p.id, p.display_name, p.slug, p.headline, p.bio, u.avatar_url,
           p.category_ids, p.category_ids[1] AS category_id,
           c.name AS category_name, c.slug AS category_slug, c.default_schedule,
           p.specialties, p.service_modes::text[] AS service_modes,
           p.travel_radius_km, p.travel_fee_cents, p.booking_mode, p.min_notice_minutes,
           p.cancellation_window_hours, l.city, p.status::text AS status,
           p.onboarding_step, p.onboarding_skipped_steps, p.published_at,
           (SELECT count(*)::int FROM professional_services ps
              JOIN services s ON s.id = ps.service_id
             WHERE ps.professional_id = p.id AND ps.active AND s.active) AS service_count,
           (SELECT count(DISTINCT weekday)::int FROM working_hours w
             WHERE w.professional_id = p.id) AS weekdays_with_hours
      FROM professionals p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN categories c ON c.id = p.category_ids[1]
      LEFT JOIN locations l ON l.id = p.primary_location_id
     WHERE p.id = ${professionalId}
  `
  if (!row) return null

  return {
    id: row.id,
    displayName: row.display_name,
    slug: row.slug,
    headline: row.headline,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    defaultSchedule:
      row.default_schedule && 'weekdays' in row.default_schedule ? row.default_schedule : null,
    specialties: row.specialties,
    serviceModes: row.service_modes,
    travelRadiusKm: row.travel_radius_km === null ? null : Number(row.travel_radius_km),
    travelFeeCents: row.travel_fee_cents,
    bookingMode: row.booking_mode,
    minNoticeMinutes: row.min_notice_minutes,
    cancellationWindowHours: row.cancellation_window_hours,
    city: row.city,
    status: row.status,
    state: {
      completedStep: row.onboarding_step,
      skippedSteps: row.onboarding_skipped_steps,
      published: row.published_at !== null,
    },
    blockers: {
      missingCategory: row.category_id === null,
      missingServices: row.service_count === 0,
      missingHours: row.weekdays_with_hours === 0,
    },
    serviceCount: row.service_count,
    weekdaysWithHours: row.weekdays_with_hours,
  }
}

/** Horario semanal ja gravado, para a grelha do passo 5 refletir o que existe. */
export async function loadWeeklyHours(
  sql: Queryable,
  professionalId: string,
): Promise<{ weekday: number; startTime: string; endTime: string }[]> {
  const rows = await sql<{ weekday: number; start_time: string; end_time: string }[]>`
    SELECT weekday, start_time::text, end_time::text
      FROM working_hours WHERE professional_id = ${professionalId}
     ORDER BY weekday, start_time
  `
  return rows.map((r) => ({
    weekday: r.weekday,
    startTime: r.start_time.slice(0, 5),
    endTime: r.end_time.slice(0, 5),
  }))
}

/**
 * Marca um passo como concluido (O-01: cada passo grava ao avancar).
 *
 * Nunca recua o contador: voltar atras para corrigir o passo 4 nao pode apagar o
 * trabalho feito nos passos 5 e 6 (O-03).
 */
export async function completeStep(
  sql: Queryable,
  professionalId: string,
  step: number,
  options: { skipped?: boolean } = {},
): Promise<void> {
  await sql`
    UPDATE professionals
       SET onboarding_step = GREATEST(onboarding_step, ${step}),
           onboarding_skipped_steps = CASE
             WHEN ${options.skipped ?? false}
               AND NOT (${step} = ANY (onboarding_skipped_steps))
             THEN array_append(onboarding_skipped_steps, ${step})
             -- Preencher depois um passo saltado tira-o da lista de lembretes (O-05).
             WHEN NOT ${options.skipped ?? false}
             THEN array_remove(onboarding_skipped_steps, ${step})
             ELSE onboarding_skipped_steps
           END,
           updated_at = now()
     WHERE id = ${professionalId}
  `
}
