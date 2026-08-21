/**
 * B2 — Profissionais: verificacao, estado e destaque manual.
 *
 * RN-010: suspender retira do marketplace de imediato; as marcacoes confirmadas
 * mantem-se e sao sinalizadas. A coluna de marcacoes futuras existe exatamente para
 * quem suspende ver o que fica por resolver antes de carregar no botao.
 */
import Link from 'next/link'
import type { Metadata, Route } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { listProfessionals } from '@/server/admin/queries'
import { Badge, Card, EmptyState, Input, PageHeader, Select } from '@/ui/index'
import { ManualBoostForm, ProfessionalStatusControls } from '@/app/admin/forms'

export const metadata: Metadata = { title: 'Profissionais', robots: { index: false } }
export const dynamic = 'force-dynamic'

const STATUS: Record<string, { label: string; tone: 'brand' | 'positive' | 'warn' | 'danger' | 'neutral' }> = {
  draft: { label: 'Rascunho', tone: 'neutral' },
  active: { label: 'Ativo', tone: 'positive' },
  paused: { label: 'Em pausa', tone: 'warn' },
  suspended: { label: 'Suspenso', tone: 'danger' },
  dormant: { label: 'Dormente', tone: 'warn' },
}

const VERIFICATION: Record<string, { label: string; tone: 'brand' | 'positive' | 'warn' | 'danger' }> = {
  pending: { label: 'Por verificar', tone: 'warn' },
  in_review: { label: 'Em analise', tone: 'brand' },
  verified: { label: 'Verificado', tone: 'positive' },
  rejected: { label: 'Rejeitado', tone: 'danger' },
}

export default async function ProfissionaisPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; verificacao?: string }>
}) {
  const user = await requireAdminPage('staff')
  const isAdmin = user.roles.includes('admin')
  const query = await searchParams

  const professionals = await listProfessionals(db(), {
    term: query.q,
    status: query.estado || undefined,
    verification: query.verificacao || undefined,
  })

  return (
    <>
      <PageHeader
        title="Profissionais"
        description={`${professionals.length} resultado(s). Por verificar aparecem primeiro.`}
      />

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-faint">
          Procurar
          <Input name="q" defaultValue={query.q ?? ''} placeholder="nome ou link" className="mt-1 w-56" />
        </label>
        <label className="text-xs text-ink-faint">
          Estado
          <Select name="estado" defaultValue={query.estado ?? ''} className="mt-1 w-40">
            <option value="">Todos</option>
            {Object.entries(STATUS).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-ink-faint">
          Verificacao
          <Select name="verificacao" defaultValue={query.verificacao ?? ''} className="mt-1 w-40">
            <option value="">Todas</option>
            {Object.entries(VERIFICATION).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </Select>
        </label>
        <button
          type="submit"
          className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
        >
          Filtrar
        </button>
      </form>

      {professionals.length === 0 ? (
        <EmptyState title="Sem resultados" reason="Alargue os filtros ou limpe a pesquisa." />
      ) : (
        <ul className="space-y-3">
          {professionals.map((professional) => {
            const status = STATUS[professional.status] ?? { label: professional.status, tone: 'neutral' as const }
            const verification = VERIFICATION[professional.verificationStatus] ?? {
              label: professional.verificationStatus,
              tone: 'warn' as const,
            }

            return (
              <li key={professional.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {professional.displayName}
                        <Badge tone={status.tone}>{status.label}</Badge>
                        <Badge tone={verification.tone}>{verification.label}</Badge>
                        {/* AD-08: telefone verificado e metade do criterio. */}
                        {!professional.phoneVerified && <Badge tone="warn">Telemovel por confirmar</Badge>}
                      </p>

                      <p className="mt-1 text-sm text-ink-soft">
                        <Link href={`/${professional.slug}` as Route} className="underline">
                          /{professional.slug}
                        </Link>
                        {professional.city && ` · ${professional.city}`}
                        {' · '}completude {professional.completenessScore}
                        {' · '}
                        {professional.activeServices} servico(s)
                      </p>

                      <p className="mt-1 text-xs text-ink-faint">
                        {professional.upcomingAppointments} marcacao(oes) futura(s)
                        {professional.lastSeenAt
                          ? ` · visto a ultima vez em ${professional.lastSeenAt.toLocaleDateString('pt-PT')}`
                          : ' · nunca entrou'}
                      </p>

                      {professional.suspensionReason && (
                        <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                          Suspenso: {professional.suspensionReason}
                        </p>
                      )}
                      {professional.verificationNotes && (
                        <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-sm text-ink-soft">
                          {professional.verificationNotes}
                        </p>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="shrink-0 space-y-3">
                        <ProfessionalStatusControls id={professional.id} status={professional.status} />
                        <ManualBoostForm id={professional.id} value={professional.manualBoost} />
                      </div>
                    )}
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
