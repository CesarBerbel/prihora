import Link from 'next/link'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { countPendingRequests } from '@/server/agenda/queries'
import { UserMenu } from '@/ui/user-menu'
import { PanelNav, type NavGroup } from './nav'

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const { user, professionalId } = await requireProfessional()
  const pending = await countPendingRequests(db(), professionalId)

  /**
   * Os grupos, por PERGUNTA e nao por tipo de dados.
   *
   * "O que tenho para fazer" (Agenda), "o que vendo e quando" (Servicos), "quem sou para
   * quem me procura" (Perfil). Relatorios e Clientes ficam soltos porque nao pertencem a
   * nenhum: sao destinos unicos, e um submenu com um item so e uma porta a mais.
   *
   * O contador de pedidos sobe ate ao rotulo do grupo. Um pedido por responder expira
   * sozinho (RN-063), e o profissional tem de o ver sem abrir nada.
   */
  const groups: NavGroup[] = [
    { label: 'Painel', href: '/painel' },
    {
      label: 'Agenda',
      href: '/painel/agenda',
      items: [
        { href: '/painel/agenda', label: 'Agenda do dia' },
        { href: '/painel/pedidos', label: 'Pedidos por responder', badge: pending || undefined },
        { href: '/painel/agenda/nova', label: 'Nova marcacao' },
        { href: '/painel/ausencias', label: 'Ausencias e ferias' },
      ],
    },
    {
      label: 'Servicos',
      href: '/painel/servicos',
      items: [
        { href: '/painel/servicos', label: 'Os meus servicos' },
        { href: '/painel/servicos/novo', label: 'Novo servico' },
        { href: '/painel/horarios', label: 'Horario da semana' },
        { href: '/painel/definicoes', label: 'Definicoes de marcacao' },
      ],
    },
    { label: 'Clientes', href: '/painel/clientes' },
    {
      label: 'Perfil',
      href: '/painel/perfil',
      items: [
        { href: '/painel/perfil', label: 'Perfil publico' },
        { href: '/painel/portfolio', label: 'Portfolio' },
        { href: '/painel/avaliacoes', label: 'Avaliacoes' },
      ],
    },
    { label: 'Relatorios', href: '/painel/relatorios' },
  ]

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface-raised">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-6 py-3">
          <Link href="/painel" className="text-sm font-semibold tracking-widest text-brand uppercase">
            Prihora
          </Link>

          <PanelNav groups={groups} />

          <UserMenu
            name={user.name || user.email || user.phone || 'A minha conta'}
            secondary={user.name ? (user.email ?? user.phone) : null}
            links={[
              { href: '/', label: 'Ver o site' },
              { href: '/marcacoes', label: 'As minhas marcacoes' },
              { href: '/conta', label: 'Conta e privacidade' },
            ]}
          />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </div>
  )
}
