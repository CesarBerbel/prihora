/**
 * Trabalhos periodicos.
 *
 * Correm as invariantes que o doc 09, 9.3 exige que nunca falhem:
 *   - nenhum pedido fica preso em `requested` (RN-063);
 *   - nenhuma marcacao fica presa em `confirmed` depois de terminar (RN-087);
 * mais os lembretes de RN-130.
 *
 * Pensados para correr a cada poucos minutos. Sao idempotentes: correr duas vezes
 * seguidas nao produz efeito diferente de correr uma.
 *
 *   npm run jobs
 */
import '@/env'
import { createClient, type Db } from '@/db/client'
import { autoCompleteFinished, expireStaleRequests } from '@/server/booking/lifecycle'
import { notifyAboutAppointment } from '@/server/notifications/send'
import { sendOnboardingReminders, type OnboardingReminderReport } from './onboarding-reminders'
import { applyRetention, overdueDataRequests, type RetentionReport } from './retention'
import { reconcileDayIndex, type ReconciliationReport } from '@/server/marketplace/day-index'
import { expireAvailableNowWindows } from '@/server/marketplace/available-now'
import { sendDueReminders, type ReminderReport } from './reminders'

export interface JobReport {
  expired: string[]
  autoCompleted: string[]
  reminders: ReminderReport
  onboardingReminders: OnboardingReminderReport
  retention: RetentionReport
  dayIndex: ReconciliationReport
  availableNowExpired: number
}

export async function runScheduledJobs(sql: Db, now = Date.now()): Promise<JobReport> {
  const expired = await expireStaleRequests(sql, now)

  // RN-130: o cliente e avisado de que o pedido expirou, com o horario ja libertado.
  for (const appointmentId of expired) {
    await notifyAboutAppointment(sql, {
      appointmentId,
      template: 'client_booking_expired',
      audience: 'client',
      now,
    })
  }

  const autoCompleted = await autoCompleteFinished(sql, now)
  const reminders = await sendDueReminders(sql, now)
  const onboardingReminders = await sendOnboardingReminders(sql, now)
  // Doc 05 §5.5: guardar para alem do prazo declarado e tratar sem base de licitude.
  const retention = await applyRetention(sql, now)
  // RN-054: as janelas de "disponivel agora" terminam sozinhas.
  const availableNowExpired = await expireAvailableNowWindows(sql, now)
  // Doc 12 §12.9: recalcula o indice e ALERTA em caso de divergencia.
  const dayIndex = await reconcileDayIndex(sql, now)

  return {
    expired,
    autoCompleted,
    reminders,
    onboardingReminders,
    retention,
    dayIndex,
    availableNowExpired,
  }
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL nao definida.')

  const sql = createClient(url, { max: 2 })
  try {
    const report = await runScheduledJobs(sql)
    console.log(
      [
        `Pedidos expirados: ${report.expired.length}`,
        `Auto-concluidas: ${report.autoCompleted.length}`,
        `Lembretes enviados: ${report.reminders.sent}`,
        `Adiados por horas de silencio: ${report.reminders.deferredQuietHours}`,
        `Retomas de onboarding: ${report.onboardingReminders.sent}`,
        `Registos purgados por retencao: ${report.retention.total}`,
        `Convites de avaliacao: ${report.reminders.reviewInvites}`,
        `Indice de dias: ${report.dayIndex.days} dia(s) de ${report.dayIndex.professionals} profissional(is)`,
      ].join(' · '),
    )

    // Um pedido com prazo no passado que continue em `requested` e um alarme, nao um aviso.
    const [stuck] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM appointments
       WHERE status = 'requested' AND approval_deadline_at < now()
    `
    if (stuck && stuck.count > 0) {
      console.error(`ALERTA: ${stuck.count} pedido(s) preso(s) em requested com prazo ultrapassado.`)
      process.exitCode = 1
    }

    // Um email por entregar ha mais de uma hora tambem e sinal de problema.
    const [failed] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM notifications
       WHERE delivery_status = 'failed' AND created_at > now() - interval '1 day'
    `
    if (failed && failed.count > 0) {
      console.error(`ALERTA: ${failed.count} notificacao(oes) por entregar nas ultimas 24 h.`)
    }

    // Uma divergencia no indice indica um caminho de invalidacao em falta — e sempre
    // um bug, e por isso alerta em vez de passar despercebida (doc 12 §12.9).
    if (report.dayIndex.divergences.length > 0) {
      console.error(
        `ALERTA: ${report.dayIndex.divergences.length} divergencia(s) no indice de disponibilidade. ` +
          'Ha um caminho de escrita que nao esta a invalidar.',
      )
      process.exitCode = 1
    }

    // Um pedido de titular fora de prazo e incumprimento legal, nao um atraso.
    const overdue = await overdueDataRequests(sql)
    if (overdue > 0) {
      console.error(`ALERTA: ${overdue} pedido(s) de titular fora do prazo de 30 dias.`)
      process.exitCode = 1
    }
  } finally {
    await sql.end()
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('jobs/run.ts')) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
