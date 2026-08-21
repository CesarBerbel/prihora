'use server'

import { headers } from 'next/headers'
import type { Route } from 'next'
import { redirect } from 'next/navigation'
import { db } from '@/db/client'
import { AuthError, requestOtp, verifyOtp } from '@/server/auth/otp'
import { otpTransport } from '@/server/auth/transport'
import { defaultDestination } from '@/server/auth/destination'
import {
  clearSessionCookie,
  createSession,
  readSessionCookie,
  revokeSession,
  setSessionCookie,
} from '@/server/auth/session'

export interface AuthFormState {
  step: 'identify' | 'code'
  identifier?: string
  message?: string
  /** Fora de producao mostra-se o codigo, para nao travar o desenvolvimento. */
  devCode?: string
}

export async function sendCode(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const identifier = String(formData.get('identificador') ?? '')

  try {
    const result = await requestOtp(db(), identifier, otpTransport())
    return {
      step: 'code',
      identifier: result.identifier,
      message: `Enviamos um codigo para ${result.identifier}. E valido durante 10 minutos.`,
      devCode: result.devCode,
    }
  } catch (error) {
    if (error instanceof AuthError) {
      return { step: 'identify', identifier, message: error.message }
    }
    throw error
  }
}

export async function confirmCode(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const identifier = String(formData.get('identificador') ?? '')
  const code = String(formData.get('codigo') ?? '').trim()
  // US-001: o utilizador volta exatamente ao ponto onde estava antes de entrar.
  // Vazio quando nao ha destino pedido: nesse caso decide o papel de quem entrou.
  const continuar = String(formData.get('continuar') ?? '')

  let destination: string
  try {
    const { userId } = await verifyOtp(db(), identifier, code)
    const headerList = await headers()
    const { token, expiresAt } = await createSession(db(), userId, {
      userAgent: headerList.get('user-agent'),
      ip: headerList.get('x-forwarded-for'),
    })
    await setSessionCookie(token, expiresAt)
    destination = await defaultDestination(db(), userId)
  } catch (error) {
    if (error instanceof AuthError) {
      return { step: 'code', identifier, message: error.message }
    }
    throw error
  }

  // So caminhos internos: um destino absoluto seria um redirecionamento aberto.
  redirect((continuar.startsWith('/') ? continuar : destination) as Route)
}


/**
 * Terminar sessao.
 *
 * Revoga a sessao na base ANTES de apagar o cookie: se so o cookie fosse apagado, o
 * token continuaria valido para quem o tivesse copiado. A ordem inversa deixaria uma
 * janela em que o utilizador ja nao tem cookie mas a sessao ainda vale.
 */
export async function signOut(): Promise<void> {
  const token = await readSessionCookie()
  if (token) await revokeSession(db(), token)
  await clearSessionCookie()
  redirect('/')
}
