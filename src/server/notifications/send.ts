/**
 * Envio e registo de notificacoes transacionais (RN-130 a RN-135).
 *
 * Duas coisas que este modulo garante:
 *
 *   1. **Toda notificacao fica registada** (RN-135): destinatario, canal, template e
 *      estado de entrega. E o que permite responder a "nunca recebi nada" com um facto.
 *      O mesmo registo e a caixa de entrada in-app, que RN-132 exige no MVP.
 *
 *   2. **Uma falha de envio nunca desfaz uma marcacao.** As notificacoes saem depois do
 *      commit e os erros ficam gravados na linha, nao propagados. Uma reserva valida
 *      que rebentasse porque o servidor de email esta em baixo seria o pior dos mundos.
 */
import type { Db, Queryable } from '@/db/client'
import { asJson } from '@/db/client'
import { sendMail } from '@/server/mail'
import { buildCalendarEvent } from './ics'
import { renderNotification, type NotificationContext, type NotificationTemplate } from './templates'

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://prihora.pt'

export type Audience = 'client' | 'professional'

/** Templates que valem a pena acompanhar de um ficheiro de calendario (M4.8). */
const WITH_CALENDAR: ReadonlySet<NotificationTemplate> = new Set([
  'client_booking_confirmed',
  'client_booking_approved',
  'client_booking_rescheduled',
  'client_booking_cancelled',
])

const CANCELLING: ReadonlySet<NotificationTemplate> = new Set(['client_booking_cancelled'])

interface AppointmentNotificationRow {
  id: string
  code: string
  starts_at: Date
  ends_at: Date
  total_cents: number
  travel_fee_cents: number
  approval_deadline_at: Date | null
  reschedule_count: number
  snapshot: Record<string, unknown>
  timezone: string
  professional_name: string
  professional_user_id: string
  professional_email: string | null
  client_user_id: string | null
  client_name: string
  client_email: string | null
  cancellation_window_hours: number
  cancellation_policy_text: string | null
  location_line: string | null
}

async function loadContext(
  sql: Queryable,
  appointmentId: string,
): Promise<AppointmentNotificationRow | null> {
  const [row] = await sql<AppointmentNotificationRow[]>`
    SELECT a.id, a.code, a.starts_at, a.ends_at, a.total_cents, a.travel_fee_cents,
           a.approval_deadline_at, a.reschedule_count, a.snapshot,
           p.timezone, p.display_name AS professional_name, p.user_id AS professional_user_id,
           pu.email AS professional_email,
           a.client_user_id, cr.name AS client_name,
           COALESCE(cu.email, cr.email) AS client_email,
           p.cancellation_window_hours, p.cancellation_policy_text,
           CASE
             WHEN l.id IS NULL THEN NULL
             ELSE concat_ws(', ', l.label, l.address_line1, concat_ws(' ', l.postal_code, l.city))
           END AS location_line
      FROM appointments a
      JOIN professionals p ON p.id = a.professional_id
      JOIN users pu ON pu.id = p.user_id
      JOIN client_records cr ON cr.id = a.client_record_id
      LEFT JOIN users cu ON cu.id = a.client_user_id
      LEFT JOIN locations l ON l.id = COALESCE(a.location_id, p.primary_location_id)
     WHERE a.id = ${appointmentId}
  `
  return row ?? null
}

function buildNotificationContext(
  row: AppointmentNotificationRow,
  audience: Audience,
  reason: string | null,
): NotificationContext {
  return {
    recipientName: audience === 'client' ? row.client_name : row.professional_name,
    professionalName: row.professional_name,
    clientName: row.client_name,
    serviceName: String(row.snapshot.service_name ?? 'Servico'),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    timezone: row.timezone,
    code: row.code,
    totalCents: row.total_cents,
    travelFeeCents: row.travel_fee_cents,
    locationLine: row.location_line,
    cancellationWindowHours: row.cancellation_window_hours,
    cancellationPolicyText: row.cancellation_policy_text,
    approvalDeadlineAt: row.approval_deadline_at,
    reason,
    appointmentUrl: `${BASE_URL}/marcacoes/${row.code}`,
    panelUrl: audience === 'client' ? `${BASE_URL}/marcacoes` : `${BASE_URL}/painel`,
  }
}

export interface NotifyInput {
  appointmentId: string
  template: NotificationTemplate
  audience: Audience
  reason?: string | null
  /** Impede duplicados dos lembretes (indice unico em `notifications`). */
  dedupeKey?: string
  now?: number
}

/**
 * Notifica sobre uma marcacao. Nunca lanca: devolve o que aconteceu.
 *
 * Chamar sempre DEPOIS do commit da transacao que mudou o estado.
 */
export async function notifyAboutAppointment(
  sql: Db,
  input: NotifyInput,
): Promise<{ sent: boolean; skipped?: string; error?: string }> {
  const row = await loadContext(sql, input.appointmentId)
  if (!row) return { sent: false, skipped: 'marcacao_inexistente' }

  const ctx = buildNotificationContext(row, input.audience, input.reason ?? null)
  const rendered = renderNotification(input.template, ctx)

  const recipientUserId = input.audience === 'client' ? row.client_user_id : row.professional_user_id
  const recipientEmail = input.audience === 'client' ? row.client_email : row.professional_email

  // Marcacao manual de um cliente sem conta: nao ha ninguem a quem notificar in-app,
  // e muitas vezes nem email. Nao e um erro — e o caso normal do caderno de papel.
  if (!recipientUserId) return { sent: false, skipped: 'sem_conta' }

  const type = input.dedupeKey ?? input.template

  const payload = {
    subject: rendered.subject,
    text: rendered.text,
    code: row.code,
    starts_at: row.starts_at.toISOString(),
    service_name: ctx.serviceName,
    professional_name: row.professional_name,
    client_name: row.client_name,
  }

  // O registo in-app entra sempre; o email pode falhar sem levar isto atras.
  const inserted = await sql<{ id: string }[]>`
    INSERT INTO notifications (user_id, type, channel, template, payload, appointment_id,
                               sent_at, delivery_status)
    VALUES (${recipientUserId}, ${type}, 'in_app', ${input.template},
            ${sql.json(asJson(payload))}, ${row.id}, now(), 'sent')
    ON CONFLICT DO NOTHING
    RETURNING id
  `

  // O indice unico dos lembretes ja tinha uma linha: nao se repete o envio.
  if (inserted.length === 0 && type.startsWith('reminder_')) {
    return { sent: false, skipped: 'ja_enviado' }
  }

  if (!recipientEmail) return { sent: true, skipped: 'sem_email' }

  const [emailRow] = await sql<{ id: string }[]>`
    INSERT INTO notifications (user_id, type, channel, template, payload, appointment_id,
                               delivery_status)
    VALUES (${recipientUserId}, ${type}, 'email', ${input.template},
            ${sql.json(asJson(payload))}, ${row.id}, 'pending')
    RETURNING id
  `

  try {
    await sendMail({
      to: recipientEmail,
      subject: rendered.subject,
      text: rendered.text,
      ...(WITH_CALENDAR.has(input.template)
        ? {
            attachments: [
              {
                filename: `${row.code}.ics`,
                contentType: 'text/calendar; charset=utf-8; method=REQUEST',
                content: buildCalendarEvent({
                  code: row.code,
                  summary: `${ctx.serviceName} — ${row.professional_name}`,
                  description: `Marcacao ${row.code} na Prihora.`,
                  location: row.location_line ?? undefined,
                  startsAt: row.starts_at,
                  endsAt: row.ends_at,
                  organizerName: row.professional_name,
                  organizerEmail: row.professional_email ?? undefined,
                  cancelled: CANCELLING.has(input.template),
                  // Cada remarcacao conta como uma versao nova do mesmo evento.
                  sequence: row.reschedule_count,
                }),
              },
            ],
          }
        : {}),
    })

    await sql`
      UPDATE notifications SET delivery_status = 'sent', sent_at = now()
       WHERE id = ${emailRow!.id}
    `
    return { sent: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await sql`
      UPDATE notifications SET delivery_status = 'failed', error = ${message}
       WHERE id = ${emailRow!.id}
    `
    // Deliberadamente nao propagado: a marcacao existe e e valida.
    console.error(`[notificacoes] falha de envio para ${recipientEmail}: ${message}`)
    return { sent: false, error: message }
  }
}

/** Notifica os dois lados de uma vez, sem que a falha de um afete o outro. */
export async function notifyBothSides(
  sql: Db,
  appointmentId: string,
  templates: { client: NotificationTemplate; professional: NotificationTemplate },
  reason?: string | null,
): Promise<void> {
  await Promise.allSettled([
    notifyAboutAppointment(sql, {
      appointmentId,
      template: templates.client,
      audience: 'client',
      reason,
    }),
    notifyAboutAppointment(sql, {
      appointmentId,
      template: templates.professional,
      audience: 'professional',
      reason,
    }),
  ])
}

export async function unreadCount(sql: Queryable, userId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int FROM notifications
     WHERE user_id = ${userId} AND channel = 'in_app' AND read_at IS NULL
  `
  return row?.count ?? 0
}

/**
 * Notificacao de conta, fora do contexto de uma marcacao.
 *
 * Usada pelo backoffice: suspensao (US-092), verificacao de perfil e o aviso de que
 * o suporte entrou na conta (doc 09, 9.4 — "o utilizador e informado").
 */
export async function notifyUser(
  sql: Db,
  input: {
    userId: string
    type: string
    subject: string
    text: string
  },
): Promise<{ sent: boolean; error?: string }> {
  const [user] = await sql<{ email: string | null }[]>`
    SELECT email FROM users WHERE id = ${input.userId}
  `

  await sql`
    INSERT INTO notifications (user_id, type, channel, template, payload, sent_at, delivery_status)
    VALUES (${input.userId}, ${input.type}, 'in_app', ${input.type},
            ${sql.json(asJson({ subject: input.subject, text: input.text }))}, now(), 'sent')
  `

  if (!user?.email) return { sent: true }

  const [emailRow] = await sql<{ id: string }[]>`
    INSERT INTO notifications (user_id, type, channel, template, payload, delivery_status)
    VALUES (${input.userId}, ${input.type}, 'email', ${input.type},
            ${sql.json(asJson({ subject: input.subject, text: input.text }))}, 'pending')
    RETURNING id
  `

  try {
    await sendMail({ to: user.email, subject: input.subject, text: input.text })
    await sql`UPDATE notifications SET delivery_status = 'sent', sent_at = now() WHERE id = ${emailRow!.id}`
    return { sent: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await sql`UPDATE notifications SET delivery_status = 'failed', error = ${message} WHERE id = ${emailRow!.id}`
    return { sent: false, error: message }
  }
}
