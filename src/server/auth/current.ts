/**
 * Quem esta autenticado, e o que pode fazer.
 *
 * `requireProfessional` e a fronteira do painel: tudo o que le ou escreve a agenda
 * passa por aqui, para que a autorizacao nunca dependa de um identificador vindo do
 * pedido (doc 09, 9.4).
 */
import { redirect } from 'next/navigation'
import { db } from '@/db/client'
import { readSessionCookie, resolveSession, type CurrentUser } from './session'

export async function currentUser(): Promise<CurrentUser | null> {
  return resolveSession(db(), await readSessionCookie())
}

export async function requireUser(returnTo = '/painel'): Promise<CurrentUser> {
  const user = await currentUser()
  if (!user) redirect(`/entrar?continuar=${encodeURIComponent(returnTo)}`)
  return user
}

export interface ProfessionalContext {
  user: CurrentUser
  professionalId: string
}

export async function requireProfessional(returnTo = '/painel'): Promise<ProfessionalContext> {
  const user = await requireUser(returnTo)

  if (!user.professionalId) {
    // Quem trabalha no backoffice nao tem agenda propria, e mandar essa pessoa criar um
    // perfil de profissional que nunca vai usar e o pior destino possivel. Vai para a
    // area onde a sua sessao faz sentido.
    if (user.roles.includes('admin') || user.roles.includes('staff')) redirect('/admin')
    // Os restantes vao para o onboarding, e retomam onde ficaram (O-02).
    redirect('/onboarding')
  }

  return { user, professionalId: user.professionalId }
}

/** Confirma que o perfil profissional pertence mesmo a quem esta autenticado. */
export function assertOwnsProfessional(user: CurrentUser, professionalId: string): void {
  if (user.professionalId !== professionalId && !user.roles.includes('admin')) {
    throw new Error('Sem permissao sobre este perfil profissional.')
  }
}
