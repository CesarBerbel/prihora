/**
 * Sessoes.
 *
 * O token vive num cookie httpOnly e a base guarda apenas o seu resumo: uma fuga de
 * leitura da base nao permite entrar em conta nenhuma. Retencao de 30 dias (doc 05, 5.5).
 */
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import type { Db, Queryable } from '@/db/client'

export const SESSION_COOKIE = 'prihora_session'
const SESSION_TTL_MS = 30 * 24 * 3_600_000
/**
 * A sessao de impersonacao dura o tempo de resolver um caso de suporte, e nao mais.
 * Doc 09, 9.4: e sempre registada e o utilizador e informado.
 */
export const IMPERSONATION_TTL_MS = 30 * 60_000
/**
 * Sessao aberta pela entrada do backoffice.
 *
 * Muito mais curta do que os 30 dias normais: quem tem poder de suspender contas e ver
 * dados de toda a gente nao deve ficar autenticado num portatil durante um mes.
 */
export const ADMIN_SESSION_TTL_MS = 12 * 3_600_000

export type Role = 'client' | 'professional' | 'staff' | 'admin'

export interface CurrentUser {
  id: string
  name: string
  email: string | null
  phone: string | null
  roles: Role[]
  /** Perfil profissional do proprio utilizador, quando existe (RN-005). */
  professionalId: string | null
  /** Preenchido quando a sessao foi aberta por suporte em nome deste utilizador. */
  impersonatedBy: { id: string; name: string } | null
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export interface SessionOptions {
  userAgent?: string | null
  ip?: string | null
  ttlMs?: number
  /** Quem abriu esta sessao em nome do utilizador, se nao foi ele proprio. */
  impersonatedBy?: string | null
  impersonationReason?: string | null
}

export async function createSession(
  sql: Db,
  userId: string,
  meta: SessionOptions = {},
  now = Date.now(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now + (meta.ttlMs ?? SESSION_TTL_MS))

  await sql`
    INSERT INTO sessions (user_id, token_hash, user_agent, ip, expires_at,
                          impersonated_by, impersonation_reason)
    VALUES (${userId}, ${hashToken(token)}, ${meta.userAgent ?? null}, ${meta.ip ?? null},
            ${expiresAt}, ${meta.impersonatedBy ?? null}, ${meta.impersonationReason ?? null})
  `

  return { token, expiresAt }
}

export async function resolveSession(
  sql: Queryable,
  token: string | undefined,
  now = Date.now(),
): Promise<CurrentUser | null> {
  if (!token) return null

  const [row] = await sql<
    {
      id: string
      name: string
      email: string | null
      phone: string | null
      roles: Role[]
      professional_id: string | null
      impersonated_by: string | null
      impersonator_name: string | null
    }[]
  >`
    SELECT u.id, u.name, u.email, u.phone, u.roles, p.id AS professional_id,
           s.impersonated_by, imp.name AS impersonator_name
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN professionals p ON p.user_id = u.id
      LEFT JOIN users imp ON imp.id = s.impersonated_by
     WHERE s.token_hash = ${hashToken(token)}
       AND s.revoked_at IS NULL
       AND s.expires_at > ${new Date(now)}
       AND u.status = 'active'
       AND u.deleted_at IS NULL
     LIMIT 1
  `
  if (!row) return null

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    roles: row.roles,
    professionalId: row.professional_id,
    impersonatedBy: row.impersonated_by
      ? { id: row.impersonated_by, name: row.impersonator_name ?? 'suporte' }
      : null,
  }
}

export async function revokeSession(sql: Db, token: string, now = Date.now()): Promise<void> {
  await sql`
    UPDATE sessions SET revoked_at = ${new Date(now)} WHERE token_hash = ${hashToken(token)}
  `
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  })
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
}

export async function readSessionCookie(): Promise<string | undefined> {
  const store = await cookies()
  return store.get(SESSION_COOKIE)?.value
}
