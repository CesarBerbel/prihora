import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listServices } from '@/server/agenda/queries'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'
import { PortfolioUploader, PortfolioItemForm } from './forms'

export const metadata: Metadata = { title: 'Portfolio' }
export const dynamic = 'force-dynamic'

const STATUS: Record<string, { label: string; tone: 'positive' | 'warn' | 'danger' }> = {
  approved: { label: 'Publicado', tone: 'positive' },
  pending: { label: 'Em moderacao', tone: 'warn' },
  rejected: { label: 'Recusado', tone: 'danger' },
}

export default async function PortfolioPage() {
  const { professionalId } = await requireProfessional('/painel/portfolio')
  const sql = db()

  const [items, services] = await Promise.all([
    sql<
      {
        id: string
        image_url: string
        title: string | null
        service_id: string | null
        is_cover: boolean
        moderation_status: string
      }[]
    >`
      SELECT id, image_url, title, service_id, is_cover, moderation_status::text AS moderation_status
        FROM portfolio_items WHERE professional_id = ${professionalId}
       ORDER BY is_cover DESC, sort_order, created_at DESC
    `,
    listServices(sql, professionalId),
  ])

  return (
    <>
      <PageHeader
        title="Portfolio"
        description="Os trabalhos que aparecem no seu perfil. Tres chegam para entrar nas buscas."
      />

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section>
          {items.length === 0 ? (
            <EmptyState
              title="Ainda sem trabalhos"
              reason="Em beleza, quem procura quer ver antes de decidir. Tres fotos mudam o perfil por completo."
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => (
                <li key={item.id}>
                  <Card className="p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${item.image_url}?t=card`}
                      alt={item.title ?? 'Trabalho'}
                      className="aspect-square w-full rounded-lg object-cover"
                      loading="lazy"
                    />

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge tone={STATUS[item.moderation_status]?.tone ?? 'warn'}>
                        {STATUS[item.moderation_status]?.label ?? item.moderation_status}
                      </Badge>
                      {item.is_cover && <Badge tone="brand">Capa</Badge>}
                    </div>

                    <div className="mt-3">
                      <PortfolioItemForm
                        id={item.id}
                        title={item.title ?? ''}
                        serviceId={item.service_id}
                        isCover={item.is_cover}
                        services={services.map((s) => ({ id: s.id, name: s.name }))}
                      />
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside>
          <Card>
            <h2 className="text-sm font-semibold">Carregar trabalhos</h2>
            <p className="mt-1 mb-4 text-sm text-ink-soft">
              Ate dez de cada vez. Removemos automaticamente a localizacao guardada nas fotos.
            </p>
            <PortfolioUploader />
          </Card>
        </aside>
      </div>
    </>
  )
}
