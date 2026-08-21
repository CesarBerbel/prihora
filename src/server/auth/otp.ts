/**
 * Autenticacao por codigo de uso unico (RN-002, US-001).
 *
 * Codigo de 6 digitos, valido 10 minutos, maximo 5 tentativas, reenvio ao fim de 60 s.
 * Cinco tentativas falhadas bloqueiam o identificador durante 15 minutos.
 *
 * O codigo nunca e guardado em claro: a base guarda apenas o resumo. Quem tiver acesso
 * de leitura a base nao consegue entrar na conta de ninguem.
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import type { Db } from '@/db/client'

const CODE_TTL_MS = 10 * 60_000
const RESEND_AFTER_MS = 60_000
const MAX_ATTEMPTS = 5
const LOCK_MS = 15 * 60_000

export type OtpChannel = 'email' | 'sms'

export class AuthError extends Error {
  readonly code: string
  readonly httpStatus: number
  readonly details: Record<string, unknown>

  constructor(code: string, message: string, httpStatus = 400, details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'AuthError'
    this.code = code
    this.httpStatus = httpStatus
    this.details = details
  }
}

function hashCode(identifier: string, code: string): string {
  return createHash('sha256').update(`${identifier.toLowerCase()}:${code}`).digest('hex')
}

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB)
}

export function normalizeIdentifier(raw: string): { identifier: string; channel: OtpChannel } {
  const value = raw.trim()
  if (value.includes('@')) return { identifier: value.toLowerCase(), channel: 'email' }
  const digits = value.replace(/[\s-]/g, '')
  // E.164 simplificado; Portugal e o mercado inicial.
  if (!/^\+?\d{9,15}$/.test(digits)) {
    throw new AuthError('IDENTIFIER_INVALID', 'Indique um email ou um numero de telemovel valido.', 422)
  }
  return { identifier: digits.startsWith('+') ? digits : `+351${digits}`, channel: 'sms' }
}

export interface OtpDelivery {
  identifier: string
  channel: OtpChannel
  code: string
}

/** Envio do codigo. Em desenvolvimento escreve na consola; o marco 2 liga o email real. */
export type OtpTransport = (delivery: OtpDelivery) => Promise<void> | void

export const consoleTransport: OtpTransport = ({ identifier, code }) => {
  console.log(`\n  [OTP] ${identifier} -> ${code}\n`)
}

export interface RequestOtpResult {
  identifier: string
  channel: OtpChannel
  resendAfterMs: number
  /** So preenchido fora de producao, para facilitar testes e desenvolvimento. */
  devCode?: string
}

export async function requestOtp(
  sql: Db,
  rawIdentifier: string,
  transport: OtpTransport = consoleTransport,
  now = Date.now(),
): Promise<RequestOtpResult> {
  const { identifier, channel } = normalizeIdentifier(rawIdentifier)

  const [latest] = await sql<{ id: string; last_sent_at: Date; locked_until: Date | null }[]>`
    SELECT id, last_sent_at, locked_until
      FROM otp_codes
     WHERE identifier = ${identifier} AND consumed_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1
  `

  if (latest?.locked_until && latest.locked_until.getTime() > now) {
    throw new AuthError(
      'TOO_MANY_ATTEMPTS',
      'Demasiadas tentativas. Tente novamente dentro de alguns minutos.',
      429,
      { retryAfterMs: latest.locked_until.getTime() - now },
    )
  }

  if (latest && now - latest.last_sent_at.getTime() < RESEND_AFTER_MS) {
    throw new AuthError('RESEND_TOO_SOON', 'Aguarde um momento antes de pedir novo codigo.', 429, {
      retryAfterMs: RESEND_AFTER_MS - (now - latest.last_sent_at.getTime()),
    })
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')

  // Um codigo novo invalida os anteriores: dois codigos validos em simultaneo duplicam
  // a superficie de ataque sem beneficio nenhum para quem esta a entrar.
  await sql`
    UPDATE otp_codes SET consumed_at = ${new Date(now)}
     WHERE identifier = ${identifier} AND consumed_at IS NULL
  `
  await sql`
    INSERT INTO otp_codes (identifier, channel, code_hash, expires_at, last_sent_at)
    VALUES (${identifier}, ${channel}, ${hashCode(identifier, code)},
            ${new Date(now + CODE_TTL_MS)}, ${new Date(now)})
  `

  await transport({ identifier, channel, code })

  return {
    identifier,
    channel,
    resendAfterMs: RESEND_AFTER_MS,
    ...(process.env.NODE_ENV === 'production' ? {} : { devCode: code }),
  }
}

export interface VerifiedIdentity {
  userId: string
  isNewUser: boolean
}

export interface VerifyOptions {
  /**
   * Criar a conta se ainda nao existir.
   *
   * Verdadeiro na entrada normal — o registo e a autenticacao sao o mesmo gesto (RN-002).
   * Falso na entrada do backoffice: uma pagina de login administrativo nunca pode ser um
   * caminho para criar contas.
   */
  createIfMissing?: boolean
}

export async function verifyOtp(
  sql: Db,
  rawIdentifier: string,
  code: string,
  now = Date.now(),
  options: VerifyOptions = {},
): Promise<VerifiedIdentity> {
  const { identifier, channel } = normalizeIdentifier(rawIdentifier)

  const [row] = await sql<
    { id: string; code_hash: string; expires_at: Date; attempts: number; locked_until: Date | null }[]
  >`
    SELECT id, code_hash, expires_at, attempts, locked_until
      FROM otp_codes
     WHERE identifier = ${identifier} AND consumed_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1
  `

  if (!row) throw new AuthError('CODE_NOT_FOUND', 'Peca um novo codigo.', 404)

  if (row.locked_until && row.locked_until.getTime() > now) {
    throw new AuthError('TOO_MANY_ATTEMPTS', 'Demasiadas tentativas. Tente mais tarde.', 429, {
      retryAfterMs: row.locked_until.getTime() - now,
    })
  }

  if (row.expires_at.getTime() <= now) {
    throw new AuthError('CODE_EXPIRED', 'Codigo expirado. Peca um novo.', 410)
  }

  if (!safeEquals(row.code_hash, hashCode(identifier, code))) {
    const attempts = row.attempts + 1
    const lockedUntil = attempts >= MAX_ATTEMPTS ? new Date(now + LOCK_MS) : null
    await sql`
      UPDATE otp_codes SET attempts = ${attempts}, locked_until = ${lockedUntil}
       WHERE id = ${row.id}
    `
    if (lockedUntil) {
      throw new AuthError('TOO_MANY_ATTEMPTS', 'Demasiadas tentativas. Tente daqui a 15 minutos.', 429, {
        retryAfterMs: LOCK_MS,
        // US-001: oferecer o outro canal.
        alternativeChannel: channel === 'email' ? 'sms' : 'email',
      })
    }
    throw new AuthError('CODE_INVALID', 'Codigo incorreto.', 401, {
      attemptsLeft: MAX_ATTEMPTS - attempts,
    })
  }

  await sql`UPDATE otp_codes SET consumed_at = ${new Date(now)} WHERE id = ${row.id}`

  return upsertUser(sql, identifier, channel, now, options.createIfMissing ?? true)
}

/** RN-001: o utilizador e identificado por email ou telemovel, unicos quando verificados. */
async function upsertUser(
  sql: Db,
  identifier: string,
  channel: OtpChannel,
  now: number,
  createIfMissing: boolean,
): Promise<VerifiedIdentity> {
  const column = channel === 'email' ? 'email' : 'phone'

  const [existing] = await sql<{ id: string }[]>`
    SELECT id FROM users WHERE ${sql(column)} = ${identifier} AND deleted_at IS NULL
  `

  if (existing) {
    await sql`
      UPDATE users
         SET ${sql(channel === 'email' ? 'email_verified_at' : 'phone_verified_at')} = ${new Date(now)},
             updated_at = now()
       WHERE id = ${existing.id}
    `
    return { userId: existing.id, isNewUser: false }
  }

  if (!createIfMissing) {
    throw new AuthError('ACCOUNT_NOT_FOUND', 'Nao ha conta com este contacto.', 404)
  }

  const [created] = await sql<{ id: string }[]>`
    INSERT INTO users (${sql(column)}, ${sql(channel === 'email' ? 'email_verified_at' : 'phone_verified_at')}, name, roles)
    VALUES (${identifier}, ${new Date(now)}, '', ARRAY['client'])
    RETURNING id
  `
  return { userId: created!.id, isNewUser: true }
}
