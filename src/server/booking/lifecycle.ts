/**
 * Maquina de estados da marcacao (RN-060) e os trabalhos que a mantem honesta.
 *
 * Duas invariantes que o doc 09, 9.3 nao deixa falhar:
 *   - nenhum pedido fica preso em `requested` (RN-063);
 *   - nenhuma marcacao fica presa em `confirmed` depois de terminar (RN-087).
 *
 * Toda transicao gera um evento imutavel: e o que permite reconstituir qualquer caso
 * em suporte e o que torna um incidente de dupla marcacao explicavel (doc 11, R-04).
 */
import { asJson, type Db, type Queryable } from '@/db/client'
import { AvailabilityError } from '@/core/availability/errors'
import type { ActorType } from './create'

const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 3_600_000

export type AppointmentStatus =
  | 'requested'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled_by_client'
  | 'cancelled_by_professional'
  | 'declined'
  | 'no_show'
  | 'expired'

export type AppointmentEventType =
  | 'created'
  | 'approved'
  | 'declined'
  | 'expired'
  | 'cancelled'
  | 'rescheduled'
  | 'started'
  | 'completed'
  | 'no_show'
  | 'note_added'
  | 'reminder_sent'

/** Transicoes permitidas. Tudo o que nao esteja aqui e recusado. */
const ALLOWED: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  requested: ['confirmed', 'declined', 'expired', 'cancelled_by_client'],
  confirmed: ['in_progress', 'completed', 'cancelled_by_client', 'cancelled_by_professional', 'no_show'],
  in_progress: ['completed', 'no_show'],
  completed: [],
  cancelled_by_client: [],
  cancelled_by_professional: [],
  declined: [],
  no_show: [],
  expired: [],
}

export class TransitionError extends Error {
  readonly code = 'INVALID_TRANSITION'
  readonly httpStatus = 409
  constructor(from: AppointmentStatus, to: AppointmentStatus) {
    super(`Transicao invalida: ${from} -> ${to}`)
    this.name = 'TransitionError'
  }
}

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  return ALLOWED[from].includes(to)
}

interface AppointmentStateRow {
  id: string
  status: AppointmentStatus
  professional_id: string
  client_record_id: string
  starts_at: Date
  ends_at: Date
  total_cents: number
}

export interface TransitionInput {
  appointmentId: string
  to: AppointmentStatus
  actor: { type: ActorType; userId: string | null }
  eventType: AppointmentEventType
  reason?: string | null
  payload?: Record<string, unknown>
  now?: number
}

/**
 * Aplica uma transicao de estado e regista o evento, na mesma transacao.
 *
 * `SELECT ... FOR UPDATE` serializa transicoes concorrentes sobre a mesma marcacao:
 * uma expiracao a decorrer ao mesmo tempo que uma aprovacao tem de produzir um estado
 * final deterministico, nunca uma transicao dupla (doc 12, 12.14).
 */
export async function transition(sql: Db, input: TransitionInput): Promise<AppointmentStatus> {
  const now = input.now ?? Date.now()

  return sql.begin(async (tx) => {
    const [current] = await tx<AppointmentStateRow[]>`
      SELECT id, status, professional_id, client_record_id, starts_at, ends_at, total_cents
        FROM appointments
       WHERE id = ${input.appointmentId}
         FOR UPDATE
    `
    if (!current) throw new AvailabilityError('SLOT_INVALID', { appointmentId: input.appointmentId })
    if (!canTransition(current.status, input.to)) {
      throw new TransitionError(current.status, input.to)
    }

    assertTimingRules(current, input, now)

    await tx`
      UPDATE appointments
         SET status = ${input.to}::appointment_status,
             cancelled_at = ${isCancellation(input.to) ? new Date(now) : null},
             cancelled_by = ${isCancellation(input.to) ? input.actor.type : null}::actor_type,
             cancellation_reason = ${isCancellation(input.to) || input.to === 'declined' ? (input.reason ?? null) : null},
             completed_at = ${input.to === 'completed' ? new Date(now) : null},
             updated_at = now()
       WHERE id = ${current.id}
    `

    await tx`
      INSERT INTO appointment_events
        (appointment_id, type, from_status, to_status, actor_type, actor_user_id, payload)
      VALUES (
        ${current.id}, ${input.eventType}::appointment_event_type,
        ${current.status}::appointment_status, ${input.to}::appointment_status,
        ${input.actor.type}::actor_type, ${input.actor.userId},
        ${tx.json(asJson({ ...(input.payload ?? {}), reason: input.reason ?? null }))}
      )
    `

    await refreshClientStats(tx, current.client_record_id)
    return input.to
  }) as Promise<AppointmentStatus>
}

function isCancellation(status: AppointmentStatus): boolean {
  return status === 'cancelled_by_client' || status === 'cancelled_by_professional'
}

function assertTimingRules(current: AppointmentStateRow, input: TransitionInput, now: number): void {
  // RN-086: no_show so entre 15 min apos o inicio e 48 h depois.
  if (input.to === 'no_show') {
    const opens = current.starts_at.getTime() + 15 * MS_PER_MINUTE
    const closes = current.starts_at.getTime() + 48 * MS_PER_HOUR
    if (now < opens || now > closes) {
      throw new AvailabilityError('SLOT_INVALID', { reason: 'fora_da_janela_de_no_show' })
    }
  }

  // RN-065: recusar exige motivo, que segue para o cliente.
  if (input.to === 'declined' && !input.reason) {
    throw new AvailabilityError('SLOT_INVALID', { reason: 'motivo_obrigatorio' })
  }
}

/**
 * Estatisticas da ficha de cliente (US-070): total, gasto, ultimo, proximo,
 * cancelamentos e no-shows. Derivadas, nunca introduzidas a mao (doc 05, 5.4).
 */
export async function refreshClientStats(tx: Queryable, clientRecordId: string): Promise<void> {
  await tx`
    UPDATE client_records cr
       SET stats = sub.stats, updated_at = now()
      FROM (
        SELECT
          jsonb_build_object(
            'total_appointments', count(*) FILTER (WHERE status = 'completed'),
            'total_spent_cents', COALESCE(sum(total_cents) FILTER (WHERE status = 'completed'), 0),
            'last_at', max(starts_at) FILTER (WHERE status = 'completed'),
            'next_at', min(starts_at) FILTER (WHERE status IN ('requested', 'confirmed', 'in_progress') AND starts_at >= now()),
            'cancellations', count(*) FILTER (WHERE status IN ('cancelled_by_client', 'cancelled_by_professional')),
            'no_shows', count(*) FILTER (WHERE status = 'no_show')
          ) AS stats
        FROM appointments
        WHERE client_record_id = ${clientRecordId}
      ) sub
     WHERE cr.id = ${clientRecordId}
  `
}

/**
 * RN-063: pedidos expiram no menor entre 24 h e o momento em que faltam
 * `min_notice_minutes` para o inicio. Ao expirar, o slot e libertado.
 *
 * O prazo ja foi calculado na criacao; este trabalho apenas o faz cumprir.
 */
export async function expireStaleRequests(sql: Db, now = Date.now()): Promise<string[]> {
  const expired = await sql<{ id: string; client_record_id: string }[]>`
    UPDATE appointments
       SET status = 'expired', updated_at = now()
     WHERE status = 'requested'
       AND approval_deadline_at IS NOT NULL
       AND approval_deadline_at <= ${new Date(now)}
     RETURNING id, client_record_id
  `

  for (const row of expired) {
    await sql`
      INSERT INTO appointment_events (appointment_id, type, from_status, to_status, actor_type, payload)
      VALUES (${row.id}, 'expired', 'requested', 'expired', 'system', '{}')
    `
    await refreshClientStats(sql, row.client_record_id)
  }

  return expired.map((r) => r.id)
}

/**
 * RN-087: marcacoes confirmadas ou em curso cujo fim passou ha mais de 24 h sem acao
 * passam a concluidas. Sem isto a agenda enche-se de estados presos e as estatisticas
 * do profissional deixam de significar alguma coisa.
 */
export async function autoCompleteFinished(sql: Db, now = Date.now()): Promise<string[]> {
  const completed = await sql<{ id: string; client_record_id: string }[]>`
    UPDATE appointments
       SET status = 'completed', completed_at = now(), updated_at = now()
     WHERE status IN ('confirmed', 'in_progress')
       AND ends_at <= ${new Date(now - 24 * MS_PER_HOUR)}
     RETURNING id, client_record_id
  `

  for (const row of completed) {
    await sql`
      INSERT INTO appointment_events (appointment_id, type, to_status, actor_type, payload)
      VALUES (${row.id}, 'completed', 'completed', 'system', ${sql.json(asJson({ auto: true }))})
    `
    await refreshClientStats(sql, row.client_record_id)
  }

  return completed.map((r) => r.id)
}
