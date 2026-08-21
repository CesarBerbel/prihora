/**
 * Lembretes de retoma do onboarding (doc 13, O-06).
 *
 * Apos 24 h em curso sem atividade, uma mensagem com ligacao direta ao passo exato.
 * **Maximo dois lembretes** — 24 h e 72 h — e depois silencio. O limite e a parte que
 * importa: uma sequencia que nao para transforma-se em spam e queima o canal para
 * sempre, e o doc e explicito nisso.
 */
import type { Db } from '@/db/client'
import { notifyUser } from '@/server/notifications/send'
import { resumeStep, VISIBLE_STEPS } from '@/core/onboarding/steps'

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://prihora.pt'
const MS_PER_HOUR = 3_600_000

interface ReminderKind {
  type: string
  afterHours: number
  windowHours: number
}

const REMINDERS: ReminderKind[] = [
  { type: 'onboarding_resume_24h', afterHours: 24, windowHours: 24 },
  { type: 'onboarding_resume_72h', afterHours: 72, windowHours: 24 },
]

export interface OnboardingReminderReport {
  sent: number
}

export async function sendOnboardingReminders(
  sql: Db,
  now = Date.now(),
): Promise<OnboardingReminderReport> {
  let sent = 0

  for (const reminder of REMINDERS) {
    const idleSince = new Date(now - reminder.afterHours * MS_PER_HOUR)
    const notTooOld = new Date(now - (reminder.afterHours + reminder.windowHours) * MS_PER_HOUR)

    const pending = await sql<
      {
        user_id: string
        display_name: string
        onboarding_step: number
        skipped: number[]
      }[]
    >`
      SELECT p.user_id, p.display_name, p.onboarding_step,
             p.onboarding_skipped_steps AS skipped
        FROM professionals p
       WHERE p.published_at IS NULL
         AND p.status = 'draft'
         AND p.onboarding_started_at IS NOT NULL
         AND p.updated_at BETWEEN ${notTooOld} AND ${idleSince}
         AND NOT EXISTS (
           SELECT 1 FROM notifications n
            WHERE n.user_id = p.user_id AND n.type = ${reminder.type}
         )
       LIMIT 200
    `

    for (const row of pending) {
      const step = resumeStep({
        completedStep: row.onboarding_step,
        skippedSteps: row.skipped,
        published: false,
      })
      const position = VISIBLE_STEPS.findIndex((s) => s.id === step.id) + 1

      const result = await notifyUser(sql, {
        userId: row.user_id,
        type: reminder.type,
        subject: 'Falta pouco para o teu perfil ficar no ar',
        text: [
          `Ola ${row.display_name},`,
          '',
          `Ficaste a meio: falta o passo ${position} de ${VISIBLE_STEPS.length} — ${step.title.toLowerCase()}.`,
          'Retomas exatamente onde ficaste, com tudo o que ja preencheste guardado.',
          '',
          `${BASE_URL}/onboarding/${step.slug}`,
          '',
          reminder.afterHours >= 72
            ? 'Este e o ultimo lembrete que enviamos sobre isto.'
            : 'Se preferires deixar para depois, tudo bem — o teu progresso nao se perde.',
        ].join('\n'),
      })

      if (result.sent) sent++
    }
  }

  return { sent }
}
