import Link from 'next/link'
import type { Metadata } from 'next'
import { POLICY_VERSION } from '@/core/privacy/policy'

export const metadata: Metadata = {
  title: 'Politica de cookies',
  description: 'Que cookies a Prihora usa, para que servem e quanto tempo duram.',
}

/**
 * Politica de cookies.
 *
 * A lista abaixo e completa: sao os dois unicos cookies que a plataforma escreve. Nao ha
 * banner de cookies porque nao ha nada a consentir — ambos sao estritamente necessarios
 * ao funcionamento pedido, e o artigo 5.º/3 da diretiva ePrivacy dispensa consentimento
 * nesse caso. No dia em que existir analytics ou publicidade, passa a haver banner, e
 * esta pagina tem de mudar antes disso.
 */
export default function CookiesPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Politica de cookies</h1>
      <p className="mt-3 text-sm text-ink-faint">Versao {POLICY_VERSION}</p>

      <p className="mt-6 text-lg text-ink-soft">
        A Prihora usa dois cookies. Nenhum serve para publicidade, nenhum e de terceiros,
        e nenhum o segue para fora deste site.
      </p>

      <div className="mt-10 overflow-x-auto">
        <table className="w-full min-w-lg border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line-strong">
              <th className="py-2 pr-4 font-medium">Cookie</th>
              <th className="py-2 pr-4 font-medium">Para que serve</th>
              <th className="py-2 pr-4 font-medium">Duracao</th>
            </tr>
          </thead>
          <tbody className="text-ink-soft">
            <tr className="border-b border-line align-top">
              <td className="py-3 pr-4 font-mono text-xs text-ink">prihora_session</td>
              <td className="py-3 pr-4">
                Mante-lo com sessao iniciada. Guarda apenas uma chave aleatoria — nem o
                seu nome, nem o email, nem nada sobre si. Nao e legivel por codigo da
                pagina.
              </td>
              <td className="py-3 pr-4">30 dias</td>
            </tr>
            <tr className="border-b border-line align-top">
              <td className="py-3 pr-4 font-mono text-xs text-ink">prihora_origem</td>
              <td className="py-3 pr-4">
                Regista como chegou a pagina de cada profissional — por link partilhado ou
                pela busca. Serve para o profissional saber de onde vem quem o procura, e
                para que uma futura comissao so possa incidir sobre clientes que a
                plataforma trouxe de novo. Nao contem nada que o identifique.
              </td>
              <td className="py-3 pr-4">90 dias</td>
            </tr>
          </tbody>
        </table>
      </div>

      <section className="mt-12">
        <h2 className="text-2xl font-semibold tracking-tight">Porque nao ha banner</h2>
        <p className="mt-4 text-ink-soft">
          Porque nao ha nada a consentir. Ambos os cookies sao necessarios para o site
          fazer o que lhe pediu — manter a sessao e registar a origem da visita — e a lei
          dispensa consentimento nesse caso.
        </p>
        <p className="mt-3 text-ink-soft">
          Um banner que aparece para pedir autorizacao por dois cookies necessarios nao
          protege ninguem: treina as pessoas a carregar em &laquo;aceitar&raquo; sem ler,
          incluindo nos sites onde ha mesmo alguma coisa a recusar.
        </p>
        <p className="mt-3 text-ink-soft">
          Se algum dia usarmos analise de utilizacao ou publicidade, isso passa a depender
          do seu consentimento e havera onde o dar e retirar — no{' '}
          <Link href="/conta" className="text-brand underline">
            painel de consentimentos
          </Link>
          , que ja existe e ja lista essas finalidades como ainda nao usadas.
        </p>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-semibold tracking-tight">Como os apagar</h2>
        <p className="mt-4 text-ink-soft">
          Pode apaga-los nas definicoes do navegador, a qualquer momento. Apagar o cookie
          de sessao termina a sessao; apagar o de origem faz com que a proxima visita
          conte como nova. Nenhuma marcacao se perde.
        </p>
      </section>

      <p className="mt-14 border-t border-line pt-6 text-sm text-ink-faint">
        Ver tambem a{' '}
        <Link href="/privacidade" className="text-brand underline">
          politica de privacidade
        </Link>{' '}
        e os{' '}
        <Link href="/termos" className="text-brand underline">
          termos de utilizacao
        </Link>
        .
      </p>
    </main>
  )
}
