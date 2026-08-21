/**
 * Para onde vai alguem que acabou de entrar sem ter pedido nada em concreto.
 *
 * Mandar toda a gente para `/painel` mandava um administrador sem perfil de
 * profissional para o onboarding — a criar um perfil que nunca vai usar. Cada papel tem
 * um sitio onde a sessao faz sentido, e e para la que vai.
 *
 * Vive fora da accao de entrada para poder ser testado: sao tres ramos, e o que estava
 * errado era precisamente um deles.
 */
import type { Queryable } from '@/db/client'

export async function defaultDestination(sql: Queryable, userId: string): Promise<string> {
  const [row] = await sql<{ roles: string[]; professional_id: string | null }[]>`
    SELECT u.roles,
           (SELECT p.id FROM professionals p WHERE p.user_id = u.id LIMIT 1) AS professional_id
      FROM users u WHERE u.id = ${userId}
  `
  if (!row) return '/marcacoes'

  // Quem trabalha no backoffice vai para o backoffice, mesmo que tambem tenha perfil de
  // profissional: e a area onde as permissoes que tem fazem diferenca.
  if (row.roles.includes('admin') || row.roles.includes('staff')) return '/admin'
  return row.professional_id ? '/painel' : '/marcacoes'
}
