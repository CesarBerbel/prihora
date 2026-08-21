/**
 * Leituras do backoffice (doc 03, 3.4).
 *
 * Tudo aqui e leitura transversal a plataforma — o unico sitio do sistema onde as
 * consultas NAO sao filtradas por `professional_id` da sessao. Por isso mesmo, cada
 * uma delas so e alcancavel depois do guarda de `admin/guard.ts`.
 */
import type { Db, Queryable } from '@/db/client'

/* ------------------------------------------------------------- visao geral */

export interface AdminOverview {
  professionalsPendingVerification: number
  openReports: number
  pendingPortfolio: number
  activeProfessionals: number
  dormantProfessionals: number
  stuckRequests: number
  failedNotifications: number
  appointmentsLast7Days: number
}

export async function loadOverview(sql: Db): Promise<AdminOverview> {
  const [row] = await sql<
    {
      professionals_pending_verification: number
      open_reports: number
      pending_portfolio: number
      active_professionals: number
      dormant_professionals: number
      stuck_requests: number
      failed_notifications: number
      appointments_last_7_days: number
    }[]
  >`
    SELECT
      (SELECT count(*)::int FROM professionals WHERE verification_status IN ('pending', 'in_review'))
        AS professionals_pending_verification,
      (SELECT count(*)::int FROM reports WHERE status IN ('open', 'in_review')) AS open_reports,
      (SELECT count(*)::int FROM portfolio_items WHERE moderation_status = 'pending')
        AS pending_portfolio,
      (SELECT count(*)::int FROM professionals WHERE status = 'active') AS active_professionals,
      (SELECT count(*)::int FROM professionals WHERE status = 'dormant') AS dormant_professionals,
      -- Invariante do doc 09, 9.3: nenhum pedido pode ficar preso.
      (SELECT count(*)::int FROM appointments
        WHERE status = 'requested' AND approval_deadline_at < now()) AS stuck_requests,
      (SELECT count(*)::int FROM notifications
        WHERE delivery_status = 'failed' AND created_at > now() - interval '7 days')
        AS failed_notifications,
      (SELECT count(*)::int FROM appointments WHERE created_at > now() - interval '7 days')
        AS appointments_last_7_days
  `

  return {
    professionalsPendingVerification: row!.professionals_pending_verification,
    openReports: row!.open_reports,
    pendingPortfolio: row!.pending_portfolio,
    activeProfessionals: row!.active_professionals,
    dormantProfessionals: row!.dormant_professionals,
    stuckRequests: row!.stuck_requests,
    failedNotifications: row!.failed_notifications,
    appointmentsLast7Days: row!.appointments_last_7_days,
  }
}

/* ------------------------------------------------------- B1 · utilizadores */

export interface AdminUser {
  id: string
  name: string
  email: string | null
  phone: string | null
  roles: string[]
  status: string
  suspensionReason: string | null
  professionalId: string | null
  professionalSlug: string | null
  createdAt: Date
  appointmentsAsClient: number
}

export async function searchUsers(sql: Db, term: string, limit = 50): Promise<AdminUser[]> {
  const like = `%${term.trim()}%`

  const rows = await sql<
    {
      id: string
      name: string
      email: string | null
      phone: string | null
      roles: string[]
      status: string
      suspension_reason: string | null
      professional_id: string | null
      professional_slug: string | null
      created_at: Date
      appointments_as_client: number
    }[]
  >`
    SELECT u.id, u.name, u.email, u.phone, u.roles, u.status::text AS status,
           u.suspension_reason, p.id AS professional_id, p.slug AS professional_slug,
           u.created_at,
           (SELECT count(*)::int FROM appointments a WHERE a.client_user_id = u.id)
             AS appointments_as_client
      FROM users u
      LEFT JOIN professionals p ON p.user_id = u.id
     WHERE u.deleted_at IS NULL
       AND (
         ${term.trim() === ''}
         OR u.name ILIKE ${like}
         OR u.email::text ILIKE ${like}
         OR u.phone ILIKE ${like}
         OR p.slug::text ILIKE ${like}
       )
     ORDER BY u.created_at DESC
     LIMIT ${limit}
  `

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    roles: r.roles,
    status: r.status,
    suspensionReason: r.suspension_reason,
    professionalId: r.professional_id,
    professionalSlug: r.professional_slug,
    createdAt: r.created_at,
    appointmentsAsClient: r.appointments_as_client,
  }))
}

export async function loadUser(sql: Db, userId: string): Promise<AdminUser | null> {
  const [found] = await searchUsersById(sql, userId)
  return found ?? null
}

async function searchUsersById(sql: Db, userId: string): Promise<AdminUser[]> {
  const rows = await sql<{ id: string }[]>`SELECT id FROM users WHERE id = ${userId}`
  if (rows.length === 0) return []
  const all = await searchUsers(sql, '', 1000)
  return all.filter((u) => u.id === userId)
}

/* ------------------------------------------------------------ B8 · suporte */

export interface TimelineEntry {
  at: Date
  kind: 'appointment' | 'appointment_event' | 'notification' | 'audit'
  title: string
  detail: string | null
}

/**
 * Linha do tempo de um utilizador.
 *
 * Junta marcacoes, transicoes, notificacoes enviadas e accoes de suporte numa ordem so.
 * E o ecra que responde a "o que e que aconteceu a esta pessoa" sem obrigar quem esta
 * ao telefone a saltar entre cinco tabelas.
 */
export async function loadUserTimeline(sql: Db, userId: string, limit = 120): Promise<TimelineEntry[]> {
  const [appointments, events, notifications, audits] = await Promise.all([
    sql<{ at: Date; code: string; status: string; professional: string }[]>`
      SELECT a.created_at AS at, a.code, a.status::text AS status, p.display_name AS professional
        FROM appointments a JOIN professionals p ON p.id = a.professional_id
       WHERE a.client_user_id = ${userId} OR p.user_id = ${userId}
       ORDER BY a.created_at DESC LIMIT ${limit}
    `,
    sql<{ at: Date; type: string; code: string; from_status: string | null; to_status: string | null }[]>`
      SELECT e.created_at AS at, e.type::text AS type, a.code,
             e.from_status::text AS from_status, e.to_status::text AS to_status
        FROM appointment_events e
        JOIN appointments a ON a.id = e.appointment_id
        JOIN professionals p ON p.id = a.professional_id
       WHERE a.client_user_id = ${userId} OR p.user_id = ${userId}
       ORDER BY e.created_at DESC LIMIT ${limit}
    `,
    sql<{ at: Date; template: string; channel: string; delivery_status: string }[]>`
      SELECT created_at AS at, template, channel, delivery_status
        FROM notifications WHERE user_id = ${userId}
       ORDER BY created_at DESC LIMIT ${limit}
    `,
    sql<{ at: Date; action: string; actor: string | null }[]>`
      SELECT l.created_at AS at, l.action, u.name AS actor
        FROM audit_log l LEFT JOIN users u ON u.id = l.actor_user_id
       WHERE l.target_type = 'user' AND l.target_id = ${userId}
       ORDER BY l.created_at DESC LIMIT ${limit}
    `,
  ])

  const entries: TimelineEntry[] = [
    ...appointments.map((a) => ({
      at: a.at,
      kind: 'appointment' as const,
      title: `Marcacao ${a.code} criada`,
      detail: `${a.professional} · ${a.status}`,
    })),
    ...events.map((e) => ({
      at: e.at,
      kind: 'appointment_event' as const,
      title: `${e.code}: ${e.type}`,
      detail: e.from_status ? `${e.from_status} → ${e.to_status}` : e.to_status,
    })),
    ...notifications.map((n) => ({
      at: n.at,
      kind: 'notification' as const,
      title: n.template,
      detail: `${n.channel} · ${n.delivery_status}`,
    })),
    ...audits.map((a) => ({
      at: a.at,
      kind: 'audit' as const,
      title: a.action,
      detail: a.actor ? `por ${a.actor}` : 'sistema',
    })),
  ]

  return entries.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit)
}

/* ------------------------------------------------------- B2 · profissionais */

export interface AdminProfessional {
  id: string
  slug: string
  displayName: string
  status: string
  verificationStatus: string
  verificationNotes: string | null
  visibility: string
  completenessScore: number
  manualBoost: number
  city: string | null
  phoneVerified: boolean
  suspensionReason: string | null
  activeServices: number
  upcomingAppointments: number
  lastSeenAt: Date | null
  createdAt: Date
}

/**
 * `now` e injectado, e nao lido de `now()` dentro da consulta.
 *
 * A contagem de marcacoes futuras depende de um instante, e um instante lido dentro do
 * SQL nao se consegue fixar num teste — o mesmo caso passava ou falhava consoante o dia
 * em que corresse. E a mesma regra que o motor de disponibilidade segue por inteiro
 * (doc 12): quem depende do relogio recebe-o de fora.
 */
export async function listProfessionals(
  sql: Db,
  filter: { status?: string; verification?: string; term?: string; now?: Date } = {},
): Promise<AdminProfessional[]> {
  const like = `%${(filter.term ?? '').trim()}%`
  const now = filter.now ?? new Date()

  const rows = await sql<
    {
      id: string
      slug: string
      display_name: string
      status: string
      verification_status: string
      verification_notes: string | null
      visibility: string
      completeness_score: number
      manual_boost: string
      city: string | null
      phone_verified: boolean
      suspension_reason: string | null
      active_services: number
      upcoming_appointments: number
      last_seen_at: Date | null
      created_at: Date
    }[]
  >`
    SELECT p.id, p.slug, p.display_name, p.status::text AS status,
           p.verification_status::text AS verification_status, p.verification_notes,
           p.visibility::text AS visibility, p.completeness_score, p.manual_boost,
           l.city, (u.phone_verified_at IS NOT NULL) AS phone_verified,
           p.suspension_reason, p.last_seen_at, p.created_at,
           (SELECT count(*)::int FROM professional_services ps
              JOIN services s ON s.id = ps.service_id
             WHERE ps.professional_id = p.id AND ps.active AND s.active) AS active_services,
           (SELECT count(*)::int FROM appointments a
             WHERE a.professional_id = p.id AND a.starts_at >= ${now}
               AND a.status::text IN ('requested', 'confirmed', 'in_progress'))
             AS upcoming_appointments
      FROM professionals p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN locations l ON l.id = p.primary_location_id
     WHERE (${filter.status ?? null}::text IS NULL OR p.status::text = ${filter.status ?? null})
       AND (${filter.verification ?? null}::text IS NULL
            OR p.verification_status::text = ${filter.verification ?? null})
       AND (${(filter.term ?? '').trim() === ''}
            OR p.display_name ILIKE ${like} OR p.slug::text ILIKE ${like})
     ORDER BY
       CASE WHEN p.verification_status IN ('pending', 'in_review') THEN 0 ELSE 1 END,
       p.created_at DESC
     LIMIT 200
  `

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    displayName: r.display_name,
    status: r.status,
    verificationStatus: r.verification_status,
    verificationNotes: r.verification_notes,
    visibility: r.visibility,
    completenessScore: r.completeness_score,
    manualBoost: Number(r.manual_boost),
    city: r.city,
    phoneVerified: r.phone_verified,
    suspensionReason: r.suspension_reason,
    activeServices: r.active_services,
    upcomingAppointments: r.upcoming_appointments,
    lastSeenAt: r.last_seen_at,
    createdAt: r.created_at,
  }))
}

/* ----------------------------------------------------- B3 · estabelecimentos */

export interface AdminEstablishment {
  id: string
  name: string
  slug: string
  status: string
  ownerName: string
  members: number
  createdAt: Date
}

export async function listEstablishments(sql: Db): Promise<AdminEstablishment[]> {
  const rows = await sql<
    { id: string; name: string; slug: string; status: string; owner_name: string; members: number; created_at: Date }[]
  >`
    SELECT e.id, e.name, e.slug, e.status::text AS status, u.name AS owner_name, e.created_at,
           (SELECT count(*)::int FROM establishment_members m
             WHERE m.establishment_id = e.id AND m.status = 'active') AS members
      FROM establishments e JOIN users u ON u.id = e.owner_user_id
     ORDER BY e.created_at DESC LIMIT 200
  `
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    status: r.status,
    ownerName: r.owner_name,
    members: r.members,
    createdAt: r.created_at,
  }))
}

/* --------------------------------------------------------- B4 · taxonomia */

export interface AdminCategory {
  id: string
  parentId: string | null
  parentName: string | null
  slug: string
  name: string
  synonyms: string[]
  sortOrder: number
  active: boolean
  professionals: number
  services: number
}

export async function listCategories(sql: Db): Promise<AdminCategory[]> {
  const rows = await sql<
    {
      id: string
      parent_id: string | null
      parent_name: string | null
      slug: string
      name: string
      synonyms: string[]
      sort_order: number
      active: boolean
      professionals: number
      services: number
    }[]
  >`
    SELECT c.id, c.parent_id, pc.name AS parent_name, c.slug, c.name, c.synonyms,
           c.sort_order, c.active,
           (SELECT count(*)::int FROM professionals p WHERE c.id = ANY (p.category_ids))
             AS professionals,
           (SELECT count(*)::int FROM services s WHERE s.category_id = c.id) AS services
      FROM categories c
      LEFT JOIN categories pc ON pc.id = c.parent_id
     ORDER BY COALESCE(pc.sort_order, c.sort_order), pc.name NULLS FIRST, c.sort_order, c.name
  `
  return rows.map((r) => ({
    id: r.id,
    parentId: r.parent_id,
    parentName: r.parent_name,
    slug: r.slug,
    name: r.name,
    synonyms: r.synonyms,
    sortOrder: r.sort_order,
    active: r.active,
    professionals: r.professionals,
    services: r.services,
  }))
}

/* --------------------------------------------------------- B5 · moderacao */

export interface ModerationItem {
  id: string
  kind: 'portfolio_item' | 'professional'
  title: string
  detail: string | null
  imageUrl: string | null
  professionalSlug: string
  professionalName: string
  /** Denuncias abertas sobre o mesmo alvo: ordena a fila por risco (US-090). */
  openReports: number
  createdAt: Date
}

/**
 * Fila de moderacao, ordenada por risco e depois por antiguidade (US-090).
 *
 * "Risco" e, para ja, o numero de denuncias abertas sobre o alvo. Um item denunciado
 * espera menos do que um item que ninguem sinalizou — e o inverso seria absurdo.
 */
export async function listModerationQueue(sql: Db): Promise<ModerationItem[]> {
  const [portfolio, profiles] = await Promise.all([
    sql<
      {
        id: string
        title: string | null
        description: string | null
        image_url: string
        slug: string
        display_name: string
        open_reports: number
        created_at: Date
      }[]
    >`
      SELECT pi.id, pi.title, pi.description, pi.image_url, p.slug, p.display_name, pi.created_at,
             (SELECT count(*)::int FROM reports r
               WHERE r.target_type = 'portfolio_item' AND r.target_id = pi.id
                 AND r.status IN ('open', 'in_review')) AS open_reports
        FROM portfolio_items pi JOIN professionals p ON p.id = pi.professional_id
       WHERE pi.moderation_status = 'pending'
       LIMIT 200
    `,
    sql<
      {
        id: string
        slug: string
        display_name: string
        headline: string | null
        bio: string | null
        open_reports: number
        created_at: Date
      }[]
    >`
      SELECT p.id, p.slug, p.display_name, p.headline, p.bio, p.created_at,
             (SELECT count(*)::int FROM reports r
               WHERE r.target_type = 'professional' AND r.target_id = p.id
                 AND r.status IN ('open', 'in_review')) AS open_reports
        FROM professionals p
       WHERE p.verification_status IN ('pending', 'in_review')
       LIMIT 200
    `,
  ])

  const items: ModerationItem[] = [
    ...portfolio.map((p) => ({
      id: p.id,
      kind: 'portfolio_item' as const,
      title: p.title ?? 'Item de portfolio',
      detail: p.description,
      imageUrl: p.image_url,
      professionalSlug: p.slug,
      professionalName: p.display_name,
      openReports: p.open_reports,
      createdAt: p.created_at,
    })),
    ...profiles.map((p) => ({
      id: p.id,
      kind: 'professional' as const,
      title: p.display_name,
      detail: p.headline ?? p.bio?.slice(0, 160) ?? null,
      imageUrl: null,
      professionalSlug: p.slug,
      professionalName: p.display_name,
      openReports: p.open_reports,
      createdAt: p.created_at,
    })),
  ]

  return items.sort(
    (a, b) => b.openReports - a.openReports || a.createdAt.getTime() - b.createdAt.getTime(),
  )
}

/* --------------------------------------------------------- B6 · denuncias */

export interface AdminReport {
  id: string
  targetType: string
  targetId: string
  targetLabel: string | null
  reason: string
  description: string | null
  status: string
  resolution: string | null
  reporterName: string | null
  resolvedByName: string | null
  createdAt: Date
  resolvedAt: Date | null
}

export async function listReports(sql: Db, status?: string): Promise<AdminReport[]> {
  const rows = await sql<
    {
      id: string
      target_type: string
      target_id: string
      target_label: string | null
      reason: string
      description: string | null
      status: string
      resolution: string | null
      reporter_name: string | null
      resolved_by_name: string | null
      created_at: Date
      resolved_at: Date | null
    }[]
  >`
    SELECT r.id, r.target_type, r.target_id::text AS target_id, r.reason, r.description,
           r.status::text AS status, r.resolution,
           reporter.name AS reporter_name, resolver.name AS resolved_by_name,
           r.created_at, r.resolved_at,
           COALESCE(p.display_name, tu.name) AS target_label
      FROM reports r
      LEFT JOIN users reporter ON reporter.id = r.reporter_user_id
      LEFT JOIN users resolver ON resolver.id = r.resolved_by
      LEFT JOIN professionals p ON r.target_type = 'professional' AND p.id = r.target_id
      LEFT JOIN users tu ON r.target_type = 'user' AND tu.id = r.target_id
     WHERE (${status ?? null}::text IS NULL OR r.status::text = ${status ?? null})
     ORDER BY
       CASE WHEN r.status IN ('open', 'in_review') THEN 0 ELSE 1 END,
       r.created_at DESC
     LIMIT 200
  `

  return rows.map((r) => ({
    id: r.id,
    targetType: r.target_type,
    targetId: r.target_id,
    targetLabel: r.target_label,
    reason: r.reason,
    description: r.description,
    status: r.status,
    resolution: r.resolution,
    reporterName: r.reporter_name,
    resolvedByName: r.resolved_by_name,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
  }))
}

/* ---------------------------------------------------------- B7 · cobertura */

export interface ZoneCoverage {
  municipality: string
  activeProfessionals: number
  /** Profissionais que cumprem o minimo para serem listados (RN-061). */
  listable: number
  withMaintainedAgenda: number
  dormant: number
  appointmentsLast30Days: number
  unmetDemand: number
  /** Gate do doc 08: >= 40 profissionais ativos com agenda mantida. */
  meetsDensityGate: boolean
}

/**
 * Cobertura geografica e gate de densidade (B7 e doc 08, 8.3).
 *
 * O gate exige >= 40 profissionais ativos com agenda mantida por zona antes de abrir o
 * marketplace la. Este ecra e o que torna essa decisao verificavel em vez de opinativa:
 * o doc 11 (R-01) trata um marketplace vazio como risco de probabilidade e impacto altos.
 */
export async function loadCoverage(sql: Db): Promise<ZoneCoverage[]> {
  const rows = await sql<
    {
      municipality: string
      active_professionals: number
      listable: number
      with_maintained_agenda: number
      dormant: number
      appointments_last_30_days: number
      unmet_demand: number
    }[]
  >`
    WITH zonas AS (
      SELECT COALESCE(NULLIF(l.municipality, ''), l.city, 'Sem localizacao') AS municipality,
             p.id, p.status, p.completeness_score, p.visibility
        FROM professionals p
        LEFT JOIN locations l ON l.id = p.primary_location_id
    )
    SELECT z.municipality,
           count(*) FILTER (WHERE z.status = 'active')::int AS active_professionals,
           count(*) FILTER (
             WHERE z.status = 'active' AND z.completeness_score >= 70 AND z.visibility = 'listed'
           )::int AS listable,
           count(*) FILTER (
             WHERE z.status = 'active'
               AND EXISTS (SELECT 1 FROM working_hours w WHERE w.professional_id = z.id)
           )::int AS with_maintained_agenda,
           count(*) FILTER (WHERE z.status = 'dormant')::int AS dormant,
           COALESCE((
             SELECT count(*)::int FROM appointments a
              WHERE a.professional_id IN (SELECT id FROM zonas z2 WHERE z2.municipality = z.municipality)
                AND a.created_at > now() - interval '30 days'
           ), 0) AS appointments_last_30_days,
           COALESCE((
             SELECT count(*)::int FROM demand_signals d
              WHERE d.municipality = z.municipality AND d.created_at > now() - interval '30 days'
           ), 0) AS unmet_demand
      FROM zonas z
     GROUP BY z.municipality
     ORDER BY active_professionals DESC, z.municipality
  `

  return rows.map((r) => ({
    municipality: r.municipality,
    activeProfessionals: r.active_professionals,
    listable: r.listable,
    withMaintainedAgenda: r.with_maintained_agenda,
    dormant: r.dormant,
    appointmentsLast30Days: r.appointments_last_30_days,
    unmetDemand: r.unmet_demand,
    meetsDensityGate: r.with_maintained_agenda >= 40,
  }))
}

export interface DemandGap {
  categoryName: string | null
  municipality: string | null
  query: string | null
  occurrences: number
  lastAt: Date
}

/** US-091: as combinacoes categoria + zona com mais buscas sem resultados. */
export async function loadDemandGaps(sql: Db, limit = 100): Promise<DemandGap[]> {
  const rows = await sql<
    { category_name: string | null; municipality: string | null; query: string | null; occurrences: number; last_at: Date }[]
  >`
    SELECT c.name AS category_name, d.municipality, d.query,
           count(*)::int AS occurrences, max(d.created_at) AS last_at
      FROM demand_signals d
      LEFT JOIN categories c ON c.id = d.category_id
     WHERE d.kind = 'search_no_results' AND d.created_at > now() - interval '90 days'
     GROUP BY c.name, d.municipality, d.query
     ORDER BY occurrences DESC, last_at DESC
     LIMIT ${limit}
  `
  return rows.map((r) => ({
    categoryName: r.category_name,
    municipality: r.municipality,
    query: r.query,
    occurrences: r.occurrences,
    lastAt: r.last_at,
  }))
}

/* ------------------------------------------------------- B10 · feature flags */

export interface FeatureFlag {
  key: string
  enabled: boolean
  description: string
  payload: Record<string, unknown>
  updatedAt: Date
  updatedByName: string | null
}

export async function listFeatureFlags(sql: Queryable): Promise<FeatureFlag[]> {
  const rows = await sql<
    {
      key: string
      enabled: boolean
      description: string
      payload: Record<string, unknown>
      updated_at: Date
      updated_by_name: string | null
    }[]
  >`
    SELECT f.key, f.enabled, f.description, f.payload, f.updated_at, u.name AS updated_by_name
      FROM feature_flags f LEFT JOIN users u ON u.id = f.updated_by
     ORDER BY f.key
  `
  return rows.map((r) => ({
    key: r.key,
    enabled: r.enabled,
    description: r.description,
    payload: r.payload,
    updatedAt: r.updated_at,
    updatedByName: r.updated_by_name,
  }))
}

/** Estado de uma flag, para o resto da aplicacao consultar. */
/**
 * Onde e que a busca esta aberta.
 *
 * `isFeatureEnabled('marketplace')` sem zona responde `false` quando ha lista de zonas,
 * porque a pergunta que responde e "esta aberta AQUI?". O site publico precisa de outra:
 * "esta aberta nalgum lado, e onde?" — sem ela, a home escondia o formulario de busca
 * mesmo com Lisboa ligada.
 *
 * `zones` vazio com `open: true` significa aberta em todo o lado.
 */
export interface MarketplaceCoverage {
  open: boolean
  zones: string[]
}

export async function marketplaceCoverage(sql: Queryable): Promise<MarketplaceCoverage> {
  const [row] = await sql<{ enabled: boolean; payload: { zones?: string[] } }[]>`
    SELECT enabled, payload FROM feature_flags WHERE key = 'marketplace'
  `
  if (!row?.enabled) return { open: false, zones: [] }

  const zones = row.payload?.zones
  return { open: true, zones: Array.isArray(zones) ? zones.filter((z) => typeof z === 'string') : [] }
}

export async function isFeatureEnabled(
  sql: Queryable,
  key: string,
  zone?: string | null,
): Promise<boolean> {
  const [row] = await sql<{ enabled: boolean; payload: { zones?: string[] } }[]>`
    SELECT enabled, payload FROM feature_flags WHERE key = ${key}
  `
  if (!row?.enabled) return false

  const zones = row.payload?.zones
  // Sem lista de zonas, a flag vale para todas. Com lista, so vale nas indicadas —
  // e o que permite abrir o marketplace uma cidade de cada vez.
  if (!Array.isArray(zones) || zones.length === 0) return true
  return zone !== null && zone !== undefined && zones.includes(zone)
}
