'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { db } from '@/db/client'
import { AuthError, requestOtp, verifyOtp } from '@/server/auth/otp'
import { otpTransport } from '@/server/auth/transport'
import { ADMIN_SESSION_TTL_MS, createSession, setSessionCookie } from '@/server/auth/session'
import { recordAudit } from '@/server/admin/audit'
import { hasLevel } from '@/server/admin/guard'
import { resolveSession } from '@/server/auth/session'

export interface AdminLoginState {
  step: 'identify' | 'code'
  identifier?: string
  message?: string
  devCode?: string
}

/**
 * Mensagem unica para "conta inexistente" e "conta sem acesso".
 *
 * Distinguir as duas transformaria esta pagina num oraculo: bastaria experimentar
 * enderecos ate um responder de forma diferente para descobrir quem tem as chaves do
 * backoffice. O custo e uma mensagem menos precisa para quem se enganou no email; o
 * beneficio e nao publicar a lista de alvos.
 */
const NO_ACCESS = 'Nao ha acesso ao backoffice com este contacto.'

export async function sendAdminCode(
  _prev: AdminLoginState,
  formData: FormData,
): Promise<AdminLoginState> {
  const identifier = String(formData.get('identificador') ?? '')

  try {
    // O codigo e enviado para qualquer contacto valido, tenha ou nao acesso: parar aqui
    // para contas sem permissao revelaria exatamente o que a mensagem unica esconde.
    const result = await requestOtp(db(), identifier, otpTransport())
    return {
      step: 'code',
      identifier: result.identifier,
      message: `Se este contacto tiver acesso, o codigo chega em segundos. E valido 10 minutos.`,
      devCode: result.devCode,
    }
  } catch (error) {
    if (error instanceof AuthError) {
      return { step: 'identify', identifier, message: error.message }
    }
    throw error
  }
}

export async function confirmAdminCode(
  _prev: AdminLoginState,
  formData: FormData,
): Promise<AdminLoginState> {
  const identifier = String(formData.get('identificador') ?? '')
  const code = String(formData.get('codigo') ?? '').trim()

  const sql = db()
  let userId: string

  try {
    // `createIfMissing: false`: a entrada do backoffice nunca cria contas.
    const verified = await verifyOtp(sql, identifier, code, Date.now(), { createIfMissing: false })
    userId = verified.userId
  } catch (error) {
    if (error instanceof AuthError) {
      // Conta inexistente sai com a mesma mensagem de conta sem acesso.
      const message = error.code === 'ACCOUNT_NOT_FOUND' ? NO_ACCESS : error.message
      return { step: 'code', identifier, message }
    }
    throw error
  }

  const [row] = await sql<{ roles: string[]; status: string }[]>`
    SELECT roles, status::text AS status FROM users WHERE id = ${userId}
  `
  const candidate = {
    id: userId,
    name: '',
    email: null,
    phone: null,
    roles: (row?.roles ?? []) as never,
    professionalId: null,
    impersonatedBy: null,
  }

  if (row?.status !== 'active' || !hasLevel(candidate, 'staff')) {
    // O codigo ja foi consumido, por isso uma tentativa falhada nao deixa nada aberto.
    await recordAudit(sql, {
      actorUserId: userId,
      action: 'admin.login.denied',
      targetType: 'user',
      targetId: userId,
    })
    return { step: 'code', identifier, message: NO_ACCESS }
  }

  const headerList = await headers()
  const { token, expiresAt } = await createSession(sql, userId, {
    userAgent: headerList.get('user-agent'),
    ip: headerList.get('x-forwarded-for'),
    // Sessao curta: quem tem as chaves do backoffice nao as deixa 30 dias num portatil.
    ttlMs: ADMIN_SESSION_TTL_MS,
  })
  await setSessionCookie(token, expiresAt)

  await recordAudit(sql, {
    actorUserId: userId,
    action: 'admin.login',
    targetType: 'user',
    targetId: userId,
    after: { expires_at: expiresAt.toISOString() },
  })

  redirect('/admin')
}

/** Se ja houver sessao com acesso, a pagina de login nao tem nada para pedir. */
export async function currentAdminLevel(): Promise<'admin' | 'staff' | null> {
  const { readSessionCookie } = await import('@/server/auth/session')
  const user = await resolveSession(db(), await readSessionCookie())
  if (!user) return null
  if (user.roles.includes('admin')) return 'admin'
  return user.roles.includes('staff') ? 'staff' : null
}
