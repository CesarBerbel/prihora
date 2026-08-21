/**
 * C-04 — Selecao de servico (doc 06, 6.1).
 *
 * Sem pedir conta: a identificacao so acontece em C-06, depois de o cliente ter
 * escolhido o horario. E a primeira das decisoes de UX nao negociaveis do doc 06.
 */
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import type { Metadata } from 'next'
import type { Route } from 'next'
import { db } from '@/db/client'
import { resolvePublicProfile } from '@/server/profile/queries'
import { Card, EmptyState, PageHeader, formatEuros, formatMinutes } from '@/ui/index'

export const dynamic = 'force-dynamic'

const MODE_LABEL: Record<string, string> = {
  at_venue: 'No estudio',
  at_professional_home: 'Em casa da profissional',
  at_client_home: 'Ao domicilio',
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  return { title: `Marcar com ${slug}`, robots: { index: false, follow: true } }
}

export default async function EscolherServicoPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const resolved = await resolvePublicProfile(db(), decodeURIComponent(slug).toLowerCase())
  if (!resolved) notFound()
  if ('redirectTo' in resolved) permanentRedirect(`/${resolved.redirectTo}/reservar`)

  const profile = resolved.profile

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <p className="mb-2 text-sm">
        <Link href={`/${profile.slug}` as Route} className="text-brand underline">
          {profile.displayName}
        </Link>
      </p>

      <PageHeader title="O que quer marcar?" description="Passo 1 de 3" />

      {profile.services.length === 0 ? (
        <EmptyState
          title="Sem servicos disponiveis"
          reason="Esta profissional ainda nao publicou servicos reservaveis online."
        />
      ) : (
        <ul className="space-y-3">
          {profile.services.map((service) => (
            <li key={service.id}>
              <Link href={`/${profile.slug}/reservar/${service.id}` as Route} className="block">
                <Card className="transition-colors hover:border-brand">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium">{service.name}</p>
                    <p className="font-medium tabular-nums">
                      {service.priceType === 'on_request' || service.priceCents === null
                        ? 'a combinar'
                        : service.priceType === 'from'
                          ? `desde ${formatEuros(service.priceCents)}`
                          : formatEuros(service.priceCents)}
                    </p>
                  </div>
                  {service.description && (
                    <p className="mt-1 text-sm text-ink-soft">{service.description}</p>
                  )}
                  <p className="mt-1 text-sm text-ink-faint">
                    {formatMinutes(service.durationMin)} ·{' '}
                    {service.modes.map((m) => MODE_LABEL[m] ?? m).join(', ')}
                  </p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
