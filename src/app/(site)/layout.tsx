import Link from 'next/link'
import type { Route } from 'next'
import { db } from '@/db/client'
import { currentUser } from '@/server/auth/current'
import { marketplaceCoverage } from '@/server/admin/queries'
import { hasLevel } from '@/server/admin/guard'
import { UserMenu, type UserMenuLink } from '@/ui/user-menu'
import { POLICY_VERSION } from '@/core/privacy/policy'
import { formatZones } from './zones'

/**
 * O site publico: home, busca, paginas de explicacao e paginas legais.
 *
 * Vive num grupo de rotas para poder ter cabecalho e rodape proprios sem mudar nenhum
 * endereco — `(site)` nao aparece nas URLs.
 *
 * Inclui o perfil publico de cada profissional (`/:slug`) e o funil de reserva.
 *
 * Estiveram de fora, com o argumento de que o perfil e a landing page DELE — indexavel e
 * partilhada na bio do Instagram (doc 01, §1.5 fase C) — e que a nossa navegacao por
 * cima a transformaria numa pagina nossa. O argumento nao estava errado, estava
 * incompleto: quem chega ao perfil por um link partilhado nao tem, sem isto, nenhuma
 * forma de chegar a sua conta ou de terminar sessao. Ficava preso numa pagina sem saidas.
 *
 * A faixa e discreta e o nome do profissional continua a ser o titulo do ecra. O custo e
 * duas consultas por render — a sessao e o interruptor do marketplace —, ambas indexadas.
 */

const NAV = [
  { href: '/como-funciona', label: 'Como funciona' },
  { href: '/profissionais', label: 'Para profissionais' },
  { href: '/perguntas', label: 'Perguntas' },
] as const

const FOOTER_LEGAL = [
  { href: '/privacidade', label: 'Privacidade' },
  { href: '/termos', label: 'Termos' },
  { href: '/cookies', label: 'Cookies' },
] as const

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const sql = db()
  const [user, coverage] = await Promise.all([currentUser(), marketplaceCoverage(sql)])

  /**
   * O que fica a vista no cabecalho, e o que vive dentro do menu do nome.
   *
   * A vista fica apenas a AREA DE TRABALHO de quem esta a ver — o painel, ou o
   * backoffice. Tudo o que e da conta (marcacoes, privacidade, terminar sessao) vive
   * dentro do menu: sao coisas que se procuram debaixo do proprio nome, e nao atalhos
   * que se queiram sempre a frente.
   *
   * Um cliente sem perfil de profissional nao tem area de trabalho nenhuma, e por isso
   * nao tem link nenhum a vista — so o nome. Nao e um caso omisso: e o correcto.
   *
   * Quem tem acesso ao backoffice ve o backoffice e mais nada. Nao tem agenda propria, e
   * oferecer-lhe "As minhas marcacoes" so leva a um ecra vazio ou, pior, ao onboarding.
   */
  const staff = hasLevel(user, 'staff')
  const workspace = staff
    ? { href: '/admin', label: 'Area administrativa' }
    : user?.professionalId
      ? { href: '/painel', label: 'Painel' }
      : null

  /**
   * As marcacoes e a conta estao SEMPRE no menu, seja quem for.
   *
   * Antes tirava-as a quem trabalha no backoffice, com o argumento de que essa pessoa
   * nao tem agenda. Estava errado: `/marcacoes` e o lado CLIENTE, e quem trabalha aqui
   * tambem marca uma unha. E a conta e onde se exportam e apagam os proprios dados —
   * nao ha ninguem a quem isso nao pertenca.
   *
   * As areas de trabalho e que dependem do papel; a conta e de toda a gente.
   */
  const menuLinks: UserMenuLink[] = [
    ...(workspace ? [workspace] : []),
    { href: '/marcacoes', label: 'As minhas marcacoes' },
    { href: '/conta', label: 'Conta e privacidade' },
  ]

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line bg-surface-raised">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-3 px-6 py-3">
          <Link href="/" className="text-sm font-semibold tracking-widest text-brand uppercase">
            Prihora
          </Link>

          <nav className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {/* A busca responde em qualquer sitio: onde nao ha ninguem, mostra os mais
                proximos e di-lo. So desaparece com o interruptor geral desligado. */}
            {coverage.open && (
              <Link href="/procurar" className="text-ink-soft hover:text-brand">
                Procurar
              </Link>
            )}
            {NAV.map((item) => (
              <Link key={item.href} href={item.href as Route} className="text-ink-soft hover:text-brand">
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3 text-sm">
            {user ? (
              <>
                {workspace && (
                  <Link href={workspace.href as Route} className="font-medium hover:text-brand">
                    {workspace.label}
                  </Link>
                )}
                {/* Quem tem sessao iniciada tem sempre o nome e a saida a vista, aqui
                    como no painel: e o mesmo componente. Um site publico onde nao se
                    consegue sair sem ir a outra area e uma armadilha. */}
                <UserMenu
                  name={user.name || user.email || user.phone || 'A minha conta'}
                  secondary={user.name ? (user.email ?? user.phone) : null}
                  links={menuLinks}
                />
              </>
            ) : (
              /*
                So "Entrar". O convite para criar conta ja esta em toda a parte onde faz
                sentido — no titulo da home, no fim da home e na pagina para profissionais
                — e repeti-lo no cabecalho competia com o unico botao de que precisa quem
                ja e cliente. Quem chega a "Entrar" sem conta encontra la a ligacao.
              */
              <Link
                href="/entrar"
                className="rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand-strong"
              >
                Entrar
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1">{children}</div>

      <footer className="mt-16 border-t border-line bg-surface-raised">
        <div className="mx-auto max-w-5xl px-6 py-10">
          <div className="flex flex-wrap gap-x-12 gap-y-6">
            <div className="min-w-48 flex-1">
              <p className="text-sm font-semibold tracking-widest text-brand uppercase">Prihora</p>
              <p className="mt-2 max-w-xs text-sm text-ink-soft">
                Agenda e pagina publica para profissionais de beleza, estetica e bem-estar em Portugal.
              </p>
            </div>

            <nav className="text-sm">
              <p className="font-medium">Produto</p>
              <ul className="mt-2 space-y-1.5 text-ink-soft">
                {NAV.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href as Route} className="hover:text-brand">
                      {item.label}
                    </Link>
                  </li>
                ))}
                {coverage.open && (
                  <li>
                    <Link href="/procurar" className="hover:text-brand">
                      Procurar
                    </Link>
                  </li>
                )}
              </ul>
            </nav>

            <nav className="text-sm">
              <p className="font-medium">Legal</p>
              <ul className="mt-2 space-y-1.5 text-ink-soft">
                {FOOTER_LEGAL.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href as Route} className="hover:text-brand">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <p className="mt-8 border-t border-line pt-6 text-xs text-ink-faint">
            Prihora · Portugal · Politica de dados na versao {POLICY_VERSION}.{' '}
            {coverage.open
              ? coverage.zones.length > 0
                ? `Ha mais profissionais em ${formatZones(coverage.zones)}; noutras zonas, a busca mostra os mais proximos.`
                : 'Busca publica disponivel.'
              : 'A busca publica ainda nao esta disponivel; o link direto de cada profissional ja funciona.'}
          </p>
        </div>
      </footer>
    </div>
  )
}
