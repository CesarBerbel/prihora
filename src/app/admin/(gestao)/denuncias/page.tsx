/** B6 — Denuncias: fila, triagem e resolucao. */
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { listReports } from '@/server/admin/queries'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'
import { ReportDecision } from '@/app/admin/forms'

export const metadata: Metadata = { title: 'Denuncias', robots: { index: false } }
export const dynamic = 'force-dynamic'

const STATUS: Record<string, { label: string; tone: 'warn' | 'brand' | 'positive' | 'neutral' }> = {
  open: { label: 'Aberta', tone: 'warn' },
  in_review: { label: 'Em analise', tone: 'brand' },
  resolved: { label: 'Resolvida', tone: 'positive' },
  dismissed: { label: 'Arquivada', tone: 'neutral' },
}

export default async function DenunciasPage() {
  await requireAdminPage('staff')
  const reports = await listReports(db())

  return (
    <>
      <PageHeader title="Denuncias" description="Triagem por antiguidade, abertas primeiro." />

      {reports.length === 0 ? (
        <EmptyState
          title="Sem denuncias"
          reason="A denuncia esta acessivel no perfil publico e no detalhe da marcacao."
        />
      ) : (
        <ul className="space-y-3">
          {reports.map((report) => {
            const status = STATUS[report.status] ?? { label: report.status, tone: 'neutral' as const }
            return (
              <li key={report.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {report.reason}
                        <span className="text-ink-soft">
                          {' '}
                          · {report.targetLabel ?? `${report.targetType} ${report.targetId.slice(0, 8)}`}
                        </span>
                      </p>
                      {report.description && (
                        <p className="mt-1 text-sm text-ink-soft">{report.description}</p>
                      )}
                      <p className="mt-1 text-xs text-ink-faint">
                        {report.reporterName ?? 'Anonimo'} · {report.createdAt.toLocaleString('pt-PT')}
                      </p>
                      {report.resolution && (
                        <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
                          {report.resolution}
                          {report.resolvedByName && ` — ${report.resolvedByName}`}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 space-y-2 text-right">
                      <Badge tone={status.tone}>{status.label}</Badge>
                      <ReportDecision id={report.id} status={report.status} />
                    </div>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
