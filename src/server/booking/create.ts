/**
 * Criacao atomica de marcacao (RN-070, doc 12, 12.11).
 *
 * Tres mecanismos em simultaneo, e nao por redundancia desnecessaria:
 *   1. chave de idempotencia  — duplo clique, retentativa de rede, reenvio de formulario;
 *   2. bloqueio consultivo    — corrida entre revalidacao e insercao (check-then-act);
 *   3. restricao de exclusao  — qualquer caminho de escrita que esqueca os anteriores.
 *
 * A restricao de exclusao e a unica garantia que sobrevive a um programador distraido
 * dentro de dois anos. `getSlots` e uma sugestao; a autoridade e a revalidacao aqui,
 * com dados lidos DENTRO da transacao — nunca de cache, nunca do que o cliente enviou.
 */
import { asJson, type Db, type Queryable } from '@/db/client'
import { checkSlot } from '@/core/availability/engine'
import { AvailabilityError } from '@/core/availability/errors'
import { resolveEffectiveParams } from '@/core/availability/params'
import type { ServiceMode } from '@/core/availability/types'
import { civilDateOf } from '@/core/time/zone'
import { loadAvailabilitySnapshot } from '../availability/repository'
import { generateAppointmentCode } from './code'

const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 3_600_000

export type AppointmentSource = 'marketplace' | 'direct_link' | 'manual' | 'repeat'
export type ActorType = 'client' | 'professional' | 'staff' | 'system'

export interface BookingClientInput {
  /** Conta Prihora do cliente, quando existe. */
  userId?: string | null
  /** Ficha ja existente na base do profissional. */
  recordId?: string | null
  name?: string
  phone?: string | null
  email?: string | null
}

export interface CreateBookingInput {
  professionalId: string
  serviceId: string
  /** Inicio do servico, em milissegundos UTC. */
  startsAt: number
  mode: ServiceMode
  source: AppointmentSource
  /** Uma por tentativa de reserva, gerada pelo cliente (doc 12, 12.11). */
  requestKey: string
  actor: { type: ActorType; userId: string | null }
  client: BookingClientInput
  notesClient?: string | null
  notesProfessional?: string | null
  locationId?: string | null
  clientAddress?: Record<string, unknown> | null
  clientGeo?: { lat: number; lng: number } | null
  /**
   * `strict`  — reserva pelo cliente: RN-040 na integra.
   * `manual`  — marcacao criada pelo profissional: o horario de trabalho restringe o
   *             que e *oferecido*, nao o que pode *existir* (RN-057).
   */
  validation?: 'strict' | 'manual'
  /**
   * Encaixe deliberado (US-061): dispensa os buffers desta marcacao para caber num
   * intervalo apertado. A sobreposicao do proprio atendimento continua impossivel —
   * a restricao de exclusao nunca e contornavel, sob nenhuma confirmacao.
   */
  force?: boolean
  rescheduledFromId?: string | null
  /**
   * Remove uma marcacao dos obstaculos da revalidacao. Usado pela remarcacao para que
   * a propria marcacao nao bloqueie o novo horario (caso-limite 13 do doc 12, 12.13).
   */
  ignoreAppointmentId?: string | null
  now?: number
}

export interface CreatedBooking {
  id: string
  code: string
  status: 'requested' | 'confirmed' | 'completed'
  startsAt: Date
  endsAt: Date
  blockedStartsAt: Date
  blockedEndsAt: Date
  priceCents: number
  travelFeeCents: number
  totalCents: number
  approvalDeadlineAt: Date | null
  /** Verdadeiro quando a chave de idempotencia ja tinha criado esta marcacao. */
  idempotentReplay: boolean
}

/** Marcacoes que ocupam agenda (RN-041) e contam para os limites anti-abuso. */
const ACTIVE_STATUSES = ['requested', 'confirmed', 'in_progress'] as const

export async function createBooking(sql: Db, input: CreateBookingInput): Promise<CreatedBooking> {
  return sql.begin(async (tx) => createBookingWithin(tx, input)) as Promise<CreatedBooking>
}

/**
 * O corpo da reserva, ja dentro de uma transacao aberta.
 *
 * Exposto separadamente porque a remarcacao precisa de criar a nova marcacao e cancelar
 * a antiga no mesmo commit (RN-082): se a criacao falhar, a original fica intacta.
 */
export async function createBookingWithin(
  tx: Queryable,
  input: CreateBookingInput,
): Promise<CreatedBooking> {
  const now = input.now ?? Date.now()
  const validation = input.validation ?? 'strict'

  {
    // 1. Idempotencia: a mesma chave nunca cria duas marcacoes.
    const inserted = await tx<{ id: string }[]>`
      INSERT INTO booking_requests (request_key, client_user_id)
      VALUES (${input.requestKey}, ${input.client.userId ?? null})
      ON CONFLICT (request_key) DO NOTHING
      RETURNING id
    `

    if (inserted.length === 0) {
      const existing = await loadByRequestKey(tx, input.requestKey)
      if (existing) return existing
      // A chave existe mas ainda sem marcacao: outra tentativa esta a decorrer.
      throw new AvailabilityError('DUPLICATE_BOOKING', { requestKey: input.requestKey })
    }

    // 2. Bloqueio consultivo por profissional: serializa reservas concorrentes do
    //    mesmo profissional sem bloquear os restantes.
    await tx`SELECT pg_advisory_xact_lock(hashtext(${input.professionalId}))`

    // 3. Revalidacao completa com dados lidos dentro da transacao.
    const date = await resolveDate(tx, input)
    const snapshot = await loadAvailabilitySnapshot(
      tx,
      input.professionalId,
      input.serviceId,
      date,
      date,
    )

    const params = resolveEffectiveParams(snapshot)
    const buffers = input.force
      ? { bufferBeforeMin: 0, bufferAfterMin: 0 }
      : { bufferBeforeMin: params.bufferBeforeMin, bufferAfterMin: params.bufferAfterMin }
    const effective = { ...params, ...buffers }

    if (validation === 'strict') {
      checkSlot(snapshot, input.startsAt, input.mode, {
        now,
        clientGeo: input.clientGeo ?? null,
        clientAddressKey: addressKeyOf(input),
        clientUserId: input.client.userId ?? null,
        ignoreAppointmentId: input.ignoreAppointmentId ?? null,
      })
    } else {
      assertManualBookingIsSane(snapshot, input, now)
    }

    const startsAt = input.startsAt
    const endsAt = startsAt + effective.durationMin * MS_PER_MINUTE
    const blockedStartsAt = startsAt - effective.bufferBeforeMin * MS_PER_MINUTE
    const blockedEndsAt = endsAt + effective.bufferAfterMin * MS_PER_MINUTE

    const clientRecordId = await resolveClientRecord(tx, input)
    await assertClientLimits(tx, input, { startsAt, endsAt }, clientRecordId)

    const status = resolveInitialStatus(input, snapshot, now)
    const priceCents = effective.priceCents ?? 0
    const travelFeeCents =
      input.mode === 'at_client_home' ? (effective.travelFeeCents ?? 0) : 0

    // RN-063: expira no menor entre 24 h e o momento em que faltam min_notice para o inicio.
    const approvalDeadline =
      status === 'requested'
        ? new Date(
            Math.min(
              now + 24 * MS_PER_HOUR,
              startsAt - snapshot.professional.minNoticeMinutes * MS_PER_MINUTE,
            ),
          )
        : null

    // RN-066: o snapshot e imutavel e e o que manda depois de criada (RN-027).
    const snapshotJson = {
      service_name: await serviceName(tx, input.serviceId),
      duration_min: effective.durationMin,
      price_cents: priceCents,
      travel_fee_cents: travelFeeCents,
      currency: 'EUR',
      cancellation_window_hours: await cancellationWindow(tx, input.professionalId),
      buffer_before_min: effective.bufferBeforeMin,
      buffer_after_min: effective.bufferAfterMin,
      mode: input.mode,
    }

    // Encaixe deliberado: apara os buffers vizinhos estritamente o necessario.
    // O atendimento de ninguem e tocado — se os servicos se sobrepuserem mesmo,
    // a restricao de exclusao recusa e o encaixe nao acontece.
    if (input.force) {
      await trimNeighbouringBuffers(tx, input.professionalId, {
        blocked: { from: blockedStartsAt, to: blockedEndsAt },
        service: { from: startsAt, to: endsAt },
      })
    }

    // 4. Insercao. A restricao de exclusao e a ultima linha de defesa.
    let created: AppointmentRow
    try {
      created = await insertAppointment(tx, {
        input,
        status,
        clientRecordId,
        startsAt,
        endsAt,
        blockedStartsAt,
        blockedEndsAt,
        priceCents,
        travelFeeCents,
        approvalDeadline,
        snapshotJson,
      })
    } catch (error) {
      // SQLSTATE 23P01: exclusion_violation. Traduz-se em SLOT_TAKEN, nunca num 500.
      if (isExclusionViolation(error)) {
        throw new AvailabilityError('SLOT_TAKEN', { start: new Date(startsAt).toISOString() })
      }
      throw error
    }

    await tx`
      UPDATE booking_requests SET appointment_id = ${created.id}
       WHERE request_key = ${input.requestKey}
    `

    await tx`
      INSERT INTO appointment_events (appointment_id, type, to_status, actor_type, actor_user_id, payload)
      VALUES (
        ${created.id}, 'created', ${status}::appointment_status,
        ${input.actor.type}::actor_type, ${input.actor.userId},
        ${tx.json(asJson({ source: input.source, mode: input.mode, forced: Boolean(input.force) }))}
      )
    `

    return {
      id: created.id,
      code: created.code,
      status,
      startsAt: created.starts_at,
      endsAt: created.ends_at,
      blockedStartsAt: created.blocked_starts_at,
      blockedEndsAt: created.blocked_ends_at,
      priceCents,
      travelFeeCents,
      totalCents: priceCents + travelFeeCents,
      approvalDeadlineAt: approvalDeadline,
      idempotentReplay: false,
    }
  }
}

interface AppointmentRow {
  id: string
  code: string
  starts_at: Date
  ends_at: Date
  blocked_starts_at: Date
  blocked_ends_at: Date
}

async function insertAppointment(
  tx: Queryable,
  args: {
    input: CreateBookingInput
    status: string
    clientRecordId: string
    startsAt: number
    endsAt: number
    blockedStartsAt: number
    blockedEndsAt: number
    priceCents: number
    travelFeeCents: number
    approvalDeadline: Date | null
    snapshotJson: Record<string, unknown>
  },
): Promise<AppointmentRow> {
  const { input } = args
  const [row] = await tx<AppointmentRow[]>`
    INSERT INTO appointments (
      code, professional_id, location_id, service_id, client_user_id, client_record_id,
      starts_at, ends_at, blocked_starts_at, blocked_ends_at,
      status, source, mode, client_address, snapshot,
      price_cents, travel_fee_cents, total_cents,
      notes_client, notes_professional, approval_deadline_at, rescheduled_from_id
    ) VALUES (
      ${generateAppointmentCode()}, ${input.professionalId}, ${input.locationId ?? null},
      ${input.serviceId}, ${input.client.userId ?? null}, ${args.clientRecordId},
      ${new Date(args.startsAt)}, ${new Date(args.endsAt)},
      ${new Date(args.blockedStartsAt)}, ${new Date(args.blockedEndsAt)},
      ${args.status}::appointment_status, ${input.source}::appointment_source,
      ${input.mode}::service_mode, ${input.clientAddress ? tx.json(asJson(input.clientAddress)) : null},
      ${tx.json(asJson(args.snapshotJson))},
      ${args.priceCents}, ${args.travelFeeCents}, ${args.priceCents + args.travelFeeCents},
      ${input.notesClient ?? null}, ${input.notesProfessional ?? null},
      ${args.approvalDeadline}, ${input.rescheduledFromId ?? null}
    )
    RETURNING id, code, starts_at, ends_at, blocked_starts_at, blocked_ends_at
  `
  return row!
}

/**
 * Reduz o buffer das marcacoes vizinhas ate a fronteira do seu proprio atendimento.
 *
 * So mexe em buffers: a condicao `ends_at <= novo inicio de servico` garante que o
 * atendimento do vizinho ja terminou antes de o novo comecar. Fica registado como
 * evento em cada marcacao afetada — o profissional consentiu, mas tem de ficar escrito.
 */
async function trimNeighbouringBuffers(
  tx: Queryable,
  professionalId: string,
  incoming: { blocked: { from: number; to: number }; service: { from: number; to: number } },
): Promise<void> {
  const trailing = await tx<{ id: string }[]>`
    UPDATE appointments
       SET blocked_ends_at = GREATEST(ends_at, ${new Date(incoming.blocked.from)}),
           updated_at = now()
     WHERE professional_id = ${professionalId}
       AND status::text = ANY (${[...ACTIVE_STATUSES]})
       AND ends_at <= ${new Date(incoming.service.from)}
       AND blocked_ends_at > ${new Date(incoming.blocked.from)}
     RETURNING id
  `

  const leading = await tx<{ id: string }[]>`
    UPDATE appointments
       SET blocked_starts_at = LEAST(starts_at, ${new Date(incoming.blocked.to)}),
           updated_at = now()
     WHERE professional_id = ${professionalId}
       AND status::text = ANY (${[...ACTIVE_STATUSES]})
       AND starts_at >= ${new Date(incoming.service.to)}
       AND blocked_starts_at < ${new Date(incoming.blocked.to)}
     RETURNING id
  `

  for (const row of [...trailing, ...leading]) {
    await tx`
      INSERT INTO appointment_events (appointment_id, type, actor_type, payload)
      VALUES (${row.id}, 'note_added', 'professional',
              ${tx.json(asJson({ buffer_trimmed_for_encaixe: true }))})
    `
  }
}

function isExclusionViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23P01'
}

async function loadByRequestKey(tx: Queryable, requestKey: string): Promise<CreatedBooking | null> {
  const [row] = await tx<
    (AppointmentRow & {
      status: CreatedBooking['status']
      price_cents: number
      travel_fee_cents: number
      total_cents: number
      approval_deadline_at: Date | null
    })[]
  >`
    SELECT a.id, a.code, a.status, a.starts_at, a.ends_at,
           a.blocked_starts_at, a.blocked_ends_at,
           a.price_cents, a.travel_fee_cents, a.total_cents, a.approval_deadline_at
      FROM booking_requests br
      JOIN appointments a ON a.id = br.appointment_id
     WHERE br.request_key = ${requestKey}
  `
  if (!row) return null

  return {
    id: row.id,
    code: row.code,
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    blockedStartsAt: row.blocked_starts_at,
    blockedEndsAt: row.blocked_ends_at,
    priceCents: row.price_cents,
    travelFeeCents: row.travel_fee_cents,
    totalCents: row.total_cents,
    approvalDeadlineAt: row.approval_deadline_at,
    idempotentReplay: true,
  }
}

async function resolveDate(tx: Queryable, input: CreateBookingInput): Promise<string> {
  const [row] = await tx<{ timezone: string }[]>`
    SELECT timezone FROM professionals WHERE id = ${input.professionalId}
  `
  if (!row) throw new AvailabilityError('PROFESSIONAL_UNAVAILABLE', { id: input.professionalId })
  return civilDateOf(input.startsAt, row.timezone)
}

async function serviceName(tx: Queryable, serviceId: string): Promise<string> {
  const [row] = await tx<{ name: string }[]>`SELECT name FROM services WHERE id = ${serviceId}`
  return row?.name ?? 'Servico'
}

async function cancellationWindow(tx: Queryable, professionalId: string): Promise<number> {
  const [row] = await tx<{ cancellation_window_hours: number }[]>`
    SELECT cancellation_window_hours FROM professionals WHERE id = ${professionalId}
  `
  return row?.cancellation_window_hours ?? 12
}

/** RN-062, RN-023, RN-068. */
function resolveInitialStatus(
  input: CreateBookingInput,
  snapshot: Awaited<ReturnType<typeof loadAvailabilitySnapshot>>,
  now: number,
): 'requested' | 'confirmed' | 'completed' {
  // RN-068: o profissional pode registar retroativamente, ja concluido.
  if (input.validation === 'manual' && input.startsAt < now) return 'completed'
  // Marcacao criada pelo profissional nao precisa da sua propria aprovacao.
  if (input.validation === 'manual') return 'confirmed'

  const params = resolveEffectiveParams(snapshot)
  return params.bookingMode === 'approval' ? 'requested' : 'confirmed'
}

function addressKeyOf(input: CreateBookingInput): string | null {
  if (input.mode !== 'at_client_home') return input.locationId ?? null
  const key = input.clientAddress?.['key']
  return typeof key === 'string' ? key : null
}

/**
 * Marcacao manual: o horario de trabalho nao a invalida (RN-057), mas continua a valer
 * tudo o que protege a coerencia da agenda e do cliente.
 */
function assertManualBookingIsSane(
  snapshot: Awaited<ReturnType<typeof loadAvailabilitySnapshot>>,
  input: CreateBookingInput,
  now: number,
): void {
  if (!snapshot.service.active) {
    throw new AvailabilityError('SERVICE_UNAVAILABLE', { serviceId: input.serviceId })
  }
  if (!snapshot.service.modes.includes(input.mode)) {
    throw new AvailabilityError('MODE_NOT_SUPPORTED', { mode: input.mode })
  }
  // RN-068: registo retroativo ate 90 dias.
  if (input.startsAt < now - 90 * 24 * MS_PER_HOUR) {
    throw new AvailabilityError('SLOT_INVALID', { reason: 'retroativo_alem_de_90_dias' })
  }
}

/** RN-073 e RN-074. */
async function assertClientLimits(
  tx: Queryable,
  input: CreateBookingInput,
  window: { startsAt: number; endsAt: number },
  clientRecordId: string,
): Promise<void> {
  // Uma marcacao criada pelo profissional na sua propria agenda nao passa por aqui:
  // o limite anti-abuso protege contra clientes, nao contra o dono da agenda.
  if (input.validation === 'manual') return

  // RN-073: o mesmo cliente nao pode ter duas marcacoes sobrepostas com o mesmo profissional.
  const [conflict] = await tx<{ code: string }[]>`
    SELECT code FROM appointments
     WHERE professional_id = ${input.professionalId}
       AND client_record_id = ${clientRecordId}
       AND status::text = ANY (${[...ACTIVE_STATUSES]})
       AND tstzrange(starts_at, ends_at) && tstzrange(${new Date(window.startsAt)}, ${new Date(window.endsAt)})
     LIMIT 1
  `
  if (conflict) throw new AvailabilityError('DUPLICATE_BOOKING', { code: conflict.code })

  if (!input.client.userId) return

  // RN-074: maximo 5 ativas por cliente por profissional e 20 no total.
  const [counts] = await tx<{ with_professional: number; total: number }[]>`
    SELECT
      count(*) FILTER (WHERE professional_id = ${input.professionalId})::int AS with_professional,
      count(*)::int AS total
    FROM appointments
    WHERE client_user_id = ${input.client.userId}
      AND status::text = ANY (${[...ACTIVE_STATUSES]})
      AND starts_at >= now()
  `
  if (counts && (counts.with_professional >= 5 || counts.total >= 20)) {
    // A mensagem nao revela o limite exato.
    throw new AvailabilityError('BOOKING_LIMIT_REACHED')
  }
}

/**
 * Ficha do cliente na base do profissional.
 *
 * A marcacao tem sempre uma (doc 05): e o que permite historico e estatisticas mesmo
 * quando o cliente nunca criou conta Prihora (US-061, cliente novo em linha).
 */
async function resolveClientRecord(tx: Queryable, input: CreateBookingInput): Promise<string> {
  if (input.client.recordId) return input.client.recordId

  const { userId, phone, email, name } = input.client

  if (userId) {
    const [existing] = await tx<{ id: string }[]>`
      SELECT id FROM client_records
       WHERE professional_id = ${input.professionalId} AND user_id = ${userId}
       LIMIT 1
    `
    if (existing) return existing.id
  }

  if (phone) {
    const [existing] = await tx<{ id: string }[]>`
      SELECT id FROM client_records
       WHERE professional_id = ${input.professionalId} AND phone = ${phone}
       LIMIT 1
    `
    if (existing) return existing.id
  }

  if (email) {
    const [existing] = await tx<{ id: string }[]>`
      SELECT id FROM client_records
       WHERE professional_id = ${input.professionalId} AND email = ${email}
       LIMIT 1
    `
    if (existing) return existing.id
  }

  const [created] = await tx<{ id: string }[]>`
    INSERT INTO client_records (professional_id, user_id, name, phone, email, source)
    VALUES (
      ${input.professionalId}, ${userId ?? null}, ${name ?? 'Cliente'},
      ${phone ?? null}, ${email ?? null},
      ${input.validation === 'manual' ? 'manual' : 'booking'}::client_record_source
    )
    RETURNING id
  `
  return created!.id
}
