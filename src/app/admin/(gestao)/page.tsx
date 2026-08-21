/**
 * Visao geral do backoffice.
 *
 * Mostra o que precisa de accao e o que esta a falhar. As duas ultimas caixas nao sao
 * metricas de vaidade: sao as invariantes do doc 09, 9.3 — um pedido preso ou uma
 * notificacao por entregar significa que alguma coisa parou de funcionar.
 */
import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { loadOverview } from '@/server/admin/queries'
import { Card, PageHeader } from '@/ui/index'

export const metadata: Metadata = { title: 'Backoffice', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function AdminHomePage() {
  await requireAdminPage('staff')
  const overview = await loadOverview(db())

  return (
    <>
      <PageHeader title="Visao geral" description="O que precisa de decisao humana hoje." />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Perfis por verificar"
          value={overview.professionalsPendingVerification}
          href="/admin/moderacao"
          tone={overview.professionalsPendingVerification > 0 ? 'action' : 'calm'}
        />
        <Tile
          label="Denuncias abertas"
          value={overview.openReports}
          href="/admin/denuncias"
          tone={overview.openReports > 0 ? 'action' : 'calm'}
        />
        <Tile
          label="Portfolio por moderar"
          value={overview.pendingPortfolio}
          href="/admin/moderacao"
          tone={overview.pendingPortfolio > 0 ? 'action' : 'calm'}
        />
        <Tile
          label="Profissionais ativos"
          value={overview.activeProfessionals}
          href="/admin/profissionais"
          tone="calm"
        />
      </section>

      <h2 className="mt-8 mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
        Saude do sistema
      </h2>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Doc 09, 9.3: nenhum pedido pode ficar preso em requested. */}
        <Tile
          label="Pedidos presos"
          value={overview.stuckRequests}
          href="/admin/auditoria"
          tone={overview.stuckRequests > 0 ? 'alarm' : 'calm'}
          hint={overview.stuckRequests > 0 ? 'O job de expiracao nao esta a correr.' : undefined}
        />
        <Tile
          label="Notificacoes por entregar"
          value={overview.failedNotifications}
          href="/admin/auditoria"
          tone={overview.failedNotifications > 0 ? 'alarm' : 'calm'}
          hint={overview.failedNotifications > 0 ? 'Ultimos 7 dias.' : undefined}
        />
        {/* RN-113: quem nao mantem a agenda deixa de a poder prometer. */}
        <Tile
          label="Profissionais dormentes"
          value={overview.dormantProfessionals}
          href="/admin/profissionais"
          tone={overview.dormantProfessionals > 0 ? 'action' : 'calm'}
        />
        <Tile
          label="Marcacoes (7 dias)"
          value={overview.appointmentsLast7Days}
          href="/admin/cobertura"
          tone="calm"
        />
      </section>
    </>
  )
}

function Tile({
  label,
  value,
  href,
  tone,
  hint,
}: {
  label: string
  value: number
  href: Route
  tone: 'calm' | 'action' | 'alarm'
  hint?: string
}) {
  const accent =
    tone === 'alarm' ? 'text-danger' : tone === 'action' ? 'text-brand-strong' : 'text-ink'

  return (
    <Link href={href} className="block">
      <Card className="transition-colors hover:border-brand">
        <p className="text-sm text-ink-soft">{label}</p>
        <p className={`mt-1 text-3xl font-semibold tabular-nums ${accent}`}>{value}</p>
        {hint && <p className="mt-1 text-xs text-ink-faint">{hint}</p>}
      </Card>
    </Link>
  )
}
