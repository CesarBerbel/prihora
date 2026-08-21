/**
 * "Disponivel agora" (E-17, RN-051 a RN-055).
 *
 * A regra que da sentido a funcionalidade e RN-052: **a ativacao nao cria
 * disponibilidade, apenas destaca a que ja existe**. Sem slot livre, a ativacao e
 * recusada com explicacao — se pudesse ser ativada sem vagas, o sinal deixava de
 * significar alguma coisa e o marketplace passava a mentir.
 */
import type { Db } from '@/db/client'
import { hasAvailability } from '@/core/availability/engine'
import { civilDateOf } from '@/core/time/zone'
import { loadScheduleSnapshot } from '@/server/availability/repository'

const MS_PER_HOUR = 3_600_000
/** RN-051: 1 a 6 horas, 3 por omissao. */
export const MIN_WINDOW_HOURS = 1
export const MAX_WINDOW_HOURS = 6
export const DEFAULT_WINDOW_HOURS = 3

/** RN-055: limite por plano, para nao desvalorizar o sinal. */
export const WEEKLY_LIMIT_FREE = 2

export class AvailableNowError extends Error {
  readonly code: string
  readonly detail: Record<string, unknown>
  constructor(code: string, message: string, detail: Record<string, unknown> = {}) {
    super(message)
    this.code = code
    this.detail = detail
    this.name = 'AvailableNowError'
  }
}

export interface ActivationResult {
  id: string
  startsAt: Date
  endsAt: Date
  activationsThisWeek: number
}

export async function activateAvailableNow(
  sql: Db,
  professionalId: string,
  hours = DEFAULT_WINDOW_HOURS,
  now = Date.now(),
): Promise<ActivationResult> {
  if (hours < MIN_WINDOW_HOURS || hours > MAX_WINDOW_HOURS) {
    throw new AvailableNowError('WINDOW_INVALID', 'A janela tem de ser entre 1 e 6 horas.')
  }

  const [professional] = await sql<{ timezone: string; status: string }[]>`
    SELECT timezone, status::text AS status FROM professionals WHERE id = ${professionalId}
  `
  if (!professional) throw new AvailableNowError('NOT_FOUND', 'Perfil nao encontrado.')
  if (professional.status !== 'active') {
    throw new AvailableNowError('NOT_ACTIVE', 'O perfil tem de estar ativo.')
  }

  // Ja ha uma janela a decorrer: ativar outra por cima nao acrescenta nada.
  const [existing] = await sql<{ id: string; ends_at: Date }[]>`
    SELECT id, ends_at FROM availability_windows
     WHERE professional_id = ${professionalId} AND ends_at > ${new Date(now)}
       AND ended_reason IS NULL
     LIMIT 1
  `
  if (existing) {
    throw new AvailableNowError('ALREADY_ACTIVE', 'Ja esta disponivel agora.', {
      until: existing.ends_at.toISOString(),
    })
  }

  // RN-055.
  const [count] = await sql<{ count: number }[]>`
    SELECT count(*)::int FROM availability_windows
     WHERE professional_id = ${professionalId} AND created_at > ${new Date(now - 7 * 24 * MS_PER_HOUR)}
  `
  const activationsThisWeek = count?.count ?? 0
  if (activationsThisWeek >= WEEKLY_LIMIT_FREE) {
    throw new AvailableNowError(
      'WEEKLY_LIMIT',
      'Ja usou as ativacoes desta semana no plano gratuito.',
      { limit: WEEKLY_LIMIT_FREE },
    )
  }

  // RN-052: a ativacao NAO cria disponibilidade. Sem slot livre na janela, recusa-se.
  const endsAt = now + hours * MS_PER_HOUR
  const today = civilDateOf(now, professional.timezone)
  const lastDay = civilDateOf(endsAt, professional.timezone)

  const snapshot = await loadScheduleSnapshot(sql, professionalId, today, lastDay)
  const availability = hasAvailability(snapshot, { from: today, to: lastDay }, { now })

  const withinWindow =
    availability.firstFreeAt !== null && availability.firstFreeAt < endsAt

  if (!withinWindow) {
    throw new AvailableNowError(
      'NO_FREE_SLOT',
      availability.firstFreeAt
        ? `Nao tem vagas nas proximas ${hours} horas. A proxima e mais tarde.`
        : 'Nao tem nenhuma vaga livre neste periodo.',
      { nextFreeAt: availability.firstFreeAt },
    )
  }

  const [created] = await sql<{ id: string; starts_at: Date; ends_at: Date }[]>`
    INSERT INTO availability_windows (professional_id, starts_at, ends_at)
    VALUES (${professionalId}, ${new Date(now)}, ${new Date(endsAt)})
    RETURNING id, starts_at, ends_at
  `

  return {
    id: created!.id,
    startsAt: created!.starts_at,
    endsAt: created!.ends_at,
    activationsThisWeek: activationsThisWeek + 1,
  }
}

export async function endAvailableNow(
  sql: Db,
  professionalId: string,
  reason: 'filled' | 'expired' | 'manual',
  now = Date.now(),
): Promise<void> {
  await sql`
    UPDATE availability_windows
       SET ended_reason = ${reason}::availability_window_end_reason,
           ends_at = LEAST(ends_at, ${new Date(now)})
     WHERE professional_id = ${professionalId} AND ends_at > ${new Date(now)}
       AND ended_reason IS NULL
  `
}

/** RN-054: a janela termina ao expirar. Corre com os restantes trabalhos periodicos. */
export async function expireAvailableNowWindows(sql: Db, now = Date.now()): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    UPDATE availability_windows SET ended_reason = 'expired'
     WHERE ends_at <= ${new Date(now)} AND ended_reason IS NULL
     RETURNING id
  `
  return rows.length
}

export interface AvailableNowState {
  active: boolean
  endsAt: Date | null
  activationsThisWeek: number
  remainingThisWeek: number
}

export async function loadAvailableNowState(
  sql: Db,
  professionalId: string,
  now = Date.now(),
): Promise<AvailableNowState> {
  const [current] = await sql<{ ends_at: Date }[]>`
    SELECT ends_at FROM availability_windows
     WHERE professional_id = ${professionalId} AND ends_at > ${new Date(now)}
       AND ended_reason IS NULL
     LIMIT 1
  `
  const [count] = await sql<{ count: number }[]>`
    SELECT count(*)::int FROM availability_windows
     WHERE professional_id = ${professionalId} AND created_at > ${new Date(now - 7 * 24 * MS_PER_HOUR)}
  `

  const used = count?.count ?? 0
  return {
    active: Boolean(current),
    endsAt: current?.ends_at ?? null,
    activationsThisWeek: used,
    remainingThisWeek: Math.max(0, WEEKLY_LIMIT_FREE - used),
  }
}
