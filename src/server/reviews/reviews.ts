/**
 * Avaliacoes verificadas (E-10, RN-100 a RN-108).
 *
 * A verificacao e ESTRUTURAL, nao heuristica: so avalia quem tem uma marcacao concluida,
 * uma vez por marcacao, dentro de uma janela. Isto nao deteta avaliacoes falsas — torna-as
 * impossiveis, que e a diferenca entre uma mitigacao e uma garantia (doc 09, ameacas).
 */
import type { Db, Queryable } from '@/db/client'

const MS_PER_HOUR = 3_600_000
/** RN-101: de 1 h apos a conclusao ate 30 dias depois. */
const WINDOW_OPENS_HOURS = 1
const WINDOW_CLOSES_DAYS = 30

export type RatingKey = 'quality' | 'service' | 'punctuality' | 'ambience' | 'result'

export interface Ratings {
  quality: number
  service: number
  punctuality: number
  /** RN-102: so faz sentido em atendimento no espaco do profissional. */
  ambience?: number
  result: number
}

export class ReviewError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
    this.name = 'ReviewError'
  }
}

export interface Eligibility {
  eligible: boolean
  reason?: 'nao_concluida' | 'demasiado_cedo' | 'fora_de_prazo' | 'ja_avaliada' | 'nao_e_sua' | 'no_show'
  opensAt?: Date
  closesAt?: Date
}

/**
 * Pode esta pessoa avaliar esta marcacao?
 *
 * RN-108: um no-show nao da direito a avaliacao — de nenhuma das partes. Quem nao
 * apareceu nao tem sobre o que se pronunciar.
 */
export async function checkEligibility(
  sql: Queryable,
  appointmentId: string,
  clientUserId: string,
  now = Date.now(),
): Promise<Eligibility> {
  const [row] = await sql<
    { status: string; client_user_id: string | null; ends_at: Date; has_review: boolean }[]
  >`
    SELECT a.status::text AS status, a.client_user_id, a.ends_at,
           EXISTS (SELECT 1 FROM reviews r WHERE r.appointment_id = a.id) AS has_review
      FROM appointments a WHERE a.id = ${appointmentId}
  `
  if (!row) return { eligible: false, reason: 'nao_e_sua' }
  if (row.client_user_id !== clientUserId) return { eligible: false, reason: 'nao_e_sua' }
  if (row.status === 'no_show') return { eligible: false, reason: 'no_show' }
  if (row.status !== 'completed') return { eligible: false, reason: 'nao_concluida' }
  if (row.has_review) return { eligible: false, reason: 'ja_avaliada' }

  const opensAt = new Date(row.ends_at.getTime() + WINDOW_OPENS_HOURS * MS_PER_HOUR)
  const closesAt = new Date(row.ends_at.getTime() + WINDOW_CLOSES_DAYS * 24 * MS_PER_HOUR)

  if (now < opensAt.getTime()) return { eligible: false, reason: 'demasiado_cedo', opensAt, closesAt }
  if (now > closesAt.getTime()) return { eligible: false, reason: 'fora_de_prazo', opensAt, closesAt }

  return { eligible: true, opensAt, closesAt }
}

/** RN-102: a nota exibida e a media das medias dos criterios pontuados. */
export function overallOf(ratings: Ratings): number {
  const values = [
    ratings.quality,
    ratings.service,
    ratings.punctuality,
    ratings.result,
    ...(ratings.ambience === undefined ? [] : [ratings.ambience]),
  ]
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10
}

export async function createReview(
  sql: Db,
  input: {
    appointmentId: string
    clientUserId: string
    ratings: Ratings
    comment?: string | null
    now?: number
  },
): Promise<{ id: string; overall: number }> {
  const now = input.now ?? Date.now()

  for (const [key, value] of Object.entries(input.ratings)) {
    if (value === undefined) continue
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      throw new ReviewError('RATING_INVALID', `A pontuacao de ${key} tem de ser entre 1 e 5.`)
    }
  }
  if (input.comment && input.comment.length > 1000) {
    throw new ReviewError('COMMENT_TOO_LONG', 'O comentario tem no maximo 1000 caracteres.')
  }

  const eligibility = await checkEligibility(sql, input.appointmentId, input.clientUserId, now)
  if (!eligibility.eligible) {
    throw new ReviewError('NOT_ELIGIBLE', 'Esta marcacao nao pode ser avaliada.')
  }

  const overall = overallOf(input.ratings)

  return (await sql.begin(async (tx) => {
    const [appointment] = await tx<{ professional_id: string }[]>`
      SELECT professional_id FROM appointments WHERE id = ${input.appointmentId}
    `

    const [review] = await tx<{ id: string }[]>`
      INSERT INTO reviews (appointment_id, professional_id, client_user_id, ratings, overall, comment, status)
      VALUES (${input.appointmentId}, ${appointment!.professional_id}, ${input.clientUserId},
              ${tx.json(input.ratings as never)}, ${overall}, ${input.comment ?? null},
              -- RN-103: comentario sujeito a moderacao automatica e revisao manual em
              -- caso de sinalizacao. Sem moderacao automatica ainda, um comentario
              -- entra em fila; uma avaliacao so com notas publica-se logo.
              ${input.comment ? 'pending_moderation' : 'published'}::review_status)
      RETURNING id
    `

    await refreshRating(tx, appointment!.professional_id)
    return { id: review!.id, overall }
  })) as { id: string; overall: number }
}

/**
 * Recalcula a nota agregada do profissional (doc 05 §5.4).
 *
 * So conta o que esta publicado: uma avaliacao ocultada por abuso sai da media (RN-106).
 */
export async function refreshRating(sql: Queryable, professionalId: string): Promise<void> {
  await sql`
    UPDATE professionals p
       SET rating_avg = sub.avg, rating_count = sub.count, updated_at = now()
      FROM (
        SELECT round(avg(overall)::numeric, 1) AS avg, count(*)::int AS count
          FROM reviews WHERE professional_id = ${professionalId} AND status = 'published'
      ) sub
     WHERE p.id = ${professionalId}
  `
}

/** RN-104: uma resposta publica por avaliacao. O profissional nao pode eliminar. */
export async function replyToReview(
  sql: Db,
  reviewId: string,
  professionalId: string,
  text: string,
): Promise<void> {
  const [review] = await sql<{ reply_text: string | null }[]>`
    SELECT reply_text FROM reviews WHERE id = ${reviewId} AND professional_id = ${professionalId}
  `
  if (!review) throw new ReviewError('NOT_FOUND', 'Avaliacao nao encontrada.')
  if (review.reply_text) throw new ReviewError('ALREADY_REPLIED', 'Ja respondeu a esta avaliacao.')

  await sql`
    UPDATE reviews SET reply_text = ${text.slice(0, 1000)}, replied_at = now()
     WHERE id = ${reviewId}
  `
}

export interface PublicReview {
  id: string
  overall: number
  ratings: Ratings
  comment: string | null
  replyText: string | null
  repliedAt: Date | null
  createdAt: Date
  clientName: string
}

export async function listPublicReviews(
  sql: Queryable,
  professionalId: string,
  limit = 20,
): Promise<PublicReview[]> {
  const rows = await sql<
    {
      id: string
      overall: string
      ratings: Ratings
      comment: string | null
      reply_text: string | null
      replied_at: Date | null
      created_at: Date
      client_name: string | null
    }[]
  >`
    SELECT r.id, r.overall, r.ratings, r.comment, r.reply_text, r.replied_at, r.created_at,
           u.name AS client_name
      FROM reviews r LEFT JOIN users u ON u.id = r.client_user_id
     WHERE r.professional_id = ${professionalId} AND r.status = 'published'
     ORDER BY r.created_at DESC LIMIT ${limit}
  `

  return rows.map((r) => ({
    id: r.id,
    overall: Number(r.overall),
    ratings: r.ratings,
    comment: r.comment,
    replyText: r.reply_text,
    repliedAt: r.replied_at,
    createdAt: r.created_at,
    // Primeiro nome apenas: a avaliacao e publica, a identidade completa nao precisa de o ser.
    clientName: (r.client_name ?? 'Cliente').split(' ')[0] ?? 'Cliente',
  }))
}

/** RN-102: medias por criterio, para o perfil publico. */
export async function ratingBreakdown(
  sql: Queryable,
  professionalId: string,
): Promise<Record<RatingKey, number | null>> {
  const [row] = await sql<Record<string, string | null>[]>`
    SELECT round(avg((ratings ->> 'quality')::numeric), 1) AS quality,
           round(avg((ratings ->> 'service')::numeric), 1) AS service,
           round(avg((ratings ->> 'punctuality')::numeric), 1) AS punctuality,
           round(avg((ratings ->> 'ambience')::numeric), 1) AS ambience,
           round(avg((ratings ->> 'result')::numeric), 1) AS result
      FROM reviews WHERE professional_id = ${professionalId} AND status = 'published'
  `

  const num = (value: string | null | undefined) => (value === null || value === undefined ? null : Number(value))

  return {
    quality: num(row?.quality),
    service: num(row?.service),
    punctuality: num(row?.punctuality),
    ambience: num(row?.ambience),
    result: num(row?.result),
  }
}
