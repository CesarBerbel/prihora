/**
 * Lembretes de marcacao (RN-130, RN-134).
 *
 * Dois lembretes ao cliente: 24 h e 2 h antes.
 *
 * RN-134: nada e enviado entre as 22:00 e as 08:00 — e adiado para as 08:00, exceto se
 * o atendimento for antes disso. A regra existe porque um lembrete util as 07:45 e um
 * lembrete inutil e irritante as 23:10, e o segundo custa desinstalacoes.
 *
 * A repeticao e impedida pela base: um indice unico sobre (marcacao, tipo, destinatario)
 * garante que um job que corra duas vezes nao envia dois lembretes.
 */
import type { Db } from '@/db/client'
import { notifyAboutAppointment } from '@/server/notifications/send'
import type { NotificationTemplate } from '@/server/notifications/templates'

const MS_PER_HOUR = 3_600_000

interface ReminderKind {
  type: string
  template: NotificationTemplate
  /** Quantas horas antes do inicio o lembrete deve sair. */
  hoursBefore: number
  /** Margem de recolha: apanha o que ficou para tras se o job falhou uma vez. */
  windowHours: number
}

const REMINDERS: ReminderKind[] = [
  { type: 'reminder_24h', template: 'client_reminder_24h', hoursBefore: 24, windowHours: 6 },
  { type: 'reminder_2h', template: 'client_reminder_2h', hoursBefore: 2, windowHours: 1.5 },
]

/** Hora local do destinatario, para aplicar as horas de silencio. */
function localHour(instant: number, timezone: string): number {
  return Number(
    new Intl.DateTimeFormat('pt-PT', {
      hour: 'numeric',
      hour12: false,
      timeZone: timezone,
    }).format(instant),
  )
}

/**
 * RN-134: em silencio das 22:00 as 08:00, salvo se o atendimento for antes das 08:00 —
 * nesse caso o lembrete perde o sentido se esperar.
 */
export function isQuietHour(now: number, startsAt: number, timezone: string): boolean {
  const hour = localHour(now, timezone)
  if (hour >= 8 && hour < 22) return false

  const appointmentHour = localHour(startsAt, timezone)
  const sameDay =
    new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeZone: timezone }).format(now) ===
    new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeZone: timezone }).format(startsAt)

  // Atendimento de madrugada hoje: envia-se na mesma.
  return !(sameDay && appointmentHour < 8)
}

export interface ReminderReport {
  sent: number
  deferredQuietHours: number
  reviewInvites: number
}

export async function sendDueReminders(sql: Db, now = Date.now()): Promise<ReminderReport> {
  let sent = 0
  let deferredQuietHours = 0

  for (const reminder of REMINDERS) {
    const target = now + reminder.hoursBefore * MS_PER_HOUR
    const windowStart = new Date(target - reminder.windowHours * MS_PER_HOUR)
    const windowEnd = new Date(target)

    const due = await sql<{ id: string; starts_at: Date; timezone: string }[]>`
      SELECT a.id, a.starts_at, p.timezone
        FROM appointments a
        JOIN professionals p ON p.id = a.professional_id
       WHERE a.status = 'confirmed'
         AND a.client_user_id IS NOT NULL
         AND a.starts_at > ${new Date(now)}
         AND a.starts_at BETWEEN ${windowStart} AND ${windowEnd}
         AND NOT EXISTS (
           SELECT 1 FROM notifications n
            WHERE n.appointment_id = a.id
              AND n.type = ${reminder.type}
              AND n.user_id = a.client_user_id
         )
       LIMIT 500
    `

    for (const row of due) {
      if (isQuietHour(now, row.starts_at.getTime(), row.timezone)) {
        deferredQuietHours++
        continue
      }

      const result = await notifyAboutAppointment(sql, {
        appointmentId: row.id,
        template: reminder.template,
        audience: 'client',
        dedupeKey: reminder.type,
        now,
      })
      if (result.sent) sent++
    }
  }

  return { sent, deferredQuietHours, reviewInvites: await sendReviewInvites(sql, now) }
}

/**
 * Convite de avaliacao (RN-130).
 *
 * Sai uma hora depois de concluido, que e quando a janela abre (RN-101), e uma so vez
 * por marcacao. Sem convite, quase ninguem avalia — e sem avaliacoes o ranking nao tem
 * sinal de qualidade nenhum.
 */
async function sendReviewInvites(sql: Db, now: number): Promise<number> {
  const due = await sql<{ id: string; timezone: string; starts_at: Date }[]>`
    SELECT a.id, p.timezone, a.starts_at
      FROM appointments a
      JOIN professionals p ON p.id = a.professional_id
     WHERE a.status = 'completed'
       AND a.client_user_id IS NOT NULL
       -- A janela abre 1 h depois; recolhe-se ate 48 h para o job poder falhar uma vez.
       AND a.ends_at BETWEEN ${new Date(now - 48 * MS_PER_HOUR)} AND ${new Date(now - MS_PER_HOUR)}
       AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.appointment_id = a.id)
       AND NOT EXISTS (
         SELECT 1 FROM notifications n
          WHERE n.appointment_id = a.id AND n.type = 'review_invite'
       )
     LIMIT 200
  `

  let sent = 0
  for (const row of due) {
    if (isQuietHour(now, row.starts_at.getTime(), row.timezone)) continue

    const result = await notifyAboutAppointment(sql, {
      appointmentId: row.id,
      template: 'client_review_invite',
      audience: 'client',
      dedupeKey: 'review_invite',
      now,
    })
    if (result.sent) sent++
  }

  return sent
}
