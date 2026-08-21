'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { Route } from 'next'
import { db } from '@/db/client'
import { requireUser } from '@/server/auth/current'
import { isAvailabilityError } from '@/core/availability/errors'
import { transition } from '@/server/booking/lifecycle'
import { rescheduleBooking } from '@/server/booking/reschedule'
import {
  cancellationTerms,
  loadClientAppointment,
} from '@/server/booking/client-queries'
import { notifyAboutAppointment } from '@/server/notifications/send'
import { civilDateOf } from '@/core/time/zone'

export interface ClientActionResult {
  ok: boolean
  message?: string
}

/**
 * US-030 — cancelar.
 *
 * Dentro da janela e livre; fora dela continua a ser possivel (RN-081, nao ha retencao
 * de valor no MVP), mas fica marcado como tardio no evento — e e isso que alimenta as
 * estatisticas do cliente e, mais tarde, a exigencia de aprovacao de RN-074.
 */
export async function cancelAppointment(
  _prev: ClientActionResult,
  form: FormData,
): Promise<ClientActionResult> {
  const user = await requireUser('/marcacoes')
  const code = String(form.get('codigo'))
  const reason = String(form.get('motivo') ?? '').slice(0, 500) || null

  const sql = db()
  const appointment = await loadClientAppointment(sql, user.id, code)
  if (!appointment) return { ok: false, message: 'Marcacao nao encontrada.' }

  const terms = cancellationTerms(appointment)
  if (!terms.canCancel) {
    return { ok: false, message: 'Esta marcacao ja nao pode ser cancelada.' }
  }

  try {
    await transition(sql, {
      appointmentId: appointment.id,
      to: 'cancelled_by_client',
      actor: { type: 'client', userId: user.id },
      eventType: 'cancelled',
      reason,
      payload: {
        late: !terms.withinFreeWindow,
        hours_before: Math.round(terms.hoursUntilStart * 10) / 10,
        free_window_hours: appointment.cancellationWindowHours,
      },
    })
  } catch (error) {
    if (isAvailabilityError(error)) return { ok: false, message: error.message }
    if (error instanceof Error && 'code' in error && error.code === 'INVALID_TRANSITION') {
      return { ok: false, message: 'Esta marcacao ja mudou de estado entretanto.' }
    }
    throw error
  }

  // RN-130 e RN-131: os dois lados sao notificados; o profissional precisa de saber
  // que o horario voltou a ficar livre.
  await notifyAboutAppointment(sql, {
    appointmentId: appointment.id,
    template: 'professional_booking_cancelled',
    audience: 'professional',
    reason,
  })

  revalidatePath('/marcacoes')
  revalidatePath(`/marcacoes/${code}`)
  return {
    ok: true,
    message: terms.withinFreeWindow
      ? 'Marcacao cancelada. O horario voltou a ficar disponivel.'
      : 'Marcacao cancelada. Por ser em cima da hora, fica registada como cancelamento tardio.',
  }
}

/**
 * US-031 — remarcar.
 *
 * Cria e cancela na mesma transacao (RN-082). Se o novo horario falhar, a marcacao
 * original mantem-se e o cliente volta a escolha de hora com os horarios atualizados.
 */
export async function rescheduleAppointment(
  _prev: ClientActionResult,
  form: FormData,
): Promise<ClientActionResult> {
  const user = await requireUser('/marcacoes')
  const code = String(form.get('codigo'))
  const startsAtIso = String(form.get('inicio'))
  const requestKey = String(form.get('chave'))

  const startsAt = Date.parse(startsAtIso)
  if (Number.isNaN(startsAt)) return { ok: false, message: 'Horario invalido.' }

  const sql = db()
  const appointment = await loadClientAppointment(sql, user.id, code)
  if (!appointment) return { ok: false, message: 'Marcacao nao encontrada.' }

  const terms = cancellationTerms(appointment)
  if (!terms.canReschedule) {
    // RN-083: passadas duas remarcacoes, sugere-se cancelar e criar nova.
    return {
      ok: false,
      message:
        appointment.rescheduleCount >= 2
          ? 'Ja remarcou esta marcacao duas vezes. Cancele e crie uma nova.'
          : 'Esta marcacao ja nao pode ser remarcada.',
    }
  }

  let newCode: string
  try {
    const moved = await rescheduleBooking(sql, {
      appointmentId: appointment.id,
      startsAt,
      requestKey,
      actor: { type: 'client', userId: user.id },
      reason: 'Remarcada pela cliente',
    })
    newCode = moved.code

    await Promise.allSettled([
      notifyAboutAppointment(sql, {
        appointmentId: moved.id,
        template: 'client_booking_rescheduled',
        audience: 'client',
      }),
      notifyAboutAppointment(sql, {
        appointmentId: moved.id,
        template: 'professional_booking_rescheduled',
        audience: 'professional',
      }),
    ])
  } catch (error) {
    if (isAvailabilityError(error)) {
      if (error.code === 'SLOT_TAKEN' || error.code === 'SLOT_INVALID') {
        const day = civilDateOf(startsAt, appointment.timezone)
        redirect(`/marcacoes/${code}/alterar?de=${day}&erro=${error.code}` as Route)
      }
      return { ok: false, message: error.message }
    }
    throw error
  }

  redirect(`/marcacoes/${newCode}?remarcada=1` as Route)
}

/** M4.6 e US-032: repetir um servico ja feito leva direto a escolha de hora. */
export async function markNotificationsRead(): Promise<void> {
  const user = await requireUser('/marcacoes')
  await db()`
    UPDATE notifications SET read_at = now()
     WHERE user_id = ${user.id} AND channel = 'in_app' AND read_at IS NULL
  `
  revalidatePath('/marcacoes')
}
