/**
 * B9 — Auditoria: quem fez o que, quando.
 *
 * Guarda o estado antes e depois de cada decisao. Sem o "antes", um registo de
 * auditoria diz que algo mudou mas nao o que se perdeu — que e sempre a pergunta.
 */
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { listAudit } from '@/server/admin/audit'
import { Card, EmptyState, Input, PageHeader } from '@/ui/index'

export const metadata: Metadata = { title: 'Auditoria', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function AuditoriaPage({
  searchParams,
}: {
  searchParams: Promise<{ accao?: string; alvo?: string }>
}) {
  await requireAdminPage('staff')
  const query = await searchParams

  const entries = await listAudit(db(), {
    action: query.accao || undefined,
    targetType: query.alvo || undefined,
    limit: 200,
  })

  return (
    <>
      <PageHeader title="Auditoria" description={`${entries.length} registo(s).`} />

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-faint">
          Accao
          <Input name="accao" defaultValue={query.accao ?? ''} placeholder="professional.suspend" className="mt-1 w-56" />
        </label>
        <label className="text-xs text-ink-faint">
          Tipo de alvo
          <Input name="alvo" defaultValue={query.alvo ?? ''} placeholder="professional" className="mt-1 w-40" />
        </label>
        <button
          type="submit"
          className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
        >
          Filtrar
        </button>
      </form>

      {entries.length === 0 ? (
        <EmptyState title="Sem registos" reason="Nenhuma accao corresponde a estes filtros." />
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li key={entry.id}>
              <Card className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{entry.action}</p>
                    <p className="mt-0.5 text-xs text-ink-faint">
                      {entry.actorName ?? entry.actorEmail ?? 'sistema'} · {entry.targetType}
                      {entry.targetId && ` ${entry.targetId.slice(0, 8)}`}
                      {entry.ip && ` · ${entry.ip}`}
                    </p>
                  </div>
                  <p className="text-xs text-ink-faint tabular-nums">
                    {entry.createdAt.toLocaleString('pt-PT')}
                  </p>
                </div>

                {(entry.before !== null || entry.after !== null) && (
                  <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                    {entry.before !== null && (
                      <pre className="overflow-x-auto rounded-lg bg-surface px-3 py-2 text-ink-soft">
                        antes: {JSON.stringify(entry.before)}
                      </pre>
                    )}
                    {entry.after !== null && (
                      <pre className="overflow-x-auto rounded-lg bg-surface px-3 py-2 text-ink-soft">
                        depois: {JSON.stringify(entry.after)}
                      </pre>
                    )}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
