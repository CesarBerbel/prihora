/**
 * B3 — Estabelecimentos.
 *
 * As tabelas existem desde o marco 0 por decisao de AD-06 (migracao cara depois), mas a
 * interface de equipas so chega na fase 2. Ate la, isto e uma vista de leitura.
 */
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { listEstablishments } from '@/server/admin/queries'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'

export const metadata: Metadata = { title: 'Estabelecimentos', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function EstabelecimentosPage() {
  await requireAdminPage('staff')
  const establishments = await listEstablishments(db())

  return (
    <>
      <PageHeader
        title="Estabelecimentos"
        description="Modelados desde o inicio (AD-06); a gestao de equipas chega na fase 2."
      />

      {establishments.length === 0 ? (
        <EmptyState
          title="Nenhum estabelecimento"
          reason="O alvo inicial e o profissional independente (doc 00)."
        />
      ) : (
        <ul className="space-y-2">
          {establishments.map((establishment) => (
            <li key={establishment.id}>
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {establishment.name}{' '}
                      <Badge tone={establishment.status === 'active' ? 'positive' : 'neutral'}>
                        {establishment.status}
                      </Badge>
                    </p>
                    <p className="mt-1 text-sm text-ink-soft">
                      /{establishment.slug} · {establishment.ownerName}
                    </p>
                  </div>
                  <p className="text-sm text-ink-faint">
                    {establishment.members} membro(s) · desde{' '}
                    {establishment.createdAt.toLocaleDateString('pt-PT')}
                  </p>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
