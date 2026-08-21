/**
 * Auditoria do backoffice (B9).
 *
 * Toda decisao de moderacao, verificacao, suspensao ou impersonacao fica registada com
 * autor, data e o estado antes e depois. E o que permite responder a "quem apagou isto"
 * e a "porque e que este perfil desapareceu" — e o que US-090 exige explicitamente.
 *
 * O registo e escrito na mesma transacao da alteracao sempre que possivel: uma auditoria
 * que possa falhar sozinha e uma auditoria com buracos.
 */
import { headers } from 'next/headers'
import { asJson, type Queryable } from '@/db/client'

export interface AuditEntry {
  actorUserId: string
  action: string
  targetType: string
  targetId: string
  before?: unknown
  after?: unknown
}

export async function recordAudit(sql: Queryable, entry: AuditEntry): Promise<void> {
  let ip: string | null = null
  let userAgent: string | null = null

  try {
    const headerList = await headers()
    // Apenas o primeiro endereco da cadeia; o resto sao proxies.
    ip = headerList.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
    userAgent = headerList.get('user-agent')
  } catch {
    // Fora de um pedido (jobs, scripts): o registo continua a valer sem estes campos.
  }

  await sql`
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id, before, after, ip, user_agent)
    VALUES (
      ${entry.actorUserId}, ${entry.action}, ${entry.targetType}, ${entry.targetId},
      ${entry.before === undefined ? null : sql.json(asJson(entry.before))},
      ${entry.after === undefined ? null : sql.json(asJson(entry.after))},
      ${ip}, ${userAgent}
    )
  `
}

export interface AuditRow {
  id: string
  actorName: string | null
  actorEmail: string | null
  action: string
  targetType: string
  targetId: string | null
  before: unknown
  after: unknown
  ip: string | null
  createdAt: Date
}

export interface AuditFilter {
  action?: string
  targetType?: string
  targetId?: string
  actorUserId?: string
  limit?: number
}

export async function listAudit(sql: Queryable, filter: AuditFilter = {}): Promise<AuditRow[]> {
  const rows = await sql<
    {
      id: string
      actor_name: string | null
      actor_email: string | null
      action: string
      target_type: string
      target_id: string | null
      before: unknown
      after: unknown
      ip: string | null
      created_at: Date
    }[]
  >`
    SELECT a.id::text, u.name AS actor_name, u.email AS actor_email,
           a.action, a.target_type, a.target_id, a.before, a.after, a.ip, a.created_at
      FROM audit_log a
      LEFT JOIN users u ON u.id = a.actor_user_id
     WHERE (${filter.action ?? null}::text IS NULL OR a.action = ${filter.action ?? null})
       AND (${filter.targetType ?? null}::text IS NULL OR a.target_type = ${filter.targetType ?? null})
       AND (${filter.targetId ?? null}::text IS NULL OR a.target_id = ${filter.targetId ?? null})
       AND (${filter.actorUserId ?? null}::uuid IS NULL OR a.actor_user_id = ${filter.actorUserId ?? null})
     ORDER BY a.created_at DESC
     LIMIT ${Math.min(filter.limit ?? 100, 500)}
  `

  return rows.map((r) => ({
    id: r.id,
    actorName: r.actor_name,
    actorEmail: r.actor_email,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    before: r.before,
    after: r.after,
    ip: r.ip,
    createdAt: r.created_at,
  }))
}
