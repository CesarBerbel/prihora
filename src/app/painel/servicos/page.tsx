import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/db/client'
import { requireProfessional } from '@/server/auth/current'
import { listServices } from '@/server/agenda/queries'
import { Badge, Card, EmptyState, PageHeader, formatEuros, formatMinutes } from '@/ui/index'
import { ServiceToggle } from './service-form'

export const metadata: Metadata = { title: 'Servicos' }
export const dynamic = 'force-dynamic'

const MODE_LABEL: Record<string, string> = {
  at_venue: 'No estudio',
  at_professional_home: 'Em casa do profissional',
  at_client_home: 'Ao domicilio',
}

const PRICE_LABEL: Record<string, (cents: number | null) => string> = {
  fixed: (cents) => (cents === null ? '—' : formatEuros(cents)),
  from: (cents) => (cents === null ? '—' : `desde ${formatEuros(cents)}`),
  on_request: () => 'a combinar',
}

export default async function ServicosPage() {
  const { professionalId } = await requireProfessional('/painel/servicos')
  const services = await listServices(db(), professionalId)

  return (
    <>
      <PageHeader
        title="Servicos"
        description="O que oferece, quanto demora e quanto custa. E daqui que sai a disponibilidade."
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="space-y-3">
          {services.length === 0 && (
            <EmptyState
              title="Ainda nao tem servicos"
              reason="Sem pelo menos um servico ativo nao ha nada para reservar — nem no seu link, nem no marketplace."
            />
          )}

          {services.map((service) => (
            <Card key={service.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {service.name}{' '}
                    {!service.active && <Badge tone="neutral">Desativado</Badge>}
                  </p>
                  <p className="mt-1 text-sm text-ink-soft">
                    {formatMinutes(service.durationMin)} ·{' '}
                    {(PRICE_LABEL[service.priceType] ?? PRICE_LABEL.fixed!)(service.priceCents)} ·{' '}
                    {service.modes.map((m) => MODE_LABEL[m] ?? m).join(', ')}
                  </p>
                  {/* RN-026: a duracao ocupada e a exibida sao coisas diferentes. */}
                  {(service.bufferBeforeMin || service.bufferAfterMin) && (
                    <p className="mt-1 text-xs text-ink-faint">
                      Ocupa {formatMinutes(
                        service.durationMin + (service.bufferBeforeMin ?? 0) + (service.bufferAfterMin ?? 0),
                      )}{' '}
                      na agenda; a cliente continua a ver {formatMinutes(service.durationMin)}.
                    </p>
                  )}
                  {service.futureAppointments > 0 && (
                    <p className="mt-1 text-xs text-ink-faint">
                      {service.futureAppointments} marcacao(oes) futura(s). Desativar nao as afeta.
                    </p>
                  )}
                </div>
                <ServiceToggle id={service.id} active={service.active} />
              </div>
            </Card>
          ))}
        </section>

        <aside>
          <Card>
            <h2 className="text-sm font-semibold">Novo servico</h2>
            <p className="mt-1 mb-3 text-sm text-ink-soft">
              Preco e duracao ficam publicos; o intervalo de limpeza e so seu.
            </p>
            <Link
              href="/painel/servicos/novo"
              className="inline-block rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong"
            >
              Criar servico
            </Link>
          </Card>
        </aside>
      </div>
    </>
  )
}
