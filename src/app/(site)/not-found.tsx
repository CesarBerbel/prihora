import Link from 'next/link'
import { EmptyState } from '@/ui/index'

/**
 * O 404 do site publico.
 *
 * Existe pela mesma razao que o cabecalho existe em todas as paginas: a pagina onde e
 * mais provavel alguem se perder era a unica sem qualquer forma de sair. Quem escreve um
 * link de perfil com uma letra a mais recebia um ecra vazio e nao tinha para onde ir.
 *
 * Renderiza dentro do layout do grupo, por isso herda a faixa e o rodape.
 */
export default function SiteNotFound() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-20">
      <EmptyState
        title="Nao encontramos esta pagina"
        reason="O endereco pode estar errado, ou o perfil pode ter mudado de link. Se o recebeu de alguem, vale a pena confirmar."
        action={
          <Link href="/" className="text-sm font-medium text-brand underline">
            Voltar ao inicio
          </Link>
        }
      />
    </main>
  )
}
