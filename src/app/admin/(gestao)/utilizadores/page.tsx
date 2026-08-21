/** B1 — Utilizadores: pesquisa e detalhe. */
import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { searchUsers } from '@/server/admin/queries'
import { Badge, Card, EmptyState, Input, PageHeader } from '@/ui/index'

export const metadata: Metadata = { title: 'Utilizadores', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function UtilizadoresPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  await requireAdminPage('staff')
  const { q } = await searchParams
  const users = await searchUsers(db(), q ?? '')

  return (
    <>
      <PageHeader title="Utilizadores" description={`${users.length} resultado(s).`} />

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-faint">
          Procurar
          <Input
            name="q"
            defaultValue={q ?? ''}
            placeholder="nome, email, telemovel ou link"
            className="mt-1 w-72"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
        >
          Procurar
        </button>
      </form>

      {users.length === 0 ? (
        <EmptyState title="Sem resultados" />
      ) : (
        <ul className="space-y-2">
          {users.map((user) => (
            <li key={user.id}>
              <Link href={`/admin/utilizadores/${user.id}` as Route} className="block">
                <Card className="transition-colors hover:border-brand">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {user.name || '(sem nome)'}
                        {user.status === 'suspended' && <Badge tone="danger">Suspensa</Badge>}
                        {user.professionalId && <Badge tone="brand">Profissional</Badge>}
                        {user.roles.includes('admin') && <Badge tone="warn">Admin</Badge>}
                      </p>
                      <p className="mt-1 text-sm text-ink-soft">
                        {[user.email, user.phone].filter(Boolean).join(' · ') || 'sem contacto'}
                      </p>
                    </div>
                    <p className="text-sm text-ink-faint">
                      {user.appointmentsAsClient} marcacao(oes) · desde{' '}
                      {user.createdAt.toLocaleDateString('pt-PT')}
                    </p>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
