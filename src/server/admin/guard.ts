/**
 * Autorizacao do backoffice.
 *
 * Doc 09, 9.4: a autorizacao e verificada em cada pedido, no servidor, por recurso —
 * nunca por ocultacao na interface. Por isso cada accao chama o guarda outra vez, e nao
 * confia em ter chegado a partir de um ecra que so um admin veria.
 *
 * Dois niveis:
 *   staff — ve tudo, modera e resolve denuncias;
 *   admin — alem disso, suspende contas, verifica profissionais, mexe na taxonomia,
 *           nas feature flags e usa a impersonacao de suporte.
 *
 * A separacao segue o espirito de RN-008: quem trata do dia a dia nao precisa das
 * chaves que mudam o estado do negocio.
 */
import { notFound, redirect } from 'next/navigation'
import { currentUser } from '@/server/auth/current'
import type { CurrentUser } from '@/server/auth/session'

export type AdminLevel = 'staff' | 'admin'

export class ForbiddenError extends Error {
  readonly code = 'FORBIDDEN'
  readonly httpStatus = 403
  constructor(message = 'Sem permissao para esta operacao.') {
    super(message)
    this.name = 'ForbiddenError'
  }
}

export function hasLevel(user: CurrentUser | null, level: AdminLevel): boolean {
  if (!user) return false
  if (user.roles.includes('admin')) return true
  return level === 'staff' && user.roles.includes('staff')
}

/**
 * Exige acesso ao backoffice para renderizar um ecra.
 *
 * Sem sessao, manda para a entrada do backoffice — e o caminho util para quem trabalha
 * aqui. Com sessao mas sem o papel, devolve 404 e nao 403: nao ha nada a ganhar em
 * confirmar a um utilizador qualquer que existe uma area onde ele nao entra.
 */
export async function requireAdminPage(level: AdminLevel = 'staff'): Promise<CurrentUser> {
  const user = await currentUser()
  if (!user) redirect('/admin/entrar')
  if (!hasLevel(user, level)) notFound()
  return user
}

/** Exige acesso numa accao de escrita. Lanca, para o formulario mostrar a razao. */
export async function requireAdminAction(level: AdminLevel = 'staff'): Promise<CurrentUser> {
  const user = await currentUser()
  if (!hasLevel(user, level)) throw new ForbiddenError()
  return user!
}
