/**
 * B10 — Feature flags.
 *
 * O gate de densidade por zona do doc 08 vive aqui: o marketplace abre uma cidade de
 * cada vez, e cada alteracao fica auditada com o valor anterior.
 *
 * A configuracao dos pesos do ranking (RN-121) chega com o motor de ranking, no marco 3.
 */
import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireAdminPage } from '@/server/admin/guard'
import { listFeatureFlags } from '@/server/admin/queries'
import { Badge, Card, PageHeader } from '@/ui/index'
import { FeatureFlagForm } from '@/app/admin/forms'

export const metadata: Metadata = { title: 'Definicoes', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function DefinicoesPage() {
  const user = await requireAdminPage('staff')
  const isAdmin = user.roles.includes('admin')
  const flags = await listFeatureFlags(db())

  return (
    <>
      <PageHeader
        title="Definicoes"
        description="Interruptores de funcionalidade. Cada alteracao fica na auditoria."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {flags.map((flag) => {
          const zones = Array.isArray(flag.payload.zones) ? (flag.payload.zones as string[]) : []

          return (
            <Card key={flag.key}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="font-medium">{flag.key}</p>
                <Badge tone={flag.enabled ? 'positive' : 'neutral'}>
                  {flag.enabled ? 'ligada' : 'desligada'}
                </Badge>
                {flag.enabled && zones.length > 0 && (
                  <Badge tone="brand">{zones.length} zona(s)</Badge>
                )}
              </div>

              <p className="mb-4 text-sm text-ink-soft">{flag.description}</p>

              {isAdmin ? (
                <FeatureFlagForm flagKey={flag.key} enabled={flag.enabled} zones={zones} />
              ) : (
                <p className="text-sm text-ink-faint">
                  {zones.length > 0 ? zones.join(', ') : 'todas as zonas'}
                </p>
              )}

              <p className="mt-3 text-xs text-ink-faint">
                Ultima alteracao: {flag.updatedAt.toLocaleString('pt-PT')}
                {flag.updatedByName && ` por ${flag.updatedByName}`}
              </p>
            </Card>
          )
        })}
      </div>

      <p className="mt-6 text-sm text-ink-faint">
        Antes de ligar o marketplace numa zona, confirme o gate de densidade em{' '}
        <Link href="/admin/cobertura" className="text-brand underline">
          Cobertura
        </Link>
        .
      </p>
    </>
  )
}
