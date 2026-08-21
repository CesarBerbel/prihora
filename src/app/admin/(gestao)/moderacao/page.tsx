/**
 * B5 — Fila de moderacao (US-090).
 *
 * Ordenada por risco e depois por antiguidade: um item denunciado espera menos do que
 * um que ninguem sinalizou. Toda decisao fica na auditoria com autor e data.
 */
import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { listModerationQueue } from '@/server/admin/queries'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'
import { ModerationDecision, VerificationDecision } from '@/app/admin/forms'

export const metadata: Metadata = { title: 'Moderacao', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function ModeracaoPage() {
  await requireAdminPage('staff')
  const items = await listModerationQueue(db())

  return (
    <>
      <PageHeader
        title="Moderacao"
        description="Perfis por verificar e portfolio por aprovar, do mais arriscado ao mais antigo."
      />

      {items.length === 0 ? (
        <EmptyState title="Fila vazia" reason="Nada a decidir de momento." />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {item.title}
                      <Badge tone={item.kind === 'professional' ? 'brand' : 'neutral'}>
                        {item.kind === 'professional' ? 'Perfil' : 'Portfolio'}
                      </Badge>
                      {item.openReports > 0 && (
                        <Badge tone="danger">{item.openReports} denuncia(s)</Badge>
                      )}
                    </p>
                    {item.detail && <p className="mt-1 text-sm text-ink-soft">{item.detail}</p>}
                    <p className="mt-1 text-xs text-ink-faint">
                      <Link href={`/${item.professionalSlug}` as Route} className="underline">
                        /{item.professionalSlug}
                      </Link>
                      {' · '}
                      {item.createdAt.toLocaleDateString('pt-PT')}
                    </p>
                    {item.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        className="mt-3 max-h-48 rounded-lg object-cover"
                      />
                    )}
                  </div>

                  <div className="shrink-0">
                    {item.kind === 'professional' ? (
                      <VerificationDecision id={item.id} />
                    ) : (
                      <ModerationDecision id={item.id} kind="portfolio_item" />
                    )}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
