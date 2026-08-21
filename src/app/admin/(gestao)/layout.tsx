import Link from 'next/link'
import { requireAdminPage } from '@/server/admin/guard'
import { signOut } from '@/app/entrar/actions'
import { AdminNavLink } from './nav-link'

const SECTIONS = [
  { href: '/admin', label: 'Visao geral' },
  { href: '/admin/moderacao', label: 'Moderacao' },
  { href: '/admin/denuncias', label: 'Denuncias' },
  { href: '/admin/profissionais', label: 'Profissionais' },
  { href: '/admin/utilizadores', label: 'Utilizadores' },
  { href: '/admin/estabelecimentos', label: 'Estabelecimentos' },
  { href: '/admin/categorias', label: 'Categorias' },
  { href: '/admin/cobertura', label: 'Cobertura' },
  { href: '/admin/auditoria', label: 'Auditoria' },
  { href: '/admin/definicoes', label: 'Definicoes' },
] as const

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Doc 09, 9.4: a autorizacao e verificada no servidor a cada pedido. Este guarda
  // protege a navegacao; cada accao volta a verificar por conta propria.
  const user = await requireAdminPage('staff')
  const level = user.roles.includes('admin') ? 'admin' : 'staff'

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface-raised">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-6 py-3">
          <Link href="/admin" className="text-sm font-semibold tracking-widest text-brand uppercase">
            Prihora · backoffice
          </Link>
          <nav className="flex flex-1 flex-wrap gap-1">
            {SECTIONS.map((section) => (
              <AdminNavLink key={section.href} href={section.href}>
                {section.label}
              </AdminNavLink>
            ))}
          </nav>
          <span className="text-sm text-ink-faint">
            {user.name || user.email} · {level}
          </span>
          {/* Sessao de 12 horas: sair tem de estar a mao, nao escondido num menu. */}
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-lg px-2 py-1.5 text-sm text-ink-soft transition-colors hover:bg-brand-soft hover:text-ink"
            >
              Sair
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  )
}
