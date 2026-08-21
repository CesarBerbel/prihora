/**
 * Eliminacao de conta (RN-011, doc 09 §9.5).
 *
 * Eliminar NAO e apagar a linha. A obrigacao contabilistica do profissional sobrevive
 * ao pedido do cliente, e o RGPD acomoda isso: os dados pessoais sao anonimizados, e o
 * que fica deixa de ser associavel a uma pessoa.
 *
 * O que se apaga de verdade e o que so existe por conveniencia — favoritos, notas,
 * consentimentos. O que se conserva, conserva-se com identificador opaco, e o titular
 * e informado por escrito do que ficou e porque (US-110).
 */
import { randomUUID } from 'node:crypto'
import type { Db } from '@/db/client'
import { ANONYMIZED_NAME, DELETION_OUTCOMES } from '@/core/privacy/policy'
import { sendMail } from '@/server/mail'
import { notifyAboutAppointment } from '@/server/notifications/send'

export interface DeletionSummary {
  cancelledAppointments: number
  retainedAppointments: number
  deletedClientRecords: number
  anonymizedClientRecords: number
  professionalUnpublished: boolean
  outcomes: typeof DELETION_OUTCOMES
}

/**
 * Anonimiza a conta e devolve o resumo do que aconteceu.
 *
 * O aviso ao profissional das marcacoes canceladas sai DEPOIS do commit: uma falha de
 * email nao pode deixar a conta meio eliminada.
 */
export async function deleteAccount(
  sql: Db,
  userId: string,
  now = Date.now(),
): Promise<DeletionSummary> {
  const opaque = randomUUID()

  const { cancelled, summary } = (await sql.begin(async (tx) => {
    const [user] = await tx<{ id: string; roles: string[] }[]>`
      SELECT id, roles FROM users WHERE id = ${userId} AND anonymized_at IS NULL
    `
    if (!user) throw new Error('Conta inexistente ou ja eliminada.')

    const [professional] = await tx<{ id: string }[]>`
      SELECT id FROM professionals WHERE user_id = ${userId}
    `

    // Marcacoes futuras: canceladas, e o outro lado tem de saber.
    const cancelledRows = await tx<{ id: string }[]>`
      UPDATE appointments
         SET status = 'cancelled_by_client',
             cancelled_at = ${new Date(now)},
             cancelled_by = 'system',
             cancellation_reason = 'Conta eliminada a pedido do titular',
             updated_at = now()
       WHERE client_user_id = ${userId}
         AND status::text IN ('requested', 'confirmed', 'in_progress')
         AND starts_at > ${new Date(now)}
       RETURNING id
    `

    for (const row of cancelledRows) {
      await tx`
        INSERT INTO appointment_events (appointment_id, type, to_status, actor_type, payload)
        VALUES (${row.id}, 'cancelled', 'cancelled_by_client', 'system',
                '{"reason": "account_deleted"}')
      `
    }

    // Marcacoes ja concluidas ficam, sem ligacao a conta: e o que torna a conservacao
    // compativel com o apagamento (RN-011).
    const retained = await tx<{ count: number }[]>`
      SELECT count(*)::int FROM appointments
       WHERE client_user_id = ${userId} AND status::text NOT IN ('requested', 'confirmed', 'in_progress')
    `
    await tx`UPDATE appointments SET client_user_id = NULL WHERE client_user_id = ${userId}`

    // Fichas de cliente: as que nunca deram marcacao desaparecem; as que deram ficam
    // pseudonimizadas, porque a contabilidade do profissional depende delas.
    const deletedRecords = await tx<{ id: string }[]>`
      DELETE FROM client_records cr
       WHERE cr.user_id = ${userId}
         AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.client_record_id = cr.id)
       RETURNING id
    `
    const anonymizedRecords = await tx<{ id: string }[]>`
      UPDATE client_records
         SET name = ${ANONYMIZED_NAME}, phone = NULL, email = NULL, notes = NULL,
             user_id = NULL, updated_at = now()
       WHERE user_id = ${userId}
       RETURNING id
    `

    await tx`DELETE FROM favorites WHERE client_user_id = ${userId}`
    await tx`DELETE FROM consents WHERE user_id = ${userId}`
    await tx`DELETE FROM notifications WHERE user_id = ${userId}`
    await tx`UPDATE sessions SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL`

    // Auditoria conserva-se com identificador opaco (doc 09 §9.5).
    await tx`
      UPDATE audit_log SET actor_user_id = NULL, target_id = ${opaque}
       WHERE actor_user_id = ${userId} OR (target_type = 'user' AND target_id = ${userId})
    `

    // O primeiro contacto perde o cliente mas nao a origem: o profissional continua a
    // poder provar como o conheceu, sem saber quem era.
    await tx`DELETE FROM attribution_touches WHERE client_user_id = ${userId}`

    // Um perfil profissional deixa de estar publico: nao pode receber marcacoes para
    // uma conta que ja nao existe.
    if (professional) {
      await tx`
        UPDATE professionals
           SET status = 'suspended', visibility = 'link_only',
               suspension_reason = 'Conta eliminada a pedido do titular', suspended_at = now()
         WHERE id = ${professional.id}
      `
    }

    await tx`
      UPDATE users
         SET name = ${ANONYMIZED_NAME}, email = NULL, phone = NULL,
             email_verified_at = NULL, phone_verified_at = NULL, avatar_url = NULL,
             password_hash = NULL, status = 'deleted',
             anonymized_at = ${new Date(now)}, deleted_at = ${new Date(now)},
             updated_at = now()
       WHERE id = ${userId}
    `

    return {
      cancelled: cancelledRows.map((r) => r.id),
      summary: {
        cancelledAppointments: cancelledRows.length,
        retainedAppointments: retained[0]?.count ?? 0,
        deletedClientRecords: deletedRecords.length,
        anonymizedClientRecords: anonymizedRecords.length,
        professionalUnpublished: Boolean(professional),
        outcomes: DELETION_OUTCOMES,
      } satisfies DeletionSummary,
    }
  })) as { cancelled: string[]; summary: DeletionSummary }

  // Depois do commit: o profissional tem de saber que perdeu marcacoes da agenda.
  for (const appointmentId of cancelled) {
    await notifyAboutAppointment(sql, {
      appointmentId,
      template: 'professional_booking_cancelled',
      audience: 'professional',
      reason: 'A cliente eliminou a conta',
      now,
    })
  }

  return summary
}

/**
 * Texto que acompanha a eliminacao (US-110: "sou informado por escrito").
 *
 * Recebe o email recolhido ANTES da anonimizacao e envia direto, sem passar pelo
 * registo de notificacoes: a essa altura a conta ja nao tem email nem caixa de entrada,
 * e guardar uma notificacao presa a uma conta anonimizada seria guardar dados sem
 * finalidade. Se nao havia email, nao ha para onde escrever — e isso e um facto do
 * caso, nao um erro.
 */
export async function sendDeletionNotice(
  email: string | null,
  summary: DeletionSummary,
): Promise<void> {
  if (!email) return

  const lines = [
    'A sua conta foi eliminada.',
    '',
    'O que aconteceu aos seus dados:',
    '',
    ...summary.outcomes.map((outcome) => `· ${outcome.label} — ${outcome.outcome}. ${outcome.detail}`),
    '',
  ]

  if (summary.cancelledAppointments > 0) {
    lines.push(
      `Foram canceladas ${summary.cancelledAppointments} marcacao(oes) futura(s), e os profissionais foram avisados.`,
      '',
    )
  }
  if (summary.retainedAppointments > 0) {
    lines.push(
      `${summary.retainedAppointments} marcacao(oes) ja concluida(s) ficam conservadas sem os seus dados pessoais, ` +
        'durante 5 anos, por obrigacao contabilistica do profissional.',
      '',
    )
  }

  lines.push('Se tiver duvidas, responda a este email nos proximos 30 dias.')

  await sendMail({
    to: email,
    subject: 'A sua conta foi eliminada',
    text: lines.join('\n'),
  })
}
