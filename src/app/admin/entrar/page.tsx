/**
 * Entrada do backoffice.
 *
 * Separada da entrada normal por tres razoes, e nao por estetica:
 *   1. nunca cria contas — a entrada publica cria, esta so autentica quem ja existe;
 *   2. a sessao que abre dura 12 horas, e nao 30 dias;
 *   3. trata "conta inexistente" e "conta sem acesso" com a mesma mensagem, para nao
 *      servir de oraculo a quem procura descobrir quem tem as chaves.
 *
 * Vive fora do grupo `(gestao)` para nao cair no guarda que protege todo o resto de
 * `/admin` — de outra forma, a propria pagina de entrada exigiria estar autenticado.
 */
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { currentAdminLevel } from './actions'
import { AdminLoginForm } from './login-form'

export const metadata: Metadata = {
  title: 'Backoffice',
  robots: { index: false, follow: false },
}
export const dynamic = 'force-dynamic'

export default async function AdminEntrarPage() {
  // Quem ja tem acesso nao tem nada a fazer aqui.
  if (await currentAdminLevel()) redirect('/admin')

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <p className="text-sm font-semibold tracking-widest text-brand uppercase">
        Prihora · backoffice
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Entrada de equipa</h1>
      <p className="mt-2 text-sm text-ink-soft">
        Area reservada. Enviamos um codigo para o contacto da sua conta de equipa.
      </p>

      <div className="mt-8">
        <AdminLoginForm />
      </div>

      <p className="mt-8 border-t border-line pt-6 text-sm text-ink-faint">
        As contas de equipa sao atribuidas na base de dados. Nao ha registo por aqui — se
        precisa de acesso, fale com quem administra a plataforma.
      </p>
    </main>
  )
}
