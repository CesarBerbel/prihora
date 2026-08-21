/**
 * Retencao de dados (doc 05 §5.5).
 *
 * Guardar dados para alem do prazo declarado nao e um descuido de arrumacao: e tratar
 * dados sem base de licitude. Os prazos vem de `core/privacy/policy.ts`, os mesmos que
 * o ecra de privacidade mostra ao titular — um prazo escrito que o sistema nao aplica
 * seria pior do que nao ter prazo nenhum.
 *
 * Marcacoes e `appointment_events` NAO sao purgados aqui: tem 5 anos de retencao por
 * obrigacao contabilistica, e a anonimizacao ja lhes retirou os dados pessoais.
 */
import type { Db } from '@/db/client'
import { RETENTION_RULES } from '@/core/privacy/policy'

export interface RetentionReport {
  purged: Record<string, number>
  total: number
}

export async function applyRetention(sql: Db, now = Date.now()): Promise<RetentionReport> {
  const purged: Record<string, number> = {}
  const cutoff = (days: number) => new Date(now - days * 86_400_000)

  const rule = (key: string) => RETENTION_RULES.find((r) => r.key === key)!

  // Codigos de acesso: nao ha razao nenhuma para os guardar depois de expirarem.
  const otp = await sql<{ id: string }[]>`
    DELETE FROM otp_codes WHERE created_at < ${cutoff(rule('otp_codes').days)} RETURNING id
  `
  purged.otp_codes = otp.length

  // Sessoes terminadas. As ativas ficam ate expirarem sozinhas.
  const sessions = await sql<{ id: string }[]>`
    DELETE FROM sessions
     WHERE (revoked_at IS NOT NULL OR expires_at < now())
       AND created_at < ${cutoff(rule('sessions').days)}
     RETURNING id
  `
  purged.sessions = sessions.length

  const notifications = await sql<{ id: string }[]>`
    DELETE FROM notifications WHERE created_at < ${cutoff(rule('notifications').days)} RETURNING id
  `
  purged.notifications = notifications.length

  // Chaves de idempotencia: 30 dias chegam de sobra para uma retentativa de rede.
  const bookingRequests = await sql<{ id: string }[]>`
    DELETE FROM booking_requests
     WHERE created_at < ${cutoff(rule('booking_requests').days)}
     RETURNING id
  `
  purged.booking_requests = bookingRequests.length

  const audit = await sql<{ id: string }[]>`
    DELETE FROM audit_log WHERE created_at < ${cutoff(rule('audit_log').days)} RETURNING id
  `
  purged.audit_log = audit.length

  const demand = await sql<{ id: string }[]>`
    DELETE FROM demand_signals WHERE created_at < ${cutoff(rule('demand_signals').days)} RETURNING id
  `
  purged.demand_signals = demand.length

  return { purged, total: Object.values(purged).reduce((sum, n) => sum + n, 0) }
}

/**
 * Pedidos de titular que se aproximam do prazo legal.
 *
 * Um direito sem prazo verificavel nao e um direito: isto e o que torna o incumprimento
 * visivel no backoffice antes de acontecer.
 */
export async function overdueDataRequests(sql: Db, now = Date.now()): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int FROM data_requests
     WHERE status = 'pending' AND due_at < ${new Date(now)}
  `
  return row?.count ?? 0
}
