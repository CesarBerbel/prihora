/**
 * B7 — Cobertura geografica e procura sem oferta (US-091).
 *
 * O gate do doc 08 exige >= 40 profissionais ativos com agenda mantida por zona antes
 * de abrir o marketplace la. Este ecra torna essa decisao verificavel: o doc 11 (R-01)
 * trata um marketplace vazio como risco de probabilidade e impacto altos, e a mitigacao
 * so vale se alguem conseguir ver o numero antes de ligar o interruptor.
 */
import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { loadCoverage, loadDemandGaps, listFeatureFlags } from '@/server/admin/queries'
import { Badge, Card, EmptyState, PageHeader } from '@/ui/index'

export const metadata: Metadata = { title: 'Cobertura', robots: { index: false } }
export const dynamic = 'force-dynamic'

/** Doc 08, 8.3. */
const DENSITY_GATE = 40

export default async function CoberturaPage() {
  await requireAdminPage('staff')
  const sql = db()

  const [coverage, gaps, flags] = await Promise.all([
    loadCoverage(sql),
    loadDemandGaps(sql),
    listFeatureFlags(sql),
  ])

  const marketplace = flags.find((f) => f.key === 'marketplace')
  const openZones = Array.isArray(marketplace?.payload.zones)
    ? (marketplace.payload.zones as string[])
    : []

  return (
    <>
      <PageHeader
        title="Cobertura"
        description={`Gate de abertura: ${DENSITY_GATE} profissionais ativos com agenda mantida por zona.`}
      />

      <Card className="mb-6">
        <p className="text-sm text-ink-soft">
          O marketplace esta{' '}
          <strong className="text-ink">{marketplace?.enabled ? 'ligado' : 'desligado'}</strong>
          {marketplace?.enabled &&
            (openZones.length > 0 ? ` em ${openZones.join(', ')}` : ' em todas as zonas')}
          .{' '}
          <Link href="/admin/definicoes" className="text-brand underline">
            Alterar
          </Link>
        </p>
      </Card>

      <h2 className="mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
        Por zona
      </h2>

      {coverage.length === 0 ? (
        <EmptyState title="Sem profissionais registados" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-3xl border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-faint uppercase">
                <th className="py-2 pr-4 font-medium">Zona</th>
                <th className="py-2 pr-4 font-medium">Ativos</th>
                <th className="py-2 pr-4 font-medium">Com agenda</th>
                <th className="py-2 pr-4 font-medium">Listaveis</th>
                <th className="py-2 pr-4 font-medium">Dormentes</th>
                <th className="py-2 pr-4 font-medium">Marcacoes 30d</th>
                <th className="py-2 pr-4 font-medium">Procura sem oferta</th>
                <th className="py-2 font-medium">Gate</th>
              </tr>
            </thead>
            <tbody>
              {coverage.map((zone) => (
                <tr key={zone.municipality} className="border-b border-line/60">
                  <td className="py-2 pr-4 font-medium">
                    {zone.municipality}
                    {openZones.includes(zone.municipality) && (
                      <span className="ml-2">
                        <Badge tone="brand">aberto</Badge>
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4 tabular-nums">{zone.activeProfessionals}</td>
                  <td className="py-2 pr-4 tabular-nums">{zone.withMaintainedAgenda}</td>
                  <td className="py-2 pr-4 tabular-nums">{zone.listable}</td>
                  <td className="py-2 pr-4 tabular-nums">{zone.dormant}</td>
                  <td className="py-2 pr-4 tabular-nums">{zone.appointmentsLast30Days}</td>
                  <td className="py-2 pr-4 tabular-nums">{zone.unmetDemand}</td>
                  <td className="py-2">
                    {zone.meetsDensityGate ? (
                      <Badge tone="positive">cumpre</Badge>
                    ) : (
                      <span className="text-ink-faint tabular-nums">
                        faltam {DENSITY_GATE - zone.withMaintainedAgenda}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mt-8 mb-3 text-sm font-semibold tracking-wide text-ink-faint uppercase">
        Procura sem oferta
      </h2>

      {gaps.length === 0 ? (
        <EmptyState
          title="Sem sinais de procura por satisfazer"
          reason="Enche-se quando a busca abrir: cada pesquisa sem resultados fica aqui registada, para orientar a aquisicao de profissionais."
        />
      ) : (
        <ul className="space-y-2">
          {gaps.map((gap, index) => (
            <li key={index}>
              <Card className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <p className="text-sm">
                    <span className="font-medium">{gap.categoryName ?? gap.query ?? 'busca livre'}</span>
                    {gap.municipality && <span className="text-ink-soft"> · {gap.municipality}</span>}
                  </p>
                  <p className="text-sm text-ink-faint tabular-nums">
                    {gap.occurrences} busca(s) · ultima em {gap.lastAt.toLocaleDateString('pt-PT')}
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
