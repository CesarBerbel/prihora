import Link from 'next/link'

/**
 * A faixa minima: so a marca, a ligar a home.
 *
 * Existe para os ecras de foco — entrar e onboarding — onde a navegacao completa nao
 * cabe. Durante o registo, uma barra com cinco seccoes convida a sair a meio (doc 13,
 * §13.2, principio 4); mas nao ter saida nenhuma tambem nao serve, porque quem chega ali
 * por engano fica sem forma de voltar sem mexer na barra de enderecos.
 *
 * O logotipo e a resposta: uma unica saida, a que toda a gente ja sabe usar, e que nao
 * compete com o unico botao do ecra.
 */
export function BrandBar() {
  return (
    <header className="border-b border-line bg-surface-raised">
      <div className="mx-auto max-w-5xl px-6 py-3">
        <Link href="/" className="text-sm font-semibold tracking-widest text-brand uppercase">
          Prihora
        </Link>
      </div>
    </header>
  )
}
