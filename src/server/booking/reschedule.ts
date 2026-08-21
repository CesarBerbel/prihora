/**
 * Remarcacao (RN-082, RN-083 · doc 12, 12.11).
 *
 * Ordem deliberada: **criar antes de cancelar**. Se a criacao falhar, a marcacao
 * original permanece intacta. Cancelar primeiro deixaria o cliente sem nada em caso
 * de colisao — que e exatamente o momento em que ele mais precisa de a manter.
 */
import { asJson, type Db } from '@/db/client'
import { AvailabilityError } from '@/core/availability/errors'
import type { ServiceMode } from '@/core/availability/types'
import { createBookingWithin, type ActorType, type CreatedBooking } from './create'

export interface RescheduleInput {
  appointmentId: string
  /** Novo inicio do servico, em milissegundos UTC. */
  startsAt: number
  requestKey: string
  actor: { type: ActorType; userId: string | null }
  reason?: string | null
  /** Novo servico, se o cliente aproveitar para mudar. Por omissao mantem-se. */
  serviceId?: string
  mode?: ServiceMode
  now?: number
}

interface OriginalRow {
  id: string
  professional_id: string
  service_id: string | null
  location_id: string | null
  client_user_id: string | null
  client_record_id: string
  mode: ServiceMode
  status: string
  source: 'marketplace' | 'direct_link' | 'manual' | 'repeat'
  reschedule_count: number
  client_address: Record<string, unknown> | null
  notes_client: string | null
}

export async function rescheduleBooking(sql: Db, input: RescheduleInput): Promise<CreatedBooking> {
  const now = input.now ?? Date.now()

  return sql.begin(async (tx) => {
    const [original] = await tx<OriginalRow[]>`
      SELECT id, professional_id, service_id, location_id, client_user_id, client_record_id,
             mode, status::text AS status, source, reschedule_count, client_address, notes_client
        FROM appointments
       WHERE id = ${input.appointmentId}
         FOR UPDATE
    `
    if (!original) throw new AvailabilityError('SLOT_INVALID', { appointmentId: input.appointmentId })
    if (!['requested', 'confirmed'].includes(original.status)) {
      throw new AvailabilityError('SLOT_INVALID', { reason: 'estado_nao_remarcavel', status: original.status })
    }
    // RN-083: no maximo 2 remarcacoes; depois, cancelar e criar nova.
    if (original.reschedule_count >= 2) {
      throw new AvailabilityError('SLOT_INVALID', { reason: 'limite_de_remarcacoes' })
    }

    // Serializa com as reservas concorrentes do mesmo profissional.
    await tx`SELECT pg_advisory_xact_lock(hashtext(${original.professional_id}))`

    const serviceId = input.serviceId ?? original.service_id
    if (!serviceId) throw new AvailabilityError('SERVICE_UNAVAILABLE', {})

    const cancelledStatus =
      input.actor.type === 'professional' ? 'cancelled_by_professional' : 'cancelled_by_client'

    // 1. Libertar a agenda da marcacao original.
    //
    // O doc 12, 12.11 mostra a insercao antes do cancelamento, com o argumento de que
    // uma criacao falhada nao pode deixar o cliente sem nada. Esse argumento e
    // integralmente satisfeito pela transacao: se o passo 2 falhar, o rollback repoe a
    // original intacta (verificado em testes). A ordem inversa e necessaria porque a
    // restricao de exclusao compara intervalos de OCUPACAO: remarcar para um horario
    // adjacente ao atual sobrepoe o buffer da propria marcacao, e o insert seria
    // recusado por um conflito consigo mesma. O bloqueio consultivo acima garante que
    // nenhuma reserva concorrente ve a agenda neste estado intermedio.
    await tx`
      UPDATE appointments
         SET status = ${cancelledStatus}::appointment_status,
             cancelled_at = ${new Date(now)},
             cancelled_by = ${input.actor.type}::actor_type,
             cancellation_reason = ${input.reason ?? 'Remarcada'},
             updated_at = now()
       WHERE id = ${original.id}
    `

    // 2. Criar. Se falhar, toda a transacao e revertida e a original sobrevive (RN-082).
    const created = await createBookingWithin(tx, {
      professionalId: original.professional_id,
      serviceId,
      startsAt: input.startsAt,
      mode: input.mode ?? original.mode,
      source: original.source,
      requestKey: input.requestKey,
      actor: input.actor,
      client: { userId: original.client_user_id, recordId: original.client_record_id },
      locationId: original.location_id,
      clientAddress: original.client_address,
      notesClient: original.notes_client,
      rescheduledFromId: original.id,
      ignoreAppointmentId: original.id,
      now,
    })

    await tx`
      UPDATE appointments
         SET reschedule_count = ${original.reschedule_count + 1}
       WHERE id = ${created.id}
    `

    await tx`
      INSERT INTO appointment_events
        (appointment_id, type, from_status, to_status, actor_type, actor_user_id, payload)
      VALUES (
        ${original.id}, 'rescheduled', ${original.status}::appointment_status,
        ${cancelledStatus}::appointment_status, ${input.actor.type}::actor_type,
        ${input.actor.userId}, ${tx.json(asJson({ new_appointment_id: created.id, new_code: created.code }))}
      )
    `

    return created
  }) as Promise<CreatedBooking>
}
