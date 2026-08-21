/**
 * Registo de consentimentos (doc 09 §9.5, RN-133).
 *
 * Um consentimento so vale se for possivel demonstrar o que a pessoa aceitou e quando.
 * Por isso guarda-se a versao do texto, a origem e o IP — sem isso, um registo de
 * consentimento nao demonstra consentimento nenhum.
 *
 * A revogacao nunca apaga a linha: apaga-la faria desaparecer a prova de que houve
 * consentimento no periodo em que os dados foram tratados.
 */
import type { Db, Queryable } from '@/db/client'
import { CONSENT_PURPOSES, POLICY_VERSION, type ConsentPurpose } from '@/core/privacy/policy'

export interface ConsentState {
  purpose: ConsentPurpose
  granted: boolean
  grantedAt: Date | null
  revokedAt: Date | null
  policyVersion: string | null
}

export async function loadConsents(sql: Queryable, userId: string): Promise<ConsentState[]> {
  const rows = await sql<
    {
      purpose: ConsentPurpose
      granted: boolean
      granted_at: Date | null
      revoked_at: Date | null
      policy_version: string
    }[]
  >`
    SELECT purpose, granted, granted_at, revoked_at, policy_version
      FROM consents WHERE user_id = ${userId}
  `

  // Uma finalidade sem linha e uma finalidade nao consentida. O silencio nunca vale
  // como consentimento.
  return CONSENT_PURPOSES.map((definition) => {
    const row = rows.find((r) => r.purpose === definition.purpose)
    return {
      purpose: definition.purpose,
      granted: row?.granted ?? false,
      grantedAt: row?.granted_at ?? null,
      revokedAt: row?.revoked_at ?? null,
      policyVersion: row?.policy_version ?? null,
    }
  })
}

export async function setConsent(
  sql: Db,
  userId: string,
  purpose: ConsentPurpose,
  granted: boolean,
  meta: { source?: string; ip?: string | null } = {},
  now = Date.now(),
): Promise<void> {
  await sql`
    INSERT INTO consents (user_id, purpose, granted, granted_at, revoked_at, policy_version, source, ip)
    VALUES (${userId}, ${purpose}::consent_purpose, ${granted},
            ${granted ? new Date(now) : null}, ${granted ? null : new Date(now)},
            ${POLICY_VERSION}, ${meta.source ?? 'conta'}, ${meta.ip ?? null})
    ON CONFLICT (user_id, purpose) DO UPDATE
      SET granted = EXCLUDED.granted,
          granted_at = CASE WHEN EXCLUDED.granted THEN EXCLUDED.granted_at ELSE consents.granted_at END,
          revoked_at = CASE WHEN EXCLUDED.granted THEN NULL ELSE EXCLUDED.revoked_at END,
          policy_version = EXCLUDED.policy_version,
          source = EXCLUDED.source,
          ip = EXCLUDED.ip
  `
}

/**
 * Ha consentimento valido para esta finalidade?
 *
 * Um consentimento dado numa versao anterior da politica deixa de valer quando as
 * finalidades mudam — e por isso que a versao e guardada e comparada.
 */
export async function hasConsent(
  sql: Queryable,
  userId: string,
  purpose: ConsentPurpose,
): Promise<boolean> {
  const [row] = await sql<{ granted: boolean; policy_version: string }[]>`
    SELECT granted, policy_version FROM consents
     WHERE user_id = ${userId} AND purpose = ${purpose}::consent_purpose
  `
  return Boolean(row?.granted) && row?.policy_version === POLICY_VERSION
}
